import { guestAddress, inviteUrl, newInvite, newKey, publicId, readInvite } from './invites.js'
import { natural, record, text } from './input.js'
import { choose, isLobby, occupant, prepare, projectLobby, readSeats, type Lobby, type Rules, type Seats, type Setup } from './lobby.js'
import { Relay } from './relay.js'
import type { HostedRoom, Frame } from './room.js'

type Room<F extends Frame> = Omit<HostedRoom<unknown>, 'frame'> & { frame(me: string, animate?: boolean): F }
type Options<F extends Frame, S extends object> = Rules<S> & {
  createRoom: (team: string[], host: string, bots: ReadonlySet<string>, settings: S, seed: number) => Room<F>
  namespace: string
  /** Format the shared invitation without disclosing the host's launch URL. */
  formatInvite?: (token: string) => string
  restore: (data: unknown) => Room<F>
  isFrame: (data: unknown) => data is F
}
type Transport = Pick<Relay, 'listen' | 'connect' | 'connected' | 'reconnect' | 'close'>
type Refresh<F> = (frame?: F, accepted?: Pending) => void
type Warn = (message: string) => void
const offline = 'Нет связи с сетью. Восстанавливаем подключение…'
const waiting = 'Нет связи с ведущим. Проверьте, открыта ли комната. Повторяем подключение…'
const confirming = 'Ждём подтверждения от ведущего. Повторяем отправку хода…'
type Pending = Readonly<{ id: string; revision: number }>
type Host<F extends Frame, S extends object> = { draft: Seats<S>; room?: Room<F>; key: string; token: string }
type Message = Record<string, unknown>
type Link = {
  send: (msg: Message) => Promise<void>
  tab: string; seen: number; last: number; lastTab: string
  accepted?: Pending
  pickId?: string
}

function sameMove(move: Pending, receipt: unknown) {
  return record(receipt) && receipt.id === move.id && receipt.revision === move.revision
}

function restoreHost<F extends Frame, S extends object>(options: Options<F, S>): Host<F, S> {
  const data = JSON.parse(sessionStorage.getItem(options.namespace + '.host.1') ?? 'null')
  if (!record(data) || !text(data.key) || !text(data.token) || !readInvite('#join=' + data.token) ||
    publicId(data.key) !== data.token.slice(0, 64)) throw Error('Нет приглашения комнаты')
  const draft = readSeats(data.draft, options)
  const host = { key: data.key, token: data.token, draft }
  if (!data.room) return host
  const room = options.restore(data.room)
  const state = room.frame(room.host).status
  const lobby = projectLobby(draft, 'host', () => true)
  if (!room.started || !lobby.ready || room.host !== lobby.host ||
    state.team.length !== lobby.slots.length || state.team.some((hero, i) => hero !== lobby.slots[i]) ||
    state.bots.length !== lobby.bots.length || state.bots.some(hero => !lobby.bots.includes(hero)))
    throw Error('Состав партии не совпадает с комнатой')
  return { ...host, room }
}

// The shared code admits guests to the lobby only. Personal channels use
// a separate local identity for each room, retained across tab reloads.
function identity(namespace: string, invitation: string, warn: Warn) {
  const name = namespace + '.guest.' + invitation.slice(0, 64)
  const prefix = invitation.slice(0, 65)
  try {
    const saved = sessionStorage.getItem(name)
    if (saved && readInvite('#join=' + prefix + saved)) return prefix + saved
  } catch { /* Continue without storage. */ }
  const key = newKey()
  try { sessionStorage.setItem(name, key) }
  catch { warn('Браузер не сохранил ваше место. Не перезагружайте вкладку до конца партии.') }
  return prefix + key
}

function tabId(namespace: string) {
  const id = crypto.randomUUID()
  try {
    const key = namespace + '.tab'
    const current = sessionStorage.getItem(key) ?? id
    sessionStorage.setItem(key, current)
    return current
  } catch { return id }
}

// The host runs the sole Match. Every guest has a separate channel and
// can recover a complete personal view without replaying missed updates.
class Session<F extends Frame, S extends object> {
  private links = new Map<string, Link>()
  private readonly tab: string
  private botTimer = 0
  private timer = 0
  private saved = true
  private readonly host: Host<F, S> | undefined
  private readonly personal?: string
  private readonly roomCode: string
  private readonly outbox?: string
  private pending: Pending | undefined
  private pendingSince = 0
  private resendTimer = 0
  private lastReconnect = 0
  private version = 0
  private stamp = 0
  readonly invite: string = ''
  lobby: Lobby<S> | undefined
  picking: string | undefined
  private pickId = ''
  frame: F | undefined
  info = ''
  closed = false
  get hosting() { return !!this.host }
  get pendingMove() { return this.pending }
  get display() {
    const s = this.frame?.status
    const connected = !!s && !this.info && !this.closed && s.present.includes(s.host) &&
      (s.canContinue === true || s.team.every(h => s.bots.includes(h) || s.present.includes(h)))
    return { host: this.hosting, connected, sending: !!this.pending }
  }

  constructor(private readonly options: Options<F, S>, source: Host<F, S> | string, private readonly refresh: Refresh<F>,
    private readonly warn: Warn, private readonly relay: Transport = new Relay()) {
    this.tab = tabId(options.namespace)
    this.roomCode = (typeof source === 'string' ? source : source.token).slice(65)
    if (typeof source === 'string') {
      this.personal = identity(options.namespace, source, warn)
      this.info = 'Подключаемся к ведущему…'
      this.outbox = options.namespace + '.move.' + guestAddress(this.personal)
      try {
        const saved = JSON.parse(sessionStorage.getItem(this.outbox) ?? 'null')
        if (record(saved) && text(saved.id) && natural(saved.revision)) {
          this.pending = { id: saved.id, revision: saved.revision }
          this.pendingSince = Date.now()
        }
      } catch { /* The in-memory queue works without storage. */ }
    } else {
      this.host = source
      this.version = Date.now()
      this.invite = options.formatInvite?.(source.token) ?? inviteUrl(location.href, source.token)
      if (source.room) this.frame = source.room.frame(source.room.host)
      else this.lobby = this.lobbyFor('host')
      this.save()
    }
  }

  private queue(move?: Pending) {
    window.clearTimeout(this.resendTimer)
    this.pending = move
    this.pendingSince = Date.now()
    if (!this.outbox) return
    try {
      if (move) sessionStorage.setItem(this.outbox, JSON.stringify(move))
      else sessionStorage.removeItem(this.outbox)
    } catch { /* Storage is optional. */ }
  }

  private lobbyFor(peer: string) {
    return projectLobby(this.host!.draft, peer, id => !!this.links.get(id)?.tab)
  }

  connect() {
    const app = this.options.namespace
    const makeLink = (send: Link['send']): Link => ({ send, tab: '', seen: Date.now(), last: 0, lastTab: '' })
    const host = this.host
    if (host) {
      this.lastReconnect = Date.now()
      const channel = (peer: string) => makeLink(message => deliver(peer, { ...message, app }))
      const deliver = this.relay.listen(host.key, (peer, data) => {
        if (this.closed || data.app !== app || data.room !== this.roomCode ||
          !text(data.tab) || data.tab.length > 64 || !natural(data.stamp)) return
        let link = this.links.get(peer)
        if (!link) {
          const known = occupant(host.draft, peer)
          if (!known && (host.room || this.links.size >= this.options.limits.max * 3)) {
            void deliver(peer, { app, tab: data.tab, unavailable: host.room ? 'started' : 'full' })
            return
          }
          link = channel(peer)
          this.links.set(peer, link)
        }
        this.receiveGuest(peer, link, data.tab, data)
      })
      // On host reload the reserved players are known, but their tabs have
      // not polled yet. Ask for a fresh handshake before sending any views.
      for (const seat of host.draft.seats) {
        if (!seat || seat.peer === 'bot' || seat.peer === 'host') continue
        const link = channel(seat.peer)
        this.links.set(seat.peer, link)
        void link.send({ resume: true })
      }
    } else {
      const deliver = this.relay.connect(this.personal!, undefined, data => {
        if (this.closed || data.app !== app) return
        if (data.resume === true) return this.request()
        if (data.closed === true || data.tab === this.tab) this.receiveHost(this.links.get('')!, data)
      })
      this.links.set('', makeLink(message => deliver({ ...message, app, room: this.roomCode })))
      this.request()
    }
    this.timer = window.setInterval(() => this.tick(), 3000)
    window.addEventListener('online', this.resume)
    document.addEventListener('visibilitychange', this.resume)
  }

  // A socket can still look open after Android suspended the tab or
  // switched networks. Recreate its subscriptions, preserving the move.
  retry() {
    if (this.closed) return
    this.lastReconnect = Date.now()
    this.relay.reconnect()
    if (!this.host) this.request()
  }

  // Embedded clients can resume without a browser visibilitychange event.
  readonly resume = (event?: Event) => {
    if (document.hidden || this.closed) return
    // Until the first visitor arrives there are no heartbeats to detect a stale subscription.
    const now = Date.now()
    const stale = this.links.size === 0 ? now - this.lastReconnect > 10000 :
      [...this.links.values()].some(link => now - link.seen > 10000)
    if (event?.type === 'online' || stale || !this.relay.connected) this.retry()
    else if (!this.host) this.request()
  }

  // Clients retry a missing reply with the same move revision. Reordered or
  // duplicate deliveries cannot advance a command twice. Polls carry no hand.
  private request() {
    this.stamp = Math.max(Date.now(), this.stamp + 1)
    if (this.picking) {
      window.clearTimeout(this.resendTimer)
      this.resendTimer = window.setTimeout(() => this.request(), 950)
    }
    if (this.pending) {
      // Retry a lost move or reply promptly, independently of the presence
      // poll. Back off during a long outage and keep only one timer alive.
      window.clearTimeout(this.resendTimer)
      const age = Date.now() - this.pendingSince
      this.resendTimer = window.setTimeout(() => this.request(), age < 450 ? 450 : age < 1500 ? 1050 : 3000)
    }
    void this.links.get('')!.send({ tab: this.tab, stamp: this.stamp, version: this.version,
      ...(this.picking ? { pick: this.picking, pickId: this.pickId } : {}),
      ...(this.pending ?? {}),
      ...(this.pending && this.frame?.view ? { logSize: this.frame.view.log.length } : {}) })
  }

  private tick = () => {
    if (this.closed) return
    const now = Date.now()
    if (!this.host) {
      const idle = now - this.links.get('')!.seen
      const late = this.pending && now - this.pendingSince >= 6000
      const message = late ? confirming : idle > 24000 ? waiting : ''
      if (message && message !== this.info) {
        this.info = message
        this.refresh()
      }
      if ((late || idle >= 15000) && now - this.lastReconnect >= 15000) return this.retry()
      // Receiving another player's moves must not suppress our own heartbeat.
      if (!this.pending && !this.picking && ((!this.frame && !this.lobby) || now - this.stamp >= 8000)) this.request()
      return
    }
    const status = this.relay.connected ? '' : offline
    if (this.info !== status) {
      this.info = status
      this.refresh()
    }
    if (now - this.lastReconnect >= 15000 &&
      [...this.links.values()].some(l => l.tab && now - l.seen >= 18000)) this.retry()
    for (const [peer, link] of this.links) {
      if (now - link.seen <= 30000) continue
      if (link.tab || !this.host.room) this.disconnect(peer, link)
      if (!this.host.room) this.links.delete(peer)
    }
  }

  private disconnect(peer: string, link: Link) {
    link.tab = ''
    const { room, draft } = this.host!
    if (!room) {
      if (choose(draft, peer, null)) this.publishLobby()
      return
    }
    const hero = occupant(draft, peer)
    if (hero) {
      room.setPresent(hero, false)
      this.broadcast()
    }
  }

  private sendLobby(peer: string, link: Link, pick?: string) {
    void link.send({ tab: link.tab, version: this.version, lobby: this.lobbyFor(peer),
      ...(pick ? { pick, pickId: link.pickId } : {}) })
  }

  private publishLobby(actor?: string, pick?: string) {
    this.version = Math.max(Date.now(), this.version + 1)
    this.lobby = this.lobbyFor('host')
    this.save()
    for (const [peer, link] of this.links) {
      if (link.tab) this.sendLobby(peer, link, peer === actor ? pick : undefined)
    }
    this.refresh()
  }

  private receiveGuest(peer: string, link: Link, tab: string, data: Message) {
    if (!natural(data.stamp)) return
    if (link.tab && link.tab !== tab) {
      if (!data.leave) void link.send({ tab, busy: true })
      return
    }
    if (tab === link.lastTab && data.stamp <= link.last) return
    if (tab !== link.lastTab) delete link.accepted
    link.lastTab = tab
    link.last = data.stamp
    link.seen = Date.now()
    const { room, draft } = this.host!
    if (data.leave) {
      if (link.tab || !room) this.disconnect(peer, link)
      return
    }
    const rejoined = !link.tab
    link.tab = tab
    const seat = occupant(draft, peer)
    if (!room) {
      const pick = text(data.pick) && this.options.heroes.includes(data.pick) ? data.pick : undefined
      // Replaying a declined request after the winner leaves must not claim
      // the hero on the loser's behalf. Only a fresh click gets a new ID.
      const id = text(data.pickId) && data.pickId.length <= 64 ? data.pickId : String(data.stamp)
      // For numbered seats two guests can request the same spot concurrently.
      // Assign the first vacancy on the host and never move a seated guest.
      const target = this.options.fixedSeats
        ? !seat && this.options.heroes[draft.seats.indexOf(null)] : pick
      const changed = pick && target && id !== link.pickId && choose(draft, peer, target)
      if (pick) link.pickId = id
      if (changed || (rejoined && seat)) this.publishLobby(peer, pick)
      else if (rejoined || pick || data.version !== this.version) this.sendLobby(peer, link, pick)
      else void link.send({ tab, version: this.version })
      return
    }
    if (!seat) return void link.send({ tab, unavailable: 'started' })
    if (rejoined) room.setPresent(seat, true)
    // The first packet after a timeout may itself carry a move.
    const move = text(data.id) && natural(data.revision) ? { id: data.id, revision: data.revision } : undefined
    if (move && room.play(seat, move.revision, move.id)) {
      link.accepted = move
      const previous = this.frame?.view?.log.length ?? 0
      const known = data.version === this.version && data.logSize === previous
      return this.broadcast(true, { peer, accepted: move, logSize: known ? previous : 0 })
    }
    // A retry can recover the full view and the last animation, but only
    // for the original seat and while that action is still the latest.
    if (move && sameMove(move, link.accepted) && this.frame?.revision === move.revision + 1) {
      if (rejoined) return this.broadcast(false, { peer, accepted: move, logSize: 0 })
      return void link.send({ tab, version: this.version, accepted: move, frame: room.frame(seat, true) })
    }
    if (rejoined) {
      this.broadcast()
      if (!move) return
    }
    void link.send({ tab, version: this.version,
      ...(move && room.ready ? { rejected: move } : {}),
      ...(move || data.version !== this.version ? { frame: room.frame(seat) } : {}) })
  }

  private receiveHost(link: Link, data: Message) {
    link.seen = Date.now()
    if (data.busy) {
      this.info = 'Место занято. Закройте другую вкладку с этой ссылкой. Повторяем подключение…'
      this.refresh()
      return
    }
    if (data.closed || data.unavailable) {
      this.closed = true
      this.queue()
      this.picking = undefined
      this.info = data.unavailable === 'started' ? 'Партия уже началась. Новые игроки не могут присоединиться.' :
        data.unavailable === 'full' ? 'В комнате нет свободных мест.' : 'Ведущий закрыл комнату.'
      this.dispose()
      this.refresh()
      return
    }
    if (!natural(data.version) || data.version < this.version) return
    if (data.lobby && !this.frame) {
      if (!isLobby(data.lobby, this.options)) return
      const choice = this.picking
      if (choice && ((choice === data.pick && this.pickId === data.pickId) || data.lobby.me === choice ||
          (this.options.fixedSeats && data.lobby.me))) {
        this.picking = undefined
        window.clearTimeout(this.resendTimer)
        if (!this.options.fixedSeats && data.lobby.me !== choice) this.warn('Герой уже занят. Выберите другого.')
      }
      this.lobby = data.lobby
      this.version = data.version
      this.info = ''
      this.refresh()
      return
    }
    if (!data.frame) {
      if (!this.pending && this.info && (this.frame || this.lobby) && data.version === this.version) {
        this.info = ''
        this.refresh()
      }
      return
    }
    if (!this.options.isFrame(data.frame) || !data.frame.status.started) {
      this.info = 'Не удалось прочитать данные партии. Проверьте версию игры.'
      this.refresh()
      return
    }
    // A presence update or a delayed duplicate of the previous view is
    // not a receipt. Keep retrying until the game advances or explicitly
    // refuses this exact move at the current revision.
    const move = this.pending
    const advanced = move && data.frame.revision > move.revision
    const accepted = move && data.frame.revision === move.revision + 1 && sameMove(move, data.accepted)
      ? move : undefined
    const rejected = move && !advanced && sameMove(move, data.rejected)
    if (data.version === this.version && !rejected && (!this.info || move)) return
    // Only the immediate reply to our own move can omit the known log.
    // A retry or a fresh connection always gets the full log.
    if (data.logFrom !== undefined) {
      const log = this.frame?.view?.log
      if (!log || !data.frame.view || data.logFrom !== log.length) return
      data.frame.view.log = log.concat(data.frame.view.log)
    }
    if (advanced || rejected) this.queue()
    if (rejected) this.warn('Ведущий отклонил ход. Выберите доступное действие.')
    this.version = data.version
    this.info = this.pending && this.info === confirming ? confirming : ''
    if (this.picking) window.clearTimeout(this.resendTimer)
    this.picking = undefined
    this.lobby = undefined
    this.frame = data.frame
    this.refresh(this.frame, accepted)
  }

  private save() {
    if (!this.host) return
    try {
      sessionStorage.setItem(this.options.namespace + '.host.1', JSON.stringify({ ...this.host, room: this.host.room?.save() }))
    } catch {
      if (this.saved) this.warn('Браузер не смог сохранить комнату. Не перезагружайте вкладку.')
      this.saved = false
    }
  }

  private broadcast(animate = false, reply?: { peer: string; accepted: Pending; logSize: number }) {
    const room = this.host!.room!
    if (animate) this.save()
    this.version = Math.max(Date.now(), this.version + 1)
    window.clearTimeout(this.botTimer)
    const send = (peer: string, link: Link) => {
      if (!link.tab) return
      const seat = occupant(this.host!.draft, peer)
      if (!seat) return
      const actor = reply?.peer === peer ? reply : undefined
      const frame = room.frame(seat, animate || !!actor)
      const logSize = actor?.logSize ?? 0
      if (logSize && frame.view) frame.view.log = frame.view.log.slice(logSize)
      void link.send({ tab: link.tab, version: this.version, frame,
        ...(actor ? { accepted: actor.accepted } : {}), ...(logSize ? { logFrom: logSize } : {}) })
    }
    // All seats share the same sockets. Queue the actor's reply first.
    if (reply) send(reply.peer, this.links.get(reply.peer)!)
    for (const [peer, link] of this.links) if (peer !== reply?.peer) send(peer, link)
    this.frame = room.frame(room.host, animate)
    this.refresh(this.frame)
    if (room.botTurn) this.botTimer = window.setTimeout(() => {
      if (room.playBot()) this.broadcast(true)
    }, 1400)
  }

  pick(id: string) {
    if (this.host || !this.lobby || this.closed || this.picking || this.lobby.slots.includes(id) ||
      !this.options.heroes.includes(id) || (!this.lobby.me && !this.lobby.slots.includes(null))) return
    this.picking = id
    this.pickId = crypto.randomUUID()
    this.request()
    this.refresh()
  }

  start() {
    if (!this.host || this.host.room || this.closed || this.info) return
    const { slots, ready, bots, host, settings, present } = this.lobbyFor('host')
    if (!ready) return
    const room = this.options.createRoom(slots.filter(text), host, new Set(bots), settings, this.host.draft.seed)
    for (const hero of present) room.setPresent(hero, true)
    if (!room.start()) return
    this.host.room = room
    for (const [peer, link] of this.links) {
      if (occupant(this.host.draft, peer)) continue
      if (link.tab) void link.send({ tab: link.tab, unavailable: 'started' })
      this.links.delete(peer)
    }
    this.lobby = undefined
    this.save()
    this.broadcast()
  }

  play(id: string) {
    if (!this.frame || !this.display.connected || this.pending) return
    const revision = this.frame.revision
    if (this.host) {
      if (this.host.room?.play(this.host.room.host, revision, id)) this.broadcast(true)
    } else {
      this.queue({ revision, id })
      this.request()
      this.refresh()
    }
  }

  async leave() {
    this.closed = true
    this.queue()
    window.clearTimeout(this.botTimer)
    if (this.host) {
      try { sessionStorage.removeItem(this.options.namespace + '.host.1') } catch { /* Storage is optional. */ }
    }
    const sends = [...this.links.values()].map(l => this.host ?
      l.send({ closed: true }) :
      l.send({ tab: this.tab, stamp: Math.max(Date.now(), this.stamp + 1), leave: true }))
    await Promise.race([Promise.allSettled(sends), new Promise(resolve => setTimeout(resolve, 1200))])
    this.dispose()
  }

  dispose() {
    window.clearTimeout(this.resendTimer)
    window.clearTimeout(this.timer)
    window.clearTimeout(this.botTimer)
    window.removeEventListener('online', this.resume)
    document.removeEventListener('visibilitychange', this.resume)
    void this.relay.close()
  }
}

export function multiplayer<F extends Frame, S extends object>(options: Options<F, S>): {
  createHost: (setup: Setup<S>) => Host<F, S>
  restoreHost: () => Host<F, S>
  Online: new (source: Host<F, S> | string, refresh: Refresh<F>, warn: Warn, relay?: Transport) => Session<F, S>
} {
  return {
    createHost(setup) {
      const key = newKey()
      return { key, token: newInvite(key), draft: prepare(setup, options) }
    },
    restoreHost: () => restoreHost(options),
    Online: class extends Session<F, S> {
      constructor(source: Host<F, S> | string, refresh: Refresh<F>, warn: Warn, relay?: Transport) {
        super(options, source, refresh, warn, relay)
      }
    },
  }
}
