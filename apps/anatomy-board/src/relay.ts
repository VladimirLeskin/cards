import { SimplePool, type SubCloser } from 'nostr-tools/pool'
import { finalizeEvent, getPublicKey, verifyEvent, type Event } from 'nostr-tools/pure'
import { v2 } from 'nostr-tools/nip44'
import { hexToBytes } from 'nostr-tools/utils'
import { record } from './model.js'

// NIP-01 ephemeral events. Relays see fresh public keys, timing and sizes.
// Seat IDs, moves and views are inside NIP-44 encrypted messages.
const kind = 24863
const relays = ['wss://nostr.azzamo.net', 'wss://yabu.me', 'wss://relay.primal.net']
const now = () => Math.floor(Date.now() / 1000)

export function address(token: string, hostKey?: string) {
  const guestKey = token.slice(65)
  const secret = hexToBytes(hostKey ?? guestKey)
  const from = getPublicKey(secret)
  const to = hostKey ? getPublicKey(hexToBytes(guestKey)) : token.slice(0, 64)
  const key = v2.utils.getConversationKey(secret, to)
  return {
    from, to,
    seal(data: unknown) {
      return finalizeEvent({ kind, tags: [['p', to]], created_at: now(), content: v2.encrypt(JSON.stringify(data), key) }, secret)
    },
    // SimplePool checks the signature and subscription filter before delivery.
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

export class Relay {
  private pool = new SimplePool({ enableReconnect: true })
  private stopped = false
  private subscriptions: SubCloser[] = []

  get connected() { return [...this.pool.listConnectionStatus().values()].some(Boolean) }

  connect(token: string, hostKey: string | undefined, receive: (msg: Record<string, unknown>) => void) {
    const peer = address(token, hostKey)
    const sub = this.pool.subscribe(relays, { kinds: [kind], authors: [peer.to], '#p': [peer.from] }, {
      onevent: event => {
        if (this.stopped) return
        const msg = peer.open(event)
        if (msg) receive(msg)
      },
    })
    this.subscriptions.push(sub)
    return async (data: unknown) => {
      if (this.stopped) return
      const sent = this.pool.publish(relays, peer.seal(data), { maxWait: 4500 })
      // Another relay may succeed even if one is unreachable. The game
      // acknowledges a move only with a fresh view from the host.
      await Promise.any(sent).catch(() => undefined)
    }
  }

  async close() {
    if (this.stopped) return
    this.stopped = true
    // Let the client send CLOSE for each subscription before closing sockets.
    await Promise.allSettled(this.subscriptions.map(sub => sub.close()))
    this.pool.destroy()
  }
}
