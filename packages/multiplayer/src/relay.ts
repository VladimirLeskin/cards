import { Relay as Client } from 'nostr-tools/relay'
import { finalizeEvent, getPublicKey, verifyEvent, type Event } from 'nostr-tools/pure'
import { v2 } from 'nostr-tools/nip44'
import { hexToBytes } from 'nostr-tools/utils'
import { guestAddress } from './invites.js'
import { record } from './input.js'

// NIP-01 ephemeral events. Relays see fresh public keys, timing and sizes.
// Seat IDs, moves and views are inside NIP-44 encrypted messages.
const kind = 24863
const relays = ['wss://nostr.azzamo.net', 'wss://yabu.me', 'wss://relay.primal.net']
const now = () => Math.floor(Date.now() / 1000)

function endpoint(secret: Uint8Array, maxContent: number, author?: string) {
  const from = getPublicKey(secret)
  // The host can receive new visitors throughout the lobby. Keep the cache
  // bounded independently of how many guests have ever opened the link.
  const keys = new Map<string, Uint8Array>()
  function key(to: string) {
    const saved = keys.get(to)
    if (saved) return saved
    const value = v2.utils.getConversationKey(secret, to)
    if (keys.size >= 32) keys.delete(keys.keys().next().value!)
    keys.set(to, value)
    return value
  }
  // Fail synchronously on an invalid fixed destination, before opening sockets.
  if (author !== undefined) key(author)
  return {
    from,
    seal(to: string, data: unknown) {
      return finalizeEvent({ kind, tags: [['p', to]], created_at: now(), content: v2.encrypt(JSON.stringify(data), key(to)) }, secret)
    },
    // The client checks the signature and subscription filter before delivery.
    open(event: Event) {
      try {
        if (event.kind !== kind || (author !== undefined && event.pubkey !== author) || event.content.length > maxContent ||
          !event.tags.some(([tag, value]) => tag === 'p' && value === from) || !verifyEvent(event)) return
        const data = JSON.parse(v2.decrypt(event.content, key(event.pubkey)))
        if (record(data)) return data
      } catch { /* Skip malformed messages. */ }
    },
  }
}

export function address(token: string, hostKey?: string) {
  const to = hostKey ? guestAddress(token) : token.slice(0, 64)
  const local = endpoint(hexToBytes(hostKey ?? token.slice(65)), hostKey ? 4096 : 512 * 1024, to)
  return {
    from: local.from, to,
    seal: (data: unknown) => local.seal(to, data),
    open: local.open,
  }
}

type Message = Record<string, unknown>
type Receive = (peer: string, data: Message) => void

type Route = {
  url: string; delay: number; timer?: ReturnType<typeof setTimeout>
  current?: { client: Client; ready: Promise<void>; abort: AbortController; subscribed: boolean }
}

// Keep one socket per URL for all seats. An open socket alone is not enough:
// after a failed connection or CLOSED, the relay also needs a fresh REQ.
export class Relay {
  private routes: Route[] = relays.map(url => ({ url, delay: 1000 }))
  private subscriptions: ((client: Client) => void)[] = []
  private seen = new Set<string>()
  private stopped = false

  get connected() { return this.routes.some(r => r.current?.subscribed) }

  private drop(route: Route) {
    clearTimeout(route.timer)
    if (!route.current) return
    const { client, abort } = route.current
    delete route.current
    client.onclose = null
    abort.abort()
    // The browser client sends subscription CLOSE in a promise callback.
    // Let it flush before tearing down the underlying WebSocket.
    if (client.connected) {
      for (const sub of client.openSubs.values()) sub.close()
      queueMicrotask(() => client.close())
    } else client.close()
  }

  private open(route: Route) {
    const client = new Client(route.url, { enablePing: true })
    const abort = new AbortController()
    const retry = () => {
      if (route.current?.client !== client) return
      this.drop(route)
      route.timer = setTimeout(() => this.open(route), route.delay)
      route.delay = Math.min(30000, route.delay * 2)
    }
    client.onclose = retry
    route.timer = setTimeout(retry, 8000)
    const ready = client.connect({ abort: abort.signal }).then(() => {
      if (route.current?.client !== client) return
      clearTimeout(route.timer)
      for (const subscribe of this.subscriptions) subscribe(client)
      route.current.subscribed = true
      // Do not reset the backoff for a server that immediately refuses a REQ.
      route.timer = setTimeout(() => { route.delay = 1000 }, 15000)
    }).catch(retry)
    route.current = { client, ready, abort, subscribed: false }
  }

  reconnect() {
    if (this.stopped || !this.subscriptions.length) return
    for (const route of this.routes) {
      this.drop(route)
      route.delay = 1000
      this.open(route)
    }
  }

  private subscribe(from: string, author: string | undefined, open: (event: Event) => Message | undefined, receive: Receive) {
    const subscribe = (client: Client) => {
      client.subscribe([{ kinds: [kind], '#p': [from], ...(author ? { authors: [author] } : {}) }], {
        onclose: () => client.onclose?.(),
        // Skip copies from slower relays before parsing and verifying them.
        // Only a previously verified and decrypted event goes into seen.
        alreadyHaveEvent: id => this.seen.has(id),
        onevent: event => {
          if (!client.connected || this.seen.has(event.id)) return
          const msg = open(event)
          if (!msg) return
          if (this.seen.size >= 256) this.seen.delete(this.seen.values().next().value!)
          this.seen.add(event.id)
          receive(event.pubkey, msg)
        },
      })
    }
    this.subscriptions.push(subscribe)
    if (this.subscriptions.length === 1) this.reconnect()
    else for (const { current } of this.routes) if (current?.subscribed) subscribe(current.client)
  }

  private async publish(event: Event) {
    const sent = this.routes.map(async route => {
      const { current } = route
      if (!current?.subscribed) await current?.ready
      if (route.current !== current || !current?.client.connected) throw Error('Нет соединения')
      return current.client.publish(event)
    })
    // Another relay may succeed even if one is unreachable. The game
    // acknowledges a move only with a fresh view from the host.
    await Promise.any(sent).catch(() => undefined)
  }

  connect(token: string, hostKey: string | undefined, receive: (msg: Message) => void) {
    const peer = address(token, hostKey)
    this.subscribe(peer.from, peer.to, peer.open, (_, msg) => receive(msg))
    return async (data: unknown) => {
      if (!this.stopped) await this.publish(peer.seal(data))
    }
  }

  listen(key: string, receive: Receive) {
    const host = endpoint(hexToBytes(key), 4096)
    this.subscribe(host.from, undefined, host.open, receive)
    return async (peer: string, data: unknown) => {
      if (!this.stopped) await this.publish(host.seal(peer, data))
    }
  }

  async close() {
    if (this.stopped) return
    this.stopped = true
    for (const route of this.routes) this.drop(route)
    this.subscriptions = []
    this.seen.clear()
  }
}
