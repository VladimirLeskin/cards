import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { createHost, Online } from '../src/online.js'
import { Room } from '../src/room.js'

type Message = Record<string, unknown>

// Deliver packets explicitly so a test can delay only one direction or
// replay an old reply while a newer move is still in flight.
class Wire {
  connected = true
  resets = 0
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
  reconnect() { this.resets++ }
  async close() {}
}

function setup(t: TestContext) {
  t.mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'], now: 100000 })
  const storage = new Map<string, string>()
  const globals = {
    window: Object.assign(new EventTarget(), { setInterval, clearInterval, setTimeout, clearTimeout }),
    document: Object.assign(new EventTarget(), { hidden: false }),
    location: new URL('https://example.org/park/#host'),
    sessionStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
  }
  const old = Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const)
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, value })
  const source = createHost(new Room(['rick', 'morty'], new Set(), true, 'morty', 0))
  const server = new Wire(), phone = new Wire(), warnings: string[] = []
  const host = new Online(source, () => {}, s => warnings.push(s), server)
  const open = () => {
    const client = new Online(source.seats[0]!.token, () => {}, s => warnings.push(s), phone)
    client.connect()
    return client
  }
  host.connect()
  let guest = open()
  t.after(() => {
    guest.dispose()
    host.dispose()
    for (const [key, descriptor] of old) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else Reflect.deleteProperty(globalThis, key)
    }
  })
  phone.deliver(server)
  server.deliver(phone)
  host.start()
  const initial = server.deliver(phone)
  const stay = guest.frame!.view!.moves.find(m => m.kind === 'stay')!.id
  return { host, guest, server, phone, warnings, initial, stay, reload: () => {
    guest.dispose()
    t.mock.timers.tick(10)
    return guest = open()
  } }
}

test('Пропавший ход повторяется через 450 мс, подтверждение отменяет дальнейшие повторы', t => {
  const { host, guest, phone, server, stay } = setup(t)
  guest.play(stay)
  const lost = phone.sent.shift()!
  t.mock.timers.tick(449)
  assert.equal(phone.sent.length, 0)
  t.mock.timers.tick(1)
  const retry = phone.deliver(server)
  assert.equal(retry.id, lost.id)
  assert.equal(retry.revision, lost.revision)
  assert.ok(Number(retry.stamp) > Number(lost.stamp))
  server.deliver(phone)
  server.receive(lost)
  assert.equal(host.frame!.revision, 1)
  assert.ok(!guest.display.sending)
  t.mock.timers.tick(5000)
  assert.equal(phone.sent.length, 0)
  assert.equal(phone.resets, 0)
})

test('После потери ответа второй повтор приходит через полторы секунды и не дублирует действие', t => {
  const { host, guest, phone, server, stay } = setup(t)
  guest.play(stay)
  phone.deliver(server)
  server.sent.length = 0
  t.mock.timers.tick(450)
  phone.sent.length = 0
  t.mock.timers.tick(1050)
  phone.deliver(server)
  server.deliver(phone)
  assert.equal(host.frame!.revision, 1)
  assert.equal(guest.frame!.revision, 1)
  assert.ok(!guest.display.sending)
  assert.equal(phone.resets, 0)
})

test('Выход во время ожидания отменяет ранние повторы', t => {
  const { guest, phone, stay } = setup(t)
  guest.play(stay)
  guest.dispose()
  phone.sent.length = 0
  t.mock.timers.tick(10000)
  assert.equal(phone.sent.length, 0)
})

test('Подтверждение передаёт только новые записи, журнал гостя совпадает с журналом ведущего', t => {
  const { guest, host, phone, server, stay } = setup(t)
  const before = guest.frame!.view!.log.slice()
  assert.ok(before.length > 0)
  guest.play(stay)
  assert.equal(phone.deliver(server).logSize, before.length)
  const reply = server.sent.shift()!
  assert.equal(reply.logFrom, before.length)
  const packet = JSON.stringify(reply)
  assert.deepEqual(JSON.parse(packet).frame.view.log, host.frame!.view!.log.slice(before.length))
  phone.receive(JSON.parse(packet))
  phone.receive(JSON.parse(packet))
  assert.deepEqual(guest.frame!.view!.log, host.frame!.view!.log)
  assert.ok(!guest.display.sending)
})

test('Если журнал не совпал, повтор восстанавливает полный стол без повторного хода', t => {
  const { guest, host, phone, server, stay } = setup(t)
  guest.play(stay)
  phone.deliver(server)
  phone.receive({ ...server.sent.shift()!, logFrom: 999 })
  assert.ok(guest.display.sending)
  t.mock.timers.tick(450)
  phone.deliver(server)
  assert.equal(server.deliver(phone).logFrom, undefined)
  assert.deepEqual(guest.frame!.view!.log, host.frame!.view!.log)
  assert.equal(host.frame!.revision, 1)
  assert.ok(!guest.display.sending)
})

test('Пропавший ответ, дубликат и повтор хода не приводят к потере команды или двойному ходу', t => {
  const { host, guest, phone, server, initial, stay, warnings } = setup(t)
  guest.play(stay)
  phone.deliver(server)
  assert.equal(host.frame!.revision, 1)
  server.sent.length = 0
  phone.receive(initial)
  assert.ok(guest.display.sending)
  t.mock.timers.tick(6000)
  assert.ok(phone.resets > 0)
  assert.ok(guest.display.sending)
  assert.match(guest.info, /подтверждения/)
  phone.deliver(server)
  server.deliver(phone)
  assert.equal(guest.frame!.revision, 1)
  assert.ok(!guest.display.sending && guest.display.connected)
  assert.equal(host.frame!.revision, 1)
  assert.deepEqual(warnings, [])
})

test('Первое сообщение после долгого обрыва и перезагрузки вкладки содержит сохранённый ход', t => {
  const { host, guest, phone, server, stay, reload } = setup(t)
  guest.play(stay)
  t.mock.timers.tick(33000)
  assert.ok(!host.display.connected)
  assert.equal(host.frame!.revision, 0)
  phone.sent.length = 0
  const restored = reload()
  assert.equal(phone.deliver(server).id, stay)
  server.deliver(phone)
  assert.ok(host.display.connected && restored.display.connected && !restored.display.sending)
  assert.equal(host.frame!.revision, 1)
  assert.equal(restored.frame!.revision, 1)
  reload()
  assert.equal(phone.sent[0]!.id, undefined)
})

test('Изменение состава подключений не подтверждает ход, явный отказ возвращает управление', t => {
  const { guest, phone, server, initial, warnings } = setup(t)
  guest.play('unavailable')
  const version = Number(initial.version) + 1
  phone.receive({ ...initial, version })
  assert.ok(guest.display.sending)
  phone.deliver(server)
  const reply = server.sent.shift()!
  assert.ok(reply.rejected)
  phone.receive({ ...reply, version })
  assert.ok(!guest.display.sending && guest.display.connected)
  assert.match(warnings[0]!, /отклонил/)
})

test('Даже при постоянных обновлениях от ведущего гость сообщает, что он на связи', t => {
  const { phone, server, host, initial } = setup(t)
  for (let i = 1; i <= 14; i++) {
    phone.receive({ ...initial, version: Number(initial.version) + i })
    t.mock.timers.tick(3000)
    if (phone.sent.length) phone.deliver(server)
    assert.ok(host.display.connected)
  }
  assert.equal(server.resets, 0)
})

test('При смене сети браузер сразу возобновляет неподтверждённую отправку', t => {
  const { guest, phone, server, stay } = setup(t)
  guest.play(stay)
  phone.sent.length = 0
  window.dispatchEvent(new Event('online'))
  assert.equal(phone.resets, 1)
  assert.equal(phone.deliver(server).id, stay)
  server.deliver(phone)
  assert.equal(guest.frame!.revision, 1)
  assert.ok(!guest.display.sending)
})
