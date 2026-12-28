import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { HostedRoom, isRoomFrame, multiplayer, type Frame } from '../src/index.js'

type View = { log: string[]; total: number }
type Settings = { mode: string }
type F = Frame<View, Settings>

class CounterRoom extends HostedRoom<View, Settings> {
  constructor(private total = 0, started = false) {
    super({ team: ['a', 'b'], host: 'a', settings: { mode: 'count' }, started, revision: total })
  }
  protected apply(seat: number, id: string) {
    if (seat !== 1 || id !== 'add') return false
    this.total++
    return true
  }
  protected project() { return { view: { log: ['begin'], total: this.total } } }
  protected snapshot() { return this.total }
  static restore(raw: unknown) {
    if (!raw || typeof raw !== 'object' || !('party' in raw) || typeof raw.party !== 'number' ||
      !('started' in raw) || typeof raw.started !== 'boolean') throw Error('Неверный снимок')
    return new CounterRoom(raw.party, raw.started)
  }
}

const app = (namespace: string) => multiplayer<F>({
  namespace, restore: CounterRoom.restore,
  isFrame: (value: unknown): value is F =>
    isRoomFrame(value, { min: 2, max: 2 }, id => id === 'a' || id === 'b') && value.status.mode === 'count' &&
    (!value.status.started || !!value.view && typeof value.view === 'object' &&
      'total' in value.view && typeof value.view.total === 'number'),
})

type Message = Record<string, unknown>
class Wire {
  connected = true
  sent: Message[] = []
  receive!: (data: Message) => void
  connect(_token: string, _key: string | undefined, receive: (data: Message) => void) {
    this.receive = receive
    return async (data: unknown) => { this.sent.push(JSON.parse(JSON.stringify(data))) }
  }
  deliver(to: Wire) {
    const message = this.sent.shift()
    assert.ok(message)
    to.receive(message)
    return message
  }
  reconnect() {}
  async close() {}
}

function setup(t: TestContext) {
  t.mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'], now: 100000 })
  const storage = new Map<string, string>()
  const globals = {
    window: Object.assign(new EventTarget(), { setInterval, clearInterval, setTimeout, clearTimeout }),
    document: new EventTarget(), location: new URL('https://example.org/game/'),
    sessionStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
  }
  const old = Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const)
  const clients: { dispose(): void }[] = []
  t.after(() => {
    for (const client of clients) client.dispose()
    for (const [key, descriptor] of old) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else Reflect.deleteProperty(globalThis, key)
    }
  })
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, value })
  const game = app('test.demo'), source = game.createHost(new CounterRoom())
  const server = new Wire(), phone = new Wire(), receipts: string[] = []
  const token = source.seats[0]!.token
  function open(api: typeof game, input: typeof source | string, wire: Wire) {
    const client = new api.Online(input, (_, ack) => { if (ack) receipts.push(ack.id) }, () => {}, wire)
    clients.push(client)
    client.connect()
    return client
  }
  const host = open(game, source, server), guest = open(game, token, phone)
  phone.deliver(server)
  server.deliver(phone)
  host.start()
  server.deliver(phone)
  return { game, source, token, open, host, guest, server, phone, receipts }
}

test('Потерянный ответ восстанавливается без повторного применения команды и второго подтверждения', t => {
  const { host, guest, server, phone, receipts } = setup(t)
  guest.play('add')
  guest.play('add')
  assert.equal(phone.sent.length, 1)
  phone.deliver(server)
  const lost = server.sent.shift()!
  assert.ok(guest.pendingMove)
  t.mock.timers.tick(450)
  phone.deliver(server)
  server.deliver(phone)
  phone.receive(lost)
  assert.equal(guest.pendingMove, undefined)
  assert.deepEqual(receipts, ['add'])
  assert.equal(host.frame!.view!.total, 1)
  assert.equal(guest.frame!.view!.total, 1)
  t.mock.timers.tick(3000)
  assert.equal(phone.sent.length, 0)
})

test('Чужое приложение не может отправить ход или подтвердить его', t => {
  const { host, guest, server, phone } = setup(t)
  guest.play('add')
  const request = phone.sent[0]!
  server.receive({ ...request, app: 'test.other' })
  assert.equal(host.frame!.revision, 0)
  assert.equal(server.sent.length, 0)
  phone.deliver(server)
  assert.equal(host.frame!.revision, 1)
  phone.receive({ ...server.sent[0]!, app: 'test.other' })
  assert.ok(guest.pendingMove)
  server.deliver(phone)
  assert.equal(guest.pendingMove, undefined)
})

test('Кадр с неподходящими настройками игры не подтверждает ход и не заменяет стол', t => {
  const { guest, server, phone, receipts } = setup(t)
  const before = guest.frame
  guest.play('add')
  phone.deliver(server)
  const reply = server.sent[0]!, frame = reply.frame as F
  phone.receive({ ...reply, frame: { ...frame, status: { ...frame.status, mode: 'other' } } })
  assert.equal(guest.frame, before)
  assert.ok(guest.pendingMove)
  assert.deepEqual(receipts, [])
  server.deliver(phone)
  assert.equal(guest.pendingMove, undefined)
  assert.deepEqual(receipts, ['add'])
})

test('Две игры в одной вкладке восстанавливают только свои комнаты, приглашения и неподтверждённые ходы', t => {
  const { game, token, source, guest, server, phone, open } = setup(t)
  guest.play('add')
  phone.deliver(server)
  assert.ok(guest.pendingMove)
  guest.dispose()
  const other = app('test.other')
  assert.throws(() => other.restoreHost())
  const second = other.createHost(new CounterRoom())
  open(other, second, new Wire())
  assert.equal(open(other, token, new Wire()).pendingMove, undefined)
  assert.equal(open(game, second.seats[0]!.token, new Wire()).pendingMove, undefined)
  assert.deepEqual(open(game, token, new Wire()).pendingMove, { id: 'add', revision: 0 })
  const first = game.restoreHost(), next = other.restoreHost()
  assert.deepEqual(first.seats, source.seats)
  assert.deepEqual(next.seats, second.seats)
  assert.notEqual(first.key, next.key)
  assert.equal(first.room.frame('a').view!.total, 1)
  assert.ok(!first.room.ready)
  assert.ok(!next.room.started)
})
