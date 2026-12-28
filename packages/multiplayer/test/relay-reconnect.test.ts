import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { useWebSocketImplementation } from 'nostr-tools/relay'
import type { Event } from 'nostr-tools/pure'
import { newInvite, newKey } from '../src/invites.js'
import { address, Relay } from '../src/relay.js'

// Exercise the installed Nostr client's connection lifecycle without a network.
class Socket {
  static all: Socket[] = []
  static OPEN = 1
  static CLOSED = 3
  readyState = 0
  ack = true
  requests: string[] = []
  filters: unknown[] = []
  events: string[] = []
  published: Event[] = []
  onopen?: () => void
  onclose?: (event: object) => void
  onerror?: () => void
  onmessage?: (event: { data: string }) => void

  constructor(readonly url: string) { Socket.all.push(this) }
  open() { this.readyState = Socket.OPEN; this.onopen?.() }
  close() { this.readyState = Socket.CLOSED; this.onclose?.({}) }
  receive(...payload: unknown[]) { this.onmessage?.({ data: JSON.stringify(payload) }) }
  send(raw: string) {
    if (this.readyState !== Socket.OPEN) return
    const [type, arg, filter] = JSON.parse(raw)
    if (type === 'REQ') {
      this.requests.push(arg)
      this.filters.push(filter)
    }
    if (type === 'EVENT') {
      this.events.push(arg.id)
      this.published.push(arg)
      if (this.ack) this.receive('OK', arg.id, true, 'accepted')
    }
  }
}

function setup(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  Socket.all = []
  useWebSocketImplementation(Socket)
  const relay = new Relay()
  t.after(async () => {
    await relay.close()
    useWebSocketImplementation(WebSocket)
  })
  const wait = (ms = 0) => {
    t.mock.timers.tick(ms)
    return new Promise<void>(resolve => setImmediate(resolve))
  }
  return { relay, wait }
}

test('Одна подписка ведущего различает гостей и доставляет ответы только адресатам', async t => {
  const { relay, wait } = setup(t)
  const key = newKey(), first = address(newInvite(key)), second = address(newInvite(key))
  const inbox: unknown[] = []
  const send = relay.listen(key, (peer, data) => inbox.push({ peer, data }))
  for (const socket of Socket.all) socket.open()
  await wait()
  const firstChoice = { character: 'a', peer: second.from }
  const secondChoice = { character: 'b' }
  const events = [first.seal(firstChoice), second.seal(secondChoice)]
  for (const socket of Socket.all) {
    assert.deepEqual(socket.filters, [{ kinds: [events[0]!.kind], '#p': [first.to] }])
    for (const event of events) socket.receive('EVENT', socket.requests[0], event)
  }
  assert.deepEqual(inbox, [{ peer: first.from, data: firstChoice }, { peer: second.from, data: secondChoice }])
  await send(second.from, { hand: ['b'] })
  await send(first.from, { hand: ['a'] })
  assert.equal(Socket.all.length, 3)
  const [b, a] = Socket.all[0]!.published
  assert.deepEqual(second.open(b!), { hand: ['b'] })
  assert.equal(first.open(b!), undefined)
  assert.deepEqual(first.open(a!), { hand: ['a'] })
  assert.equal(second.open(a!), undefined)
  relay.reconnect()
  for (const socket of Socket.all.slice(3)) socket.open()
  await wait()
  const replacement = Socket.all[3]!
  assert.deepEqual(replacement.filters, Socket.all[0]!.filters)
  replacement.receive('EVENT', replacement.requests[0], first.seal({ stamp: 1 }))
  assert.deepEqual(inbox.at(-1), { peer: first.from, data: { stamp: 1 } })
})

test('Ведущий пропускает чужие, повреждённые и слишком большие сообщения', async t => {
  const { relay, wait } = setup(t)
  const key = newKey(), guest = address(newInvite(key))
  const inbox: unknown[] = []
  relay.listen(key, (_, msg) => inbox.push(msg))
  for (const socket of Socket.all) socket.open()
  await wait()
  const socket = Socket.all[0]!
  const valid = guest.seal({ id: 'm1' })
  for (const event of [address(newInvite(newKey())).seal({ id: 'other' }), { ...valid, sig: '' },
    guest.seal({ text: 'a'.repeat(5000) }), guest.seal(['wrong format']), valid]) {
    socket.receive('EVENT', socket.requests[0], event)
  }
  assert.deepEqual(inbox, [{ id: 'm1' }])
})

test('Отказ одного узла не мешает публикации, новый сокет заново подписывает каждое место', async t => {
  const { relay, wait } = setup(t)
  const key = newKey(), token = newInvite(key)
  const inbox: unknown[] = []
  const send = relay.connect(token, key, msg => inbox.push(msg))
  const [a, b, c] = Socket.all
  assert.equal(Socket.all.length, 3)
  const first = send({ version: 1 })
  a!.onerror!()
  b!.open()
  relay.connect(newInvite(key), key, () => assert.fail('Чужое место получило ход'))
  c!.open()
  await first
  assert.equal(b!.requests.length, 2)
  assert.equal(b!.events.length, 1)
  assert.deepEqual(c!.events, b!.events)
  assert.ok(relay.connected)
  await wait(1000)
  const replacement = Socket.all[3]!
  assert.equal(replacement.url, a!.url)
  replacement.open()
  await wait()
  assert.equal(replacement.requests.length, 2)
  const event = address(token).seal({ id: 'm6-0', revision: 0 })
  for (const socket of [replacement, b!, c!]) socket.receive('EVENT', socket.requests[0], event)
  assert.deepEqual(inbox, [{ id: 'm6-0', revision: 0 }])
  await send({ version: 2 })
  assert.deepEqual(replacement.events, b!.events.slice(1))
  assert.deepEqual(c!.events, b!.events)
})

test('После ошибки, обрыва и CLOSED восстанавливаются подписки, после выхода таймеры остановлены', async t => {
  const { relay, wait } = setup(t)
  const key = newKey(), token = newInvite(key)
  const inbox: unknown[] = []
  relay.connect(token, undefined, msg => inbox.push(msg))
  for (const s of Socket.all) s.open()
  await wait()
  const [a, b, c] = Socket.all
  a!.onerror!()
  b!.close()
  c!.receive('CLOSED', c!.requests[0], 'temporary failure')
  assert.ok(!relay.connected)
  await wait(1000)
  assert.equal(Socket.all.length, 6)
  for (const s of Socket.all.slice(3)) s.open()
  await wait()
  const event = address(token, key).seal({ version: 9 })
  for (const s of Socket.all.slice(3)) {
    assert.equal(s.requests.length, 1)
    s.receive('EVENT', s.requests[0], event)
  }
  assert.deepEqual(inbox, [{ version: 9 }])
  Socket.all[3]!.close()
  await relay.close()
  relay.reconnect()
  await wait(90000)
  assert.ok(!relay.connected)
  assert.equal(Socket.all.length, 6)
  assert.ok(Socket.all.every(s => s.readyState === Socket.CLOSED))
})

test('Зависшие подключение и публикация ограничены по времени, принудительное восстановление работает', async t => {
  const { relay, wait } = setup(t)
  const send = relay.connect(newInvite(newKey()), undefined, () => {})
  const first = send({ stamp: 1 })
  await wait(8000)
  await first
  assert.ok(!relay.connected)
  await wait(1000)
  assert.equal(Socket.all.length, 6)
  for (const s of Socket.all.slice(3)) { s.ack = false; s.open() }
  await wait()
  const unanswered = send({ stamp: 2 })
  await wait()
  await wait(5000)
  await unanswered
  relay.reconnect()
  assert.equal(Socket.all.length, 9)
  await wait()
  assert.ok(Socket.all.slice(0, 6).every(s => s.readyState === Socket.CLOSED))
  const retry = send({ stamp: 3 })
  for (const s of Socket.all.slice(6)) s.open()
  await retry
  assert.ok(Socket.all.slice(6).every(s => s.requests.length === 1 && s.events.length === 1))
})

test('Открытый, но не отвечающий сокет заменяется независимо от живых соседей', async t => {
  const { relay, wait } = setup(t)
  relay.connect(newInvite(newKey()), undefined, () => {})
  for (const s of Socket.all) s.open()
  await wait()
  // The browser client probes idle sockets with a temporary subscription.
  await wait(29000)
  for (const s of Socket.all.slice(1)) s.receive('EOSE', s.requests.at(-1))
  await wait()
  await wait(20000)
  await wait(1000)
  assert.equal(Socket.all.length, 4)
  assert.equal(Socket.all[0]!.readyState, Socket.CLOSED)
  assert.ok(relay.connected)
  const replacement = Socket.all[3]!
  assert.equal(replacement.url, Socket.all[0]!.url)
  replacement.open()
  await wait()
  assert.equal(replacement.requests.length, 1)
})
