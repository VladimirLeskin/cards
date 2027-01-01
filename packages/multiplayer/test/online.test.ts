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

const setupRoom = { team: ['a','b'], host: 'a', settings: { mode: 'count' }, seed: 1 }
const app = (namespace: string, formatInvite?: (token: string) => string, fixedSeats = false) => multiplayer<F, Settings>({
  fixedSeats,
  heroes: ['a','b','c'], limits: { min: 2, max: 3 },
  isSettings: (value: unknown): value is Settings =>
    !!value && typeof value === 'object' && 'mode' in value && value.mode === 'count',
  createRoom: () => new CounterRoom(),
  ...(formatInvite ? { formatInvite } : {}),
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
  receiveFrom!: (peer: string, data: Message) => void
  recipients: string[] = []
  listen(_key: string, receive: (peer: string, data: Message) => void) {
    this.receiveFrom = receive
    this.receive = data => receive('a'.repeat(64), data)
    return async (peer: string, data: unknown) => {
      this.recipients.push(peer)
      this.sent.push(JSON.parse(JSON.stringify(data)))
    }
  }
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
  const game = app('test.demo'), source = game.createHost(setupRoom)
  const server = new Wire(), phone = new Wire(), receipts: string[] = []
  const token = source.token
  function open(api: typeof game, input: typeof source | string, wire: Wire) {
    const client = new api.Online(input, (_, ack) => { if (ack) receipts.push(ack.id) }, () => {}, wire)
    clients.push(client)
    client.connect()
    return client
  }
  const host = open(game, source, server), guest = open(game, token, phone)
  phone.deliver(server)
  server.deliver(phone)
  guest.pick('b')
  phone.deliver(server)
  server.deliver(phone)
  host.start()
  server.deliver(phone)
  return { game, source, token, open, host, guest, server, phone, receipts }
}

test('Одна ссылка открывает выбор всем, первый выбор занимает место, смена сохраняет порядок', t => {
  const { open } = setup(t)
  const api = app('test.lobby')
  const source = api.createHost({ ...setupRoom, team: ['b','a','c'] })
  const wire = new Wire(), host = open(api, source, wire)
  const alpha = 'a'.repeat(64), beta = 'b'.repeat(64)
  const send = (peer: string, stamp: number, pick: string) => wire.receiveFrom(peer,
    { app: 'test.lobby', tab: 'same-tab-name', stamp, room: source.token.slice(65), pick })
  assert.deepEqual(host.lobby?.slots, [null,'a',null])
  assert.equal(source.room, undefined)
  host.start()
  assert.equal(host.frame, undefined)
  send(alpha, 1, 'c')
  send(beta, 1, 'c')
  assert.deepEqual(host.lobby?.slots, ['c','a',null])
  assert.equal(wire.recipients.at(-1), beta)
  const reply = wire.sent.at(-1)!
  assert.deepEqual(reply.lobby, { settings: setupRoom.settings, me: null, host: 'a',
    present: ['c','a'], bots: [], ready: false, slots: ['c','a',null] })
  assert.equal(reply.frame, undefined)
  assert.ok(!JSON.stringify(reply).includes(alpha))
  send(alpha, 2, 'a')
  send(alpha, 3, 'unknown')
  assert.deepEqual(host.lobby?.slots, ['c','a',null])
  send(alpha, 4, 'b')
  send(beta, 2, 'c')
  send(alpha, 1, 'c')
  assert.deepEqual(host.lobby?.slots, ['b','a','c'])
  assert.ok(host.lobby?.ready)
  const saved = api.restoreHost()
  assert.equal(saved.room, undefined)
  const restored = open(api, saved, new Wire())
  assert.deepEqual(restored.lobby?.slots, host.lobby?.slots)
  assert.ok(!restored.lobby?.ready)
  t.mock.timers.tick(33000)
  assert.deepEqual(restored.lobby?.slots, [null,'a',null])
})

test('Потерянный ответ на выбор повторяется, явный выход до начала освобождает героя', async t => {
  const { open } = setup(t)
  const api = app('test.picker'), source = api.createHost(setupRoom)
  const wire = new Wire(), phone = new Wire()
  const host = open(api, source, wire), guest = open(api, source.token, phone)
  phone.deliver(wire)
  wire.deliver(phone)
  guest.pick('a')
  assert.equal(phone.sent.length, 0)
  guest.pick('c')
  phone.deliver(wire)
  wire.sent.shift()
  assert.equal(guest.picking, 'c')
  t.mock.timers.tick(1000)
  phone.deliver(wire)
  wire.deliver(phone)
  assert.equal(guest.picking, undefined)
  assert.equal(guest.lobby?.me, 'c')
  assert.equal(host.lobby?.ready, true)
  await guest.leave()
  phone.deliver(wire)
  assert.deepEqual(host.lobby?.slots, ['a',null])
  assert.equal(host.lobby?.ready, false)
})

test('Общая ссылка не даёт места после старта. Возвращается только исходный участник', async t => {
  const { host, server, phone, guest, token, game, open } = setup(t)
  await guest.leave()
  phone.deliver(server)
  const request = { app: 'test.demo', room: token.slice(65), tab: 'other', stamp: 1, pick: 'b' }
  server.receiveFrom('e'.repeat(64), { ...request, room: 'wrong' })
  assert.equal(server.sent.length, 0)
  server.receiveFrom('e'.repeat(64), request)
  assert.deepEqual(server.sent.shift(), { app:'test.demo', tab:'other', unavailable:'started' })
  assert.equal(host.display.connected, false)
  t.mock.timers.tick(33000)
  const back = open(game, token, phone)
  phone.deliver(server)
  server.deliver(phone)
  assert.equal(back.frame?.status.me, 'b')
  assert.equal(host.display.connected, true)
  back.pick('c')
  assert.equal(phone.sent.length, 0)
})

test('Отложенный повтор не присваивает героя после отказа и выхода другого игрока', t => {
  const { open } = setup(t)
  const api = app('test.retry'), source = api.createHost(setupRoom)
  const server = new Wire(), host = open(api, source, server)
  const hello = { app: 'test.retry', room: source.token.slice(65), tab: 'guest' }
  const first = '1'.repeat(64), second = '2'.repeat(64)
  server.receiveFrom(first, { ...hello, stamp: 1, pick: 'b', pickId: 'won' })
  server.receiveFrom(second, { ...hello, stamp: 1, pick: 'b', pickId: 'declined' })
  server.receiveFrom(first, { ...hello, stamp: 2, leave: true })
  server.receiveFrom(second, { ...hello, stamp: 2, pick: 'b', pickId: 'declined' })
  assert.deepEqual(host.lobby?.slots, ['a',null])
  server.receiveFrom(second, { ...hello, stamp: 3, pick: 'b', pickId: 'fresh' })
  assert.equal(host.lobby?.ready, true)
  const reloaded = new Wire(), restored = open(api, api.restoreHost(), reloaded)
  reloaded.receiveFrom(second, { ...hello, stamp: 4, leave: true })
  assert.deepEqual(restored.lobby?.slots, ['a',null])
})

test('Пользователь без места получает отказ при старте и больше не участвует в обмене', t => {
  const { open } = setup(t)
  const api = app('test.full'), source = api.createHost(setupRoom)
  const server = new Wire(), host = open(api, source, server)
  const hello = { app: 'test.full', room: source.token.slice(65), tab: 'other', stamp: 1 }
  const extra = 'e'.repeat(64)
  server.receiveFrom(extra, hello)
  server.receiveFrom('a'.repeat(64), { ...hello, pick: 'b' })
  server.sent.length = server.recipients.length = 0
  host.start()
  assert.deepEqual(server.recipients, [extra, 'a'.repeat(64)])
  assert.equal(server.sent[0]!.unavailable, 'started')
  assert.equal(server.sent[0]!.frame, undefined)
  assert.ok(server.sent[1]!.frame)
  server.receiveFrom(extra, { ...hello, stamp: 2, id: 'add', revision: 0 })
  assert.equal(host.frame?.revision, 0)
  assert.equal(server.sent.at(-1)?.unavailable, 'started')
})

test('После перезагрузки ведущий может закрыть комнату ещё до опроса со стороны гостей', async t => {
  const { game, guest, open, phone } = setup(t)
  const wire = new Wire()
  const restored = open(game, game.restoreHost(), wire)
  assert.equal(wire.sent.shift()?.resume, true)
  await restored.leave()
  wire.deliver(phone)
  assert.ok(guest.closed)
})

test('Адрес приглашения задаёт приложение, место и ключ при восстановлении сохраняются', t => {
  const { open, source, token, host } = setup(t)
  assert.equal(host.invite, 'https://example.org/game/#join=' + token)
  const embedded = app('test.invite', token => 'https://example.org/app123#join=' + token)
  const current = open(embedded, source, new Wire())
  assert.equal(current.invite, 'https://example.org/app123#join=' + token)
  current.dispose()
  const restored = open(embedded, embedded.restoreHost(), new Wire())
  assert.deepEqual(restored.invite, current.invite)
})

test('Возврат ведущего в пустую комнату обновляет подписку перед входом первого гостя', t => {
  const { open } = setup(t)
  const api = app('test.empty'), source = api.createHost(setupRoom)
  const wire = new Wire(), host = open(api, source, wire)
  const reconnect = t.mock.method(wire, 'reconnect')
  host.resume()
  assert.equal(reconnect.mock.callCount(), 0)
  t.mock.timers.tick(11000)
  host.resume()
  host.resume()
  assert.equal(reconnect.mock.callCount(), 1)
  wire.receive({ app: 'test.empty', room: source.token.slice(65), tab: 'guest', stamp: 1, pick: 'b' })
  assert.equal(host.lobby?.ready, true)
})

test('Возврат в приложение повторяет неподтверждённый ход без второго применения', t => {
  const { guest, phone, server, host, receipts } = setup(t)
  const reconnect = t.mock.method(phone, 'reconnect')
  guest.play('add')
  phone.deliver(server)
  server.sent.shift()
  phone.connected = false
  guest.resume()
  assert.equal(reconnect.mock.callCount(), 1)
  phone.deliver(server)
  server.deliver(phone)
  assert.equal(guest.pendingMove, undefined)
  assert.deepEqual(receipts, ['add'])
  assert.equal(host.frame!.view!.total, 1)
})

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
  const second = other.createHost(setupRoom)
  open(other, second, new Wire())
  assert.equal(open(other, token, new Wire()).pendingMove, undefined)
  assert.equal(open(game, second.token, new Wire()).pendingMove, undefined)
  assert.deepEqual(open(game, token, new Wire()).pendingMove, { id: 'add', revision: 0 })
  const first = game.restoreHost(), next = other.restoreHost()
  assert.deepEqual(first.draft, source.draft)
  assert.deepEqual(next.draft, second.draft)
  assert.notEqual(first.key, next.key)
  assert.equal(first.room!.frame('a').view!.total, 1)
  assert.ok(!first.room!.ready)
  assert.ok(!next.room)
})

test('При одновременном входе на одно место ведущий распределяет гостей по свободным местам', t => {
  const { open } = setup(t)
  const api = app('test.fixed', undefined, true)
  assert.throws(() => api.createHost({ ...setupRoom, team: ['a','c','b'] }))
  const source = api.createHost({ ...setupRoom, team: ['a','b','c'] })
  const wire = new Wire(), host = open(api, source, wire)
  const send = (peer: string, stamp: number, extra: Message) => wire.receiveFrom(peer.repeat(64),
    { app: 'test.fixed', tab: peer, stamp, room: source.token.slice(65), ...extra })
  send('a', 1, { pick: 'b' })
  send('b', 1, { pick: 'b' })
  assert.deepEqual(host.lobby?.slots, ['a','b','c'])
  assert.ok(host.lobby?.ready)
  send('a', 2, { leave: true })
  send('b', 2, { pick: 'b' })
  assert.deepEqual(host.lobby?.slots, ['a',null,'c'])
  send('c', 1, { pick: 'c' })
  assert.deepEqual(host.lobby?.slots, ['a','b','c'])
  assert.ok(host.lobby?.ready)
})
