import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { parseInvitation } from '@deckforge/multiplayer'
import { chooseBotMove, type View } from '../src/game.js'
import { roomNetwork, seats } from '../src/online.js'

type Message = Record<string, unknown>

// Keep the real seat assignment, command receipts and log patches. Only
// delivery is manual so the test can delay a packet or replay an old one.
class Wire {
  connected = true
  constructor(readonly peer = 'a'.repeat(64)) {}
  receive!: (message: Message, peer: string) => void
  sent: { to?: string; message: Message }[] = []
  listen(_key: string, receive: (peer: string, data: Message) => void) {
    this.receive = (data, peer) => receive(peer, data)
    return async (to: string, data: unknown) => { this.sent.push({ to, message: JSON.parse(JSON.stringify(data)) }) }
  }
  connect(_token: string, _key: string | undefined, receive: (data: Message) => void) {
    this.receive = receive
    return async (data: unknown) => { this.sent.push({ message: JSON.parse(JSON.stringify(data)) }) }
  }
  deliver(...targets: Wire[]) {
    const packet = this.sent.shift()
    assert.ok(packet)
    const destination = packet.to ? targets.find(t => t.peer === packet.to) : targets[0]
    assert.ok(destination)
    destination.receive(packet.message, this.peer)
    return packet.message
  }
  reconnect() {}
  async close() {}
}

function browser(t: TestContext) {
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
}

test('Вход по ссылке, подтверждение хода с дополнением журнала и возврат ведущего в ту же комнату', t => {
  browser(t)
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
    phone.receive(response, server.peer)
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

function connectedRoom(t: TestContext, count: number) {
  const { createHost, Online } = roomNetwork(token => 'https://example.org/durak/#join=' + token)
  const sessions: InstanceType<typeof Online>[] = []
  t.after(() => { for (const session of sessions) session.dispose() })
  browser(t)
  const team = seats.slice(0, count)
  const source = createHost({ team, host: 'first', settings: { size: count > 6 ? 52 : 36 }, seed: 1 })
  const server = new Wire()
  const host = new Online(source, () => {}, assert.fail, server)
  host.connect()
  const phones = team.slice(1).map((_, i) => new Wire(String(i + 1).repeat(64)))
  const guests = phones.map(phone => {
    const guest = new Online(source.token, () => {}, assert.fail, phone)
    guest.connect()
    phone.deliver(server)
    server.deliver(phone)
    guest.pick('second') // All guests still see the same first vacancy.
    return guest
  })
  const broadcast = () => { while (server.sent.length) server.deliver(...phones) }
  for (const phone of phones) phone.deliver(server)
  broadcast()
  assert.ok(host.lobby?.ready)
  assert.deepEqual(host.lobby.slots, team)
  assert.deepEqual(guests.map(g => g.lobby?.me), team.slice(1))
  assert.ok(guests.every(g => g.lobby?.ready && !g.picking))
  host.start()
  broadcast()
  sessions.push(host, ...guests)
  function play() {
    const view = host.frame!.view!
    const index = view.players.findIndex(p => p.id === view.actorId)
    const active = sessions[index]!
    active.play(chooseBotMove(active.frame!.view!).id)
    if (index) phones[index - 1]!.deliver(server)
    broadcast()
  }
  async function leave(index: number) {
    await sessions[index]!.leave()
    phones[index - 1]!.deliver(server)
    broadcast()
  }
  return { host, sessions, play, leave }
}

test('Семь гостей одновременно занимают места по общей ссылке и получают личные кадры', t => {
  const { host, sessions, play } = connectedRoom(t, 8)
  for (let revision = 0; revision < 12; revision++) {
    play()
    for (const [i, session] of sessions.entries()) {
      assert.equal(session.frame!.revision, revision + 1)
      assert.equal(session.frame!.view!.viewerId, host.frame!.view!.players[i]!.id)
      assert.deepEqual(session.frame!.view!.log, host.frame!.view!.log)
      assert.equal(session.pendingMove, undefined)
    }
  }
})

test('Гость без карт покидает стол, оставшиеся видят подключение и продолжают партию', async t => {
  const { host, sessions, play, leave } = connectedRoom(t, 3)
  for (let i = 0; i < 150 && !host.frame!.view!.players.some(p => p.out); i++) play()
  const before = host.frame!
  const out = before.view!.players.findIndex(p => p.out)
  assert.ok(out > 0 && !before.view!.outcome)
  await leave(out)
  const other = out === 1 ? 2 : 1
  const guest = sessions[other]!
  for (const session of [host, guest]) {
    assert.ok(session.display.connected)
    assert.equal(session.frame!.status.canContinue, true)
    assert.equal(session.frame!.status.present.length, 2)
  }
  play()
  assert.equal(guest.frame!.revision, before.revision + 1)
  assert.deepEqual(guest.frame!.view!.log, host.frame!.view!.log)
  await leave(other)
  assert.equal(host.display.connected, false)
  assert.equal(host.frame!.status.canContinue, undefined)
})
