import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chooseBotMove, startGame } from '../src/game.js'
import { tokens, type Token } from '../src/model.js'
import { isFrame, reconcileBid, Room, roomNetwork } from '../src/online.js'

const { createHost } = roomNetwork(token => token)
const copy = (room: Room) => JSON.parse(JSON.stringify(room.save()))

function received(room: Room, guest: Token) {
  const frame: unknown = JSON.parse(JSON.stringify(room.frame(guest, true)))
  assert.ok(isFrame(frame), 'Некорректный кадр для ' + guest)
  return frame
}

function open(n: number) {
  const team = tokens.slice(0, n)
  const host = team[n - 1]!
  const room = new Room(startGame(team, 17), host)
  assert.ok(!room.start())
  for (const id of room.guests) room.setPresent(id, true)
  assert.equal(received(room, 'coral').view, undefined)
  assert.ok(room.start())
  return room
}

test('Ведущий выбирает любую из шести фишек. В сетевой комнате от двух до шести человек', () => {
  const setup = { team: ['azure','jade'], host: 'jade', settings: {}, seed: 1 }
  assert.deepEqual(createHost(setup).draft.seats, [null, { peer: 'host', hero: 'jade' }])
  for (const team of [['jade'], ['x','jade'], ['jade','jade'], ['coral','azure'], [...tokens,'extra']])
    assert.throws(() => createHost({ ...setup, team }))
  assert.throws(() => createHost({ ...setup, settings: { seed: 0 } }))
  assert.throws(() => createHost({ ...setup, team: tokens, bots: new Set(['amber']) }))
  for (let n = 2; n <= 6; n++) {
    const room = open(n)
    const frame = received(room, 'coral')
    assert.equal(frame.status.host, tokens[n - 1])
    assert.equal(frame.view!.viewerId, 'p1')
    assert.deepEqual(frame.view!.players.map(p => p.token), tokens.slice(0, n))
    assert.ok(!isFrame(room.frame(room.host)))
  }
})

test('Гость отвергает чужие действия, неверные причалы и вложенные секреты', () => {
  const room = open(3)
  const frame = received(room, 'coral'), v = frame.view!
  assert.ok(!isFrame({ ...frame, seed: 2 }))
  assert.ok(!isFrame({ ...frame, status: { ...frame.status, me: 'jade' } }))
  assert.ok(!isFrame({ ...frame, status: { ...frame.status, team: ['coral','indigo','jade'] } }))
  for (const patch of [
    { viewerId: 'p2' }, { activeId: 'p3' }, { phase: 'unknown' }, { round: 0 }, { log: ['<html>'] },
    { commands: [] }, { pending: {} }, { dice: [0,7] }, { properties: [] }, { players: v.players.slice(1) },
    { players: v.players.map(p => ({ ...p, bid: 3 })) }, { players: v.players.map(p => ({ ...p, cash: -1 })) },
    { properties: v.properties.map(p => ({ ...p, ownerId: 'unknown' })) },
    { moves: [null] }, { moves: [{ ...v.moves[0], bid: 0 }] }, { moves: [{ ...v.moves[0], kind: 'auction' }] },
  ]) assert.ok(!isFrame({ ...frame, view: { ...v, ...patch } }))
})

test('Закрытые ставки не видны соседям. Переотправка и восстановление не дублируют ответ', () => {
  const room = open(3)
  for (const kind of ['roll', 'sail', 'auction']) {
    const { view, revision } = received(room, 'coral')
    const action = view!.moves.find(m => m.kind === kind)!
    const before = copy(room)
    assert.ok(!room.play('jade', revision, action.id))
    assert.deepEqual(room.save(), before)
    assert.ok(room.play('coral', revision, action.id))
    assert.ok(!room.play('coral', revision, action.id))
  }
  const guest = received(room, 'jade')
  assert.notEqual(guest.view!.viewerId, guest.view!.activeId)
  const staleBid = guest.view!.moves.find(m => m.bid === 3)!
  const answer = (amount: number) => {
    const branch = Room.restore(copy(room))
    for (const player of branch.guests) branch.setPresent(player, true)
    const frame = received(branch, 'coral')
    const bid = frame.view!.moves.find(m => m.bid === amount)!
    assert.ok(branch.play('coral', frame.revision, bid.id))
    assert.deepEqual(received(branch, 'coral').view!.moves, [])
    return branch
  }
  const low = answer(0), high = answer(6)
  assert.deepEqual(received(low, 'jade'), received(high, 'jade'))
  assert.deepEqual(low.frame('indigo', true), high.frame('indigo', true))
  const saved = copy(high)
  assert.throws(() => Room.restore({ ...saved, started: false }))
  assert.throws(() => Room.restore({ ...saved, host: 'amber' }))
  const loaded = Room.restore(saved)
  assert.ok(!loaded.ready)
  loaded.setPresent('jade', true)
  assert.ok(!loaded.play('jade', guest.revision + 1, staleBid.id))
  loaded.setPresent('coral', true)
  for (const branch of [high, loaded]) {
    const fresh = received(branch, 'jade')
    assert.equal(fresh.revision, guest.revision + 1)
    assert.ok(!branch.play('jade', guest.revision, staleBid.id))
    assert.deepEqual(branch.save(), saved)
    const bid = fresh.view!.moves.find(m => m.bid === 3)!
    assert.ok(branch.play('jade', fresh.revision, bid.id))
    const last = branch.frame('indigo')
    assert.ok(branch.play('indigo', last.revision, last.view!.moves.find(m => m.bid === 0)!.id))
    const resolved = received(branch, 'jade')
    assert.notEqual(resolved.view!.phase, 'auction')
    assert.equal(resolved.revision, guest.revision + 3)
    assert.ok(resolved.view!.properties.some(p => p.ownerId === 'p1'))
  }
  // Reconnecting in another order changes presence order, never the seat or position.
  assert.deepEqual(received(loaded, 'jade').view, received(high, 'jade').view)
  assert.deepEqual(loaded.save(), high.save())
})

test('Партия на шестерых даёт персональные кадры и общий финал', () => {
  const room = open(6)
  for (let revision = 0; revision < 700; revision++) {
    const frames = tokens.map(t => t === room.host ? room.frame(t) : received(room, t))
    const view = frames[0]!.view!
    for (const frame of frames) {
      assert.equal(frame.revision, revision)
      assert.deepEqual(frame.view!.outcome, view.outcome)
      assert.deepEqual(frame.view!.properties, view.properties)
      assert.deepEqual(frame.view!.players, view.players)
    }
    const actor = frames.find(f => f.view!.moves.length)
    if (view.outcome) {
      assert.equal(actor, undefined)
      assert.ok(!room.play('coral', revision, 'roll'))
      return
    }
    assert.ok(actor)
    assert.ok(room.play(actor.status.me, revision, chooseBotMove(actor.view!).id))
  }
  assert.fail('Партия не завершилась')
})

test('Гость выбирает фишку по общей ссылке и повторяет бросок после потери подтверждения', t => {
  // Queue delivery to exercise the shared transport protocol without a public relay.
  type Message = Record<string, unknown>
  class Wire {
    connected = true
    inbox: Message[] = []
    receive!: (m: Message) => void
    listen(_key: string, fn: (peer: string, m: Message) => void) {
      this.receive = m => fn('a'.repeat(64), m)
      return async (_peer: string, m: unknown) => { this.inbox.push(structuredClone(m) as Message) }
    }
    connect(_token: string, _key: string | undefined, fn: (m: Message) => void) {
      this.receive = fn
      return async (m: unknown) => { this.inbox.push(structuredClone(m) as Message) }
    }
    deliver(to: Wire) {
      const m = this.inbox.shift()
      assert.ok(m)
      to.receive(m)
    }
    reconnect() {}
    async close() {}
  }
  const storage = new Map<string, string>()
  const globals = {
    window: Object.assign(new EventTarget(), { setInterval, clearInterval, setTimeout, clearTimeout }),
    document: new EventTarget(),
    sessionStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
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
  const network = roomNetwork(token => 'https://example.org/harbor/#join=' + token)
  const source = network.createHost({ team: ['coral','amber'], host: 'amber', settings: {}, seed: 2 })
  const server = new Wire(), phone = new Wire(), accepted: string[] = []
  const host = new network.Online(source, () => {}, assert.fail, server)
  const guest = new network.Online(source.token, (_, ack) => { if (ack) accepted.push(ack.id) }, assert.fail, phone)
  try {
    host.connect()
    guest.connect()
    phone.deliver(server)
    server.deliver(phone)
    assert.ok(host.invite.endsWith('#join=' + source.token))
    assert.equal(guest.lobby!.me, null)
    guest.pick('violet')
    phone.deliver(server)
    server.deliver(phone)
    assert.deepEqual(host.lobby!.slots, ['violet', 'amber'])
    host.start()
    server.deliver(phone)
    const roll = guest.frame!.view!.moves[0]!.id
    guest.play(roll)
    phone.deliver(server)
    server.inbox.shift() // Lost acknowledgement.
    assert.equal(host.frame!.revision, 1)
    assert.equal(guest.pendingMove!.id, roll)
    guest.resume()
    phone.deliver(server)
    server.deliver(phone)
    assert.equal(guest.frame!.revision, 1)
    assert.equal(guest.pendingMove, undefined)
    assert.deepEqual(accepted, [roll])
    assert.deepEqual(guest.frame!.view!.dice, host.frame!.view!.dice)
    const restored = network.restoreHost()
    assert.equal(restored.token, source.token)
    assert.equal(restored.room!.frame('amber').revision, 1)
  } finally { guest.dispose(); host.dispose() }
})

test('При одновременных ставках гость повторяет сумму только в тех же торгах и только до принятия', () => {
  const room = open(3)
  for (const kind of ['roll', 'sail', 'auction']) {
    const frame = received(room, 'coral')
    assert.ok(room.play('coral', frame.revision, frame.view!.moves.find(m => m.kind === kind)!.id))
  }
  const original = received(room, 'jade')
  const actor = original.view!.players.find(p => p.id === original.view!.activeId)!
  const bid = {
    player: actor.id, round: original.view!.round, dock: actor.position, amount: 6, revision: original.revision,
  }
  const stale = original.view!.moves.find(m => m.bid === bid.amount)!
  const rival = received(room, 'coral')
  assert.ok(room.play('coral', rival.revision, rival.view!.moves.find(m => m.bid === 9)!.id))
  assert.ok(!room.play('jade', original.revision, stale.id))
  const fresh = received(room, 'jade')
  const sent: string[] = []
  const session = {
    display: { connected: true, host: false, sending: false }, closed: false, pendingMove: undefined,
    play: (id: string) => sent.push(id),
  }
  const pendingMove = { id: stale.id, revision: original.revision }
  assert.equal(reconcileBid(bid, { ...session, pendingMove }, fresh), bid)
  assert.equal(reconcileBid(bid, { ...session, closed: true }, fresh), undefined)
  assert.equal(reconcileBid(bid, session, original), undefined)
  for (const changed of [{ player: 'p3' }, { dock: (actor.position + 1) % 12 }, { round: bid.round + 1 }])
    assert.equal(reconcileBid({ ...bid, ...changed }, session, fresh), undefined)
  session.display.connected = false
  assert.equal(reconcileBid(bid, session, fresh), bid)
  assert.deepEqual(sent, [])

  session.display.connected = true
  const updated = reconcileBid(bid, session, fresh)
  assert.deepEqual(updated, { ...bid, revision: fresh.revision })
  assert.deepEqual(sent, [fresh.view!.moves.find(m => m.bid === bid.amount)!.id])
  assert.notEqual(sent[0], stale.id)
  assert.equal(reconcileBid(updated, session, original), updated)
  assert.ok(room.play('jade', fresh.revision, sent[0]!))
  const accepted = received(room, 'jade')
  assert.equal(accepted.view!.phase, 'auction')
  assert.deepEqual(accepted.view!.moves, [])
  assert.equal(reconcileBid(updated, session, accepted), undefined)
  assert.equal(sent.length, 1)
})
