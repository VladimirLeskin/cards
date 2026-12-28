import { Relay as Client } from 'nostr-tools/relay'
import { finalizeEvent, getPublicKey, verifyEvent, type Event } from 'nostr-tools/pure'
import { v2 } from 'nostr-tools/nip44'
import { hexToBytes } from 'nostr-tools/utils'
import { guestAddress } from './invites.js'
import { record } from './model.js'

// NIP-01 ephemeral events. Relays see fresh public keys, timing and sizes.
// Seat IDs, moves and views are inside NIP-44 encrypted messages.
const kind = 24863
const relays = ['wss://nostr.azzamo.net', 'wss://yabu.me', 'wss://relay.primal.net']
const now = () => Math.floor(Date.now() / 1000)

export function address(token: string, hostKey?: string) {
  const secret = hexToBytes(hostKey ?? token.slice(65))
  const from = getPublicKey(secret)
  const to = hostKey ? guestAddress(token) : token.slice(0, 64)
  const key = v2.utils.getConversationKey(secret, to)
  return {
    from, to,
    seal(data: unknown) {
      return finalizeEvent({ kind, tags: [['p', to]], created_at: now(), content: v2.encrypt(JSON.stringify(data), key) }, secret)
    },
    // The client checks the signature and subscription filter before delivery.
    open(event: Event) {
      if (event.kind !== kind || event.pubkey !== to || event.content.length > (hostKey ? 4096 : 512 * 1024) ||
        !event.tags.some(([tag, value]) => tag === 'p' && value === from) || !verifyEvent(event)) return
      try {
        const data = JSON.parse(v2.decrypt(event.content, key))
        if (record(data)) return data
      } catch { /* Skip malformed messages. */ }
    },
  }
}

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

  connect(token: string, hostKey: string | undefined, receive: (msg: Record<string, unknown>) => void) {
    const peer = address(token, hostKey)
    const subscribe = (client: Client) => {
      client.subscribe([{ kinds: [kind], authors: [peer.to], '#p': [peer.from] }], {
        onclose: () => client.onclose?.(),
        // Skip copies from slower relays before parsing and verifying them.
        // Only a previously verified and decrypted event goes into seen.
        alreadyHaveEvent: id => this.seen.has(id),
        onevent: event => {
          if (!client.connected || this.seen.has(event.id)) return
          const msg = peer.open(event)
          if (!msg) return
          if (this.seen.size >= 256) this.seen.delete(this.seen.values().next().value!)
          this.seen.add(event.id)
          receive(msg)
        },
      })
    }
    this.subscriptions.push(subscribe)
    if (this.subscriptions.length === 1) this.reconnect()
    else for (const { current } of this.routes) if (current?.subscribed) subscribe(current.client)
    return async (data: unknown) => {
      if (this.stopped) return
      const event = peer.seal(data)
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
  }

  async close() {
    if (this.stopped) return
    this.stopped = true
    for (const route of this.routes) this.drop(route)
    this.subscriptions = []
    this.seen.clear()
  }
}
