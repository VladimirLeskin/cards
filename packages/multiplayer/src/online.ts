import { guestAddress, inviteUrl, newInvite, newKey, readInvite } from './invites.js'
import { natural, record, text } from './input.js'
import { Relay } from './relay.js'
import type { HostedRoom, Frame } from './room.js'

type Room<F extends Frame> = Omit<HostedRoom<unknown>, 'frame'> & { frame(me: string, animate?: boolean): F }
type Options<F extends Frame> = {
  namespace: string
  restore: (data: unknown) => Room<F>
  isFrame: (data: unknown) => data is F
}
type Transport = Pick<Relay, 'connect' | 'connected' | 'reconnect' | 'close'>
type Refresh<F> = (frame?: F, accepted?: Pending) => void
type Warn = (message: string) => void
const offline = 'Нет связи с сетью. Восстанавливаем подключение…'
const waiting = 'Нет связи с ведущим. Проверьте, открыта ли комната. Повторяем подключение…'
const confirming = 'Ждём подтверждения от ведущего. Повторяем отправку хода…'
type Pending = Readonly<{ id: string; revision: number }>
type Invitation = { seat: string; token: string }
type Host<F extends Frame> = { room: Room<F>; key: string; seats: Invitation[] }
type Message = Record<string, unknown>
type Link = {
  send: (msg: Message) => Promise<void>
  tab: string; seen: number; last: number; lastTab: string
  accepted?: Pending
}

function sameMove(move: Pending, receipt: unknown) {
  return record(receipt) && receipt.id === move.id && receipt.revision === move.revision
}

function createHost<F extends Frame>(room: Room<F>): Host<F> {
  const key = newKey()
  return { room, key, seats: room.guests.map(seat => ({ seat, token: newInvite(key) })) }
}
function restoreHost<F extends Frame>({ namespace, restore }: Options<F>): Host<F> {
  const data = JSON.parse(sessionStorage.getItem(namespace + '.host.1') ?? 'null')
  const room = restore(data?.room)
  const seats = room.guests.map(seat => {
    const token = data.seats.find((s: Invitation) => s.seat === seat)?.token
    if (!readInvite('#join=' + token)) throw Error('Нет приглашения')
    return { seat, token }
  })
  return { room, key: data.key, seats }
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
class Session<F extends Frame> {
  private links = new Map<string, Link>()
  private readonly tab: string
  private botTimer = 0
  private timer = 0
  private saved = true
  private readonly host: Host<F> | undefined
  private readonly seats: Invitation[]
  private readonly outbox?: string
  private pending: Pending | undefined
  private pendingSince = 0
  private resendTimer = 0
  private lastReconnect = 0
  private version = 0
  private stamp = 0
  readonly invites: Record<string, string> = {}
  frame: F | undefined
  info = ''
  closed = false
  get hosting() { return !!this.host }
  get pendingMove() { return this.pending }
  get display() {
    const s = this.frame?.status
    const connected = !!s && !this.info && !this.closed && s.team.every(h => s.bots.includes(h) || s.present.includes(h))
    return { host: this.hosting, connected, sending: !!this.pending }
  }

  constructor(private readonly options: Options<F>, source: Host<F> | string, private readonly refresh: Refresh<F>,
    private readonly warn: Warn, private readonly relay: Transport = new Relay()) {
    this.tab = tabId(options.namespace)
    if (typeof source === 'string') {
      this.seats = [{ seat: '', token: source }]
      this.info = 'Подключаемся к ведущему…'
      this.outbox = options.namespace + '.move.' + guestAddress(source)
      try {
        const saved = JSON.parse(sessionStorage.getItem(this.outbox) ?? 'null')
        if (record(saved) && text(saved.id) && natural(saved.revision)) {
          this.pending = { id: saved.id, revision: saved.revision }
          this.pendingSince = Date.now()
        }
      } catch { /* The in-memory queue works without storage. */ }
    } else {
      this.host = source
      this.seats = source.seats
      this.frame = source.room.frame(source.room.host)
      for (const { seat, token } of this.seats) this.invites[seat] = inviteUrl(location.href, token)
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

  connect() {
    for (const { seat, token } of this.seats) {
      const deliver = this.relay.connect(token, this.host?.key, data => {
        if (data.app !== this.options.namespace) return
        if (this.closed || !text(data.tab)) return
        const link = this.links.get(seat)!
        if (this.host) this.receiveGuest(seat, link, data.tab, data)
        else if (data.tab === this.tab) this.receiveHost(link, data)
      })
      const send = (message: Message) => deliver({ ...message, app: this.options.namespace })
      this.links.set(seat, { send, tab: '', seen: Date.now(), last: 0, lastTab: '' })
    }
    if (!this.host) this.request()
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

  private resume = (event: Event) => {
    if (document.hidden || this.closed) return
    const stale = [...this.links.values()].some(link => Date.now() - link.seen > 10000)
    if (event.type === 'online' || stale || !this.relay.connected) this.retry()
    else if (!this.host) this.request()
  }

  // Clients retry a missing reply with the same move revision. Reordered or
  // duplicate deliveries cannot advance a command twice. Polls carry no hand.
  private request() {
    this.stamp = Math.max(Date.now(), this.stamp + 1)
    if (this.pending) {
      // Retry a lost move or reply promptly, independently of the presence
      // poll. Back off during a long outage and keep only one timer alive.
      window.clearTimeout(this.resendTimer)
      const age = Date.now() - this.pendingSince
      this.resendTimer = window.setTimeout(() => this.request(), age < 450 ? 450 : age < 1500 ? 1050 : 3000)
    }
    void this.links.get('')!.send({ tab: this.tab, stamp: this.stamp, version: this.version,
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
      if (!this.pending && (!this.frame || now - this.stamp >= 8000)) this.request()
      return
    }
    const status = this.relay.connected ? '' : offline
    if (this.info !== status) {
      this.info = status
      this.refresh()
    }
    if (now - this.lastReconnect >= 15000 &&
      [...this.links.values()].some(l => l.tab && now - l.seen >= 18000)) this.retry()
    for (const [seat, link] of this.links) {
      if (link.tab && now - link.seen > 30000) this.disconnect(seat, link)
    }
  }

  private disconnect(seat: string, link: Link) {
    link.tab = ''
    this.host!.room.setPresent(seat, false)
    this.broadcast()
  }

  private receiveGuest(seat: string, link: Link, tab: string, data: Message) {
    if (!natural(data.stamp) || tab.length > 64) return
    if (link.tab && link.tab !== tab) {
      if (!data.leave) void link.send({ tab, busy: true })
      return
    }
    if (tab === link.lastTab && data.stamp <= link.last) return
    if (tab !== link.lastTab) delete link.accepted
    link.lastTab = tab
    link.last = data.stamp
    link.seen = Date.now()
    const room = this.host!.room
    if (data.leave) {
      if (link.tab) this.disconnect(seat, link)
      return
    }
    const rejoined = !link.tab
    if (rejoined) {
      link.tab = tab
      room.setPresent(seat, true)
    }
    // The first packet after a timeout may itself carry a move.
    const move = text(data.id) && natural(data.revision) ? { id: data.id, revision: data.revision } : undefined
    if (move && room.play(seat, move.revision, move.id)) {
      link.accepted = move
      const previous = this.frame?.view?.log.length ?? 0
      const known = data.version === this.version && data.logSize === previous
      return this.broadcast(true, { seat, accepted: move, logSize: known ? previous : 0 })
    }
    // A retry can recover the full view and the last animation, but only
    // for the original seat and while that action is still the latest.
    if (move && sameMove(move, link.accepted) && this.frame?.revision === move.revision + 1) {
      if (rejoined) return this.broadcast(false, { seat, accepted: move, logSize: 0 })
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
    if (data.closed) {
      this.closed = true
      this.queue()
      this.info = 'Ведущий закрыл комнату.'
      this.dispose()
      this.refresh()
      return
    }
    if (!natural(data.version) || data.version < this.version) return
    if (!data.frame) {
      if (!this.pending && this.info && this.frame && data.version === this.version) {
        this.info = ''
        this.refresh()
      }
      return
    }
    if (!this.options.isFrame(data.frame)) {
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
    this.frame = data.frame
    this.refresh(this.frame, accepted)
  }

  private save() {
    if (!this.host) return
    try {
      sessionStorage.setItem(this.options.namespace + '.host.1', JSON.stringify({ ...this.host, room: this.host.room.save() }))
    } catch {
      if (this.saved) this.warn('Браузер не смог сохранить комнату. Не перезагружайте вкладку.')
      this.saved = false
    }
  }

  private broadcast(animate = false, reply?: { seat: string; accepted: Pending; logSize: number }) {
    const room = this.host!.room
    if (animate) this.save()
    this.version = Math.max(Date.now(), this.version + 1)
    window.clearTimeout(this.botTimer)
    const send = (seat: string, link: Link) => {
      if (!link.tab) return
      const actor = reply?.seat === seat ? reply : undefined
      const frame = room.frame(seat, animate || !!actor)
      const logSize = actor?.logSize ?? 0
      if (logSize && frame.view) frame.view.log = frame.view.log.slice(logSize)
      void link.send({ tab: link.tab, version: this.version, frame,
        ...(actor ? { accepted: actor.accepted } : {}), ...(logSize ? { logFrom: logSize } : {}) })
    }
    // All seats share the same sockets. Queue the actor's reply first.
    if (reply) send(reply.seat, this.links.get(reply.seat)!)
    for (const [seat, link] of this.links) if (seat !== reply?.seat) send(seat, link)
    this.frame = room.frame(room.host, animate)
    this.refresh(this.frame)
    if (room.botTurn) this.botTimer = window.setTimeout(() => {
      if (room.playBot()) this.broadcast(true)
    }, 1400)
  }

  start() {
    if (this.host?.room.start()) {
      this.save()
      this.broadcast()
    }
  }

  play(id: string) {
    if (!this.frame || !this.display.connected || this.pending) return
    const revision = this.frame.revision
    if (this.host) {
      if (this.host.room.play(this.host.room.host, revision, id)) this.broadcast(true)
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
      l.tab && l.send({ tab: l.tab, closed: true }) :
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

export function multiplayer<F extends Frame>(options: Options<F>): {
  createHost: (room: Room<F>) => Host<F>
  restoreHost: () => Host<F>
  Online: new (source: Host<F> | string, refresh: Refresh<F>, warn: Warn, relay?: Transport) => Session<F>
} {
  return {
    createHost,
    restoreHost: () => restoreHost(options),
    Online: class extends Session<F> {
      constructor(source: Host<F> | string, refresh: Refresh<F>, warn: Warn, relay?: Transport) {
        super(options, source, refresh, warn, relay)
      }
    },
  }
}
