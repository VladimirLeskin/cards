import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { createHost, Online } from '../src/online.js'

type Message = Record<string, unknown>

// Deliver packets explicitly so a test can delay only one direction or
// replay an old reply while a newer move is still in flight.
class Wire {
  connected = true
  resets = 0
  sent: Message[] = []
  receive!: (data: Message) => void
  constructor(private readonly observer?: Wire) {}
  listen(_key: string, receive: (peer: string, data: Message) => void) {
    const first = 'a'.repeat(64), second = 'b'.repeat(64)
    this.receive = data => receive(first, data)
    if (this.observer) this.observer.receive = data => receive(second, data)
    return async (peer: string, data: unknown) => {
      const target = peer === second ? this.observer : this
      assert.ok(target)
      target.sent.push(JSON.parse(JSON.stringify(data)))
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
  reconnect() { this.resets++ }
  async close() {}
}

function connect(t: TestContext, options: Parameters<typeof createHost>[0], observer?: Wire) {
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
  const source = createHost(options)
  const server = new Wire(observer), phone = new Wire(), warnings: string[] = []
  const receipts: NonNullable<Online['pendingMove']>[] = []
  const host = new Online(source, () => {}, s => warnings.push(s), server)
  const open = () => {
    const client = new Online(source.token, (_, accepted) => {
      if (accepted) receipts.push(accepted)
    }, s => warnings.push(s), phone)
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
  assert.equal(!!guest.frame, false)
  assert.equal(guest.lobby?.me, null)
  return { host, guest, server, phone, warnings, receipts, token: source.token, reload: () => {
    guest.dispose()
    t.mock.timers.tick(10)
    return guest = open()
  } }
}

function setup(t: TestContext, observer?: Wire) {
  const clients = connect(t, {
    team: observer ? ['rick', 'morty', 'annie'] : ['rick', 'morty'], host: observer ? 'annie' : 'morty',
    settings: { advanced: true }, seed: observer ? 2 : 0,
  }, observer)
  const { host, guest, phone, server, token } = clients
  guest.pick('rick')
  phone.deliver(server)
  server.deliver(phone)
  assert.equal(guest.lobby?.me, 'rick')
  if (observer) {
    observer.receive({ app: 'deckforge.park', room: token.slice(65), tab: 'observer', stamp: 1, pick: 'morty' })
    server.deliver(phone)
  }
  assert.ok(host.lobby?.ready)
  host.start()
  const initial = server.deliver(phone)
  const stay = guest.frame!.view!.moves.find(m => m.kind === 'stay')!.id
  return { ...clients, initial, stay }
}

test('Гость меняет героя до старта, при этом места бота и ведущего сохраняются', t => {
  const { host, guest, server, phone } = connect(t, {
    team: ['rick', 'morty', 'annie'], bots: new Set(['morty']), host: 'annie',
    settings: { advanced: true }, seed: 2,
  })
  assert.deepEqual(host.lobby?.slots, [null, 'morty', 'annie'])
  guest.pick('morty')
  guest.pick('annie')
  assert.equal(phone.sent.length, 0)
  for (const hero of ['bloom', 'scout']) {
    guest.pick(hero)
    phone.deliver(server)
    server.deliver(phone)
    assert.equal(guest.lobby?.me, hero)
    assert.deepEqual(host.lobby?.slots, [hero, 'morty', 'annie'])
  }
  host.start()
  server.deliver(phone)
  assert.equal(guest.lobby, undefined)
  assert.equal(guest.frame?.status.me, 'scout')
  assert.deepEqual(guest.frame?.status.bots, ['morty'])
  const players = guest.frame!.view!.players
  assert.deepEqual(players.map(p => p.hero), ['scout', 'morty', 'annie'])
  assert.ok(players[0]!.plan && players[0]!.hand.length)
  assert.ok(players.slice(1).every(p => !p.hand.length && !p.plan))
  guest.pick('rick')
  assert.equal(phone.sent.length, 0)
})

test('Только автор получает подтверждение и только один раз, даже если ответ пришёл дважды', t => {
  const observer = new Wire()
  const { guest, phone, server, receipts, stay } = setup(t, observer)
  const previous = guest.frame
  guest.play(stay)
  const pending = guest.pendingMove
  assert.deepEqual(pending, { id: stay, revision: 0 })
  assert.equal(guest.frame, previous)
  guest.play('another')
  assert.equal(phone.sent.length, 1)
  phone.deliver(server)
  const reply = server.deliver(phone)
  assert.deepEqual(reply.accepted, pending)
  assert.ok(observer.sent.length > 0 && observer.sent.every(message => !('accepted' in message)))
  phone.receive(reply)
  assert.equal(guest.pendingMove, undefined)
  assert.equal(receipts.length, 1)
  assert.equal(receipts[0], pending)
})

test('Изменение состава, чужой вариант и более поздний ход не подтверждают предварительную анимацию', t => {
  const { guest, phone, server, receipts, initial, stay } = setup(t)
  guest.play(stay)
  const version = Number(initial.version) + 1
  phone.receive({ ...initial, version, accepted: guest.pendingMove })
  assert.equal(guest.pendingMove?.id, stay)
  phone.deliver(server)
  const reply = server.sent.shift()!
  phone.receive({ ...reply, version: version + 1, accepted: { id: 'another', revision: 0 } })
  assert.equal(guest.pendingMove, undefined)
  assert.equal(guest.frame!.revision, 1)
  guest.play(guest.frame!.view!.moves[0]!.id)
  phone.receive(reply)
  assert.ok(guest.pendingMove)
  phone.receive({ ...initial, version: version + 2, accepted: guest.pendingMove,
    frame: { ...guest.frame!, revision: 3 } })
  assert.equal(guest.pendingMove, undefined)
  assert.equal(guest.frame!.revision, 3)
  assert.deepEqual(receipts, [])
})

test('После потери подтверждения повтор возвращает полный кадр и оставшиеся эффекты', t => {
  const { guest, host, phone, server, receipts, stay } = setup(t)
  guest.play(stay)
  phone.deliver(server)
  server.deliver(phone)
  const draw = guest.frame!.view!.moves.find(m => m.kind === 'draw')!
  guest.play(draw.id)
  const pending = guest.pendingMove
  phone.deliver(server)
  const lost = server.sent.shift()!
  t.mock.timers.tick(450)
  phone.deliver(server)
  const retry = server.deliver(phone)
  assert.equal(retry.logFrom, undefined)
  assert.equal(retry.rejected, undefined)
  assert.deepEqual(retry.accepted, pending)
  assert.equal(receipts.at(-1), pending)
  assert.equal(host.frame!.revision, 2)
  assert.ok(guest.frame!.flights!.length)
  assert.deepEqual(guest.frame!.view!.log, host.frame!.view!.log)
  phone.receive(lost)
  assert.equal(receipts.length, 2)
})

test('Возвращение с уже принятым ходом восстанавливает его подтверждение в первом полном кадре', t => {
  const { guest, host, phone, server, receipts, stay, reload } = setup(t)
  guest.play(stay)
  phone.deliver(server)
  server.sent.length = 0
  t.mock.timers.tick(33000)
  assert.ok(!host.display.connected)
  phone.sent.length = 0
  const restored = reload()
  const pending = restored.pendingMove
  assert.deepEqual(pending, { id: stay, revision: 0 })
  phone.deliver(server)
  const reply = server.deliver(phone)
  assert.equal(reply.logFrom, undefined)
  assert.equal(server.sent.length, 0)
  assert.equal(receipts[0], pending)
  assert.equal(restored.pendingMove, undefined)
  assert.deepEqual(restored.frame!.view!.log, host.frame!.view!.log)
  assert.equal(host.frame!.revision, 1)
})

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
  const { guest, phone, server, initial, warnings, receipts } = setup(t)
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
  assert.deepEqual(receipts, [])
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
