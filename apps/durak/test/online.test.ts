import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseInvitation } from '@deckforge/multiplayer'
import { chooseBotMove, type View } from '../src/game.js'
import { roomNetwork } from '../src/online.js'

type Message = Record<string, unknown>

// Keep the real seat assignment, command receipts and log patches. Only
// delivery is manual so the test can delay a packet or replay an old one.
class Wire {
  connected = true
  receive!: (message: Message) => void
  sent: Message[] = []
  listen(_key: string, receive: (peer: string, data: Message) => void) {
    this.receive = data => receive('a'.repeat(64), data)
    return async (_peer: string, data: unknown) => { this.sent.push(JSON.parse(JSON.stringify(data))) }
  }
  connect(_token: string, _key: string | undefined, receive: (data: Message) => void) {
    this.receive = receive
    return async (data: unknown) => { this.sent.push(JSON.parse(JSON.stringify(data))) }
  }
  deliver(destination: Wire) {
    const message = this.sent.shift()
    assert.ok(message)
    destination.receive(message)
    return message
  }
  reconnect() {}
  async close() {}
}

test('Вход по ссылке, подтверждение хода с дополнением журнала и возврат ведущего в ту же комнату', t => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'], now: 100000 })
  const saved = new Map<string, string>()
  const globals = {
    window: Object.assign(new EventTarget(), { setInterval, clearInterval, setTimeout, clearTimeout }),
    document: Object.assign(new EventTarget(), { hidden: false }),
    sessionStorage: {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => saved.set(key, value),
      removeItem: (key: string) => saved.delete(key),
    },
  }
  for (const [key, value] of Object.entries(globals)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (old) Object.defineProperty(globalThis, key, old)
      else Reflect.deleteProperty(globalThis, key)
    })
  }

  const { createHost, restoreHost, Online } = roomNetwork(token => 'https://example.org/durak/#join=' + token)
  const source = createHost({ team: ['first', 'second'], host: 'first', settings: { size: 52 }, seed: 1 })
  const server = new Wire(), phone = new Wire()
  let host = new Online(source, () => {}, assert.fail, server)
  const token = parseInvitation(host.invite)
  assert.equal(token, source.token)
  const guest = new Online(token, () => {}, assert.fail, phone)
  host.connect()
  guest.connect()
  phone.deliver(server)
  server.deliver(phone)
  assert.equal(guest.lobby?.settings.size, 52)
  assert.equal(guest.lobby?.me, null)
  assert.equal(!!guest.frame, false)
  guest.pick('second')
  phone.deliver(server)
  server.deliver(phone)
  assert.ok(host.lobby?.ready)
  host.start()
  server.deliver(phone)

  let patched = false
  for (let i = 0; i < 10 && !patched; i++) {
    const before: View = guest.frame!.view!
    const active: InstanceType<typeof Online> = before.actorId === before.viewerId ? guest : host
    active.play(chooseBotMove(active.frame!.view!).id)
    if (active === guest) {
      assert.equal(guest.pendingMove?.revision, i)
      phone.deliver(server)
    }
    const response = server.deliver(phone)
    if (active === guest && before.log.length) {
      assert.equal(response.logFrom, before.log.length)
      patched = true
    }
    phone.receive(response)
    assert.equal(guest.pendingMove, undefined)
    assert.equal(guest.frame!.revision, i + 1)
    assert.deepEqual(guest.frame!.view!.log, host.frame!.view!.log)
  }
  assert.ok(patched)
  const previous = guest.frame
  host.dispose()
  t.mock.timers.tick(100)
  host = new Online(restoreHost(), () => {}, assert.fail, server)
  host.connect()
  assert.ok(!host.display.connected)
  server.deliver(phone)
  phone.deliver(server)
  server.deliver(phone)
  assert.ok(host.display.connected)
  assert.deepEqual(guest.frame, previous)
  guest.dispose()
  host.dispose()
})
