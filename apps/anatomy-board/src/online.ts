import { inviteUrl, isFrame, newInvite, newKey, readInvite } from './invites.js'
import { natural, text } from './model.js'
import { Relay } from './relay.js'
import { Room, type RoomFrame } from './room.js'

const hostKey = 'deckforge.park.host.1'
const offline = 'Нет связи с сетью. Проверьте подключение и откройте комнату снова.'
const waiting = 'Нет связи с ведущим. Проверьте, открыта ли комната. Повторяем подключение…'
type Invitation = { hero: string; token: string }
type Host = { room: Room; key: string; seats: Invitation[] }
type Message = Record<string, unknown>
type Link = {
  send: (msg: Message) => Promise<void>
  tab: string; seen: number; last: number; lastTab: string
}

export function createHost(room: Room): Host {
  const key = newKey()
  return { room, key, seats: room.guests.map(hero => ({ hero, token: newInvite(key) })) }
}
export function restoreHost(): Host {
  const data = JSON.parse(sessionStorage.getItem(hostKey) ?? 'null')
  const room = Room.restore(data?.room)
  const seats = room.guests.map(hero => {
    const token = data.seats.find((s: Invitation) => s.hero === hero)?.token
    if (!readInvite('#join=' + token)) throw Error('Нет приглашения')
    return { hero, token }
  })
  return { room, key: data.key, seats }
}

function tabId() {
  const id = crypto.randomUUID()
  try {
    const key = 'deckforge.park.tab'
    const current = sessionStorage.getItem(key) ?? id
    sessionStorage.setItem(key, current)
    return current
  } catch { return id }
}

// The host runs the sole Match. Every guest has a separate channel and
// receives a complete personal view, so a missed update needs no replay.
export class Online {
  private relay = new Relay()
  private links = new Map<string, Link>()
  private tab = tabId()
  private botTimer = 0
  private timer = 0
  private saved = true
  private readonly host: Host | undefined
  private readonly seats: Invitation[]
  private pending: { id: string; revision: number } | undefined
  private version = 0
  private stamp = 0
  readonly invites: Record<string, string> = {}
  frame: RoomFrame | undefined
  info = ''
  closed = false
  get hosting() { return !!this.host }
  get display() {
    const s = this.frame?.status
    const connected = !!s && !this.info && !this.closed && s.team.every(h => s.bots.includes(h) || s.present.includes(h))
    return { host: this.hosting, connected, sending: !!this.pending }
  }

  constructor(source: Host | string, private readonly refresh: (frame?: RoomFrame) => void,
    private readonly warn: (text: string) => void) {
    if (typeof source === 'string') {
      this.seats = [{ hero: '', token: source }]
      this.info = 'Подключаемся к ведущему…'
    } else {
      this.host = source
      this.seats = source.seats
      this.frame = source.room.frame(source.room.host)
      for (const { hero, token } of this.seats) this.invites[hero] = inviteUrl(location.href, token)
      this.save()
    }
  }

  connect() {
    for (const { hero, token } of this.seats) {
      const send = this.relay.connect(token, this.host?.key, data => {
        if (this.closed || !text(data.tab)) return
        const link = this.links.get(hero)!
        if (this.host) this.receiveGuest(hero, link, data.tab, data)
        else if (data.tab === this.tab) this.receiveHost(link, data)
      })
      this.links.set(hero, { send, tab: '', seen: Date.now(), last: 0, lastTab: '' })
    }
    if (!this.host) this.request()
    this.timer = window.setInterval(() => this.tick(), 3000)
    window.addEventListener('online', this.tick)
    document.addEventListener('visibilitychange', this.tick)
  }

  // Clients retry a missing reply with the same move revision. Reordered or
  // duplicate deliveries cannot advance a command twice. Polls carry no hand.
  private request() {
    this.stamp = Math.max(Date.now(), this.stamp + 1)
    void this.links.get('')!.send({ tab: this.tab, stamp: this.stamp, version: this.version,
      ...(this.pending ?? {}) })
  }

  private tick = () => {
    if (this.closed) return
    const now = Date.now()
    if (!this.host) {
      const idle = now - this.links.get('')!.seen
      if (idle > 24000 && this.info !== waiting) {
        this.info = waiting
        this.refresh()
      }
      if (!this.frame || this.pending || idle > 8000) this.request()
      return
    }
    const status = this.relay.connected ? '' : offline
    if (this.info !== status) {
      this.info = status
      this.refresh()
    }
    for (const [hero, link] of this.links) {
      if (link.tab && now - link.seen > 30000) this.disconnect(hero, link)
    }
  }

  private disconnect(hero: string, link: Link) {
    link.tab = ''
    this.host!.room.setPresent(hero, false)
    this.broadcast()
  }

  private receiveGuest(hero: string, link: Link, tab: string, data: Message) {
    if (!natural(data.stamp) || tab.length > 64) return
    if (link.tab && link.tab !== tab) {
      if (!data.leave) void link.send({ tab, busy: true })
      return
    }
    if (tab === link.lastTab && data.stamp <= link.last) return
    link.lastTab = tab
    link.last = data.stamp
    link.seen = Date.now()
    const room = this.host!.room
    if (data.leave) {
      if (link.tab) this.disconnect(hero, link)
      return
    }
    if (!link.tab) {
      link.tab = tab
      room.setPresent(hero, true)
      return this.broadcast()
    }
    if (text(data.id) && natural(data.revision) && room.play(hero, data.revision, data.id))
      return this.broadcast(true)
    void link.send({ tab, version: this.version,
      ...(data.id || data.version !== this.version ? { frame: room.frame(hero) } : {}) })
  }

  private receiveHost(link: Link, data: Message) {
    link.seen = Date.now()
    if (data.busy) {
      this.info = 'Место занято. Закройте другую вкладку с этим героем. Повторяем подключение…'
      this.refresh()
      return
    }
    if (data.closed) {
      this.closed = true
      this.info = 'Ведущий закрыл комнату.'
      this.dispose()
      this.refresh()
      return
    }
    if (!natural(data.version) || data.version < this.version) return
    if (!data.frame && data.version === this.version && !this.info) return
    if (!isFrame(data.frame)) {
      if (data.frame) this.info = 'Не удалось прочитать данные партии. Проверьте версию игры.'
      else this.info = ''
      this.refresh()
      return
    }
    this.version = data.version
    this.pending = undefined
    this.info = ''
    this.frame = data.frame
    this.refresh(this.frame)
  }

  private save() {
    if (!this.host) return
    try {
      sessionStorage.setItem(hostKey, JSON.stringify({ ...this.host, room: this.host.room.save() }))
    } catch {
      if (this.saved) this.warn('Браузер не смог сохранить комнату. Не перезагружайте вкладку.')
      this.saved = false
    }
  }

  private broadcast(animate = false) {
    const room = this.host!.room
    if (animate) this.save()
    this.version = Math.max(Date.now(), this.version + 1)
    window.clearTimeout(this.botTimer)
    for (const [hero, link] of this.links) {
      if (link.tab) void link.send({ tab: link.tab, version: this.version, frame: room.frame(hero, animate) })
    }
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
      this.pending = { revision, id }
      this.request()
      this.refresh()
    }
  }

  async leave() {
    this.closed = true
    window.clearTimeout(this.botTimer)
    if (this.host) {
      try { sessionStorage.removeItem(hostKey) } catch { /* Storage is optional. */ }
    }
    const sends = [...this.links.values()].map(l => this.host ?
      l.tab && l.send({ tab: l.tab, closed: true }) :
      l.send({ tab: this.tab, stamp: Math.max(Date.now(), this.stamp + 1), leave: true }))
    await Promise.race([Promise.allSettled(sends), new Promise(resolve => setTimeout(resolve, 1200))])
    this.dispose()
  }

  dispose() {
    window.clearTimeout(this.timer)
    window.clearTimeout(this.botTimer)
    window.removeEventListener('online', this.tick)
    document.removeEventListener('visibilitychange', this.tick)
    void this.relay.close()
  }
}
