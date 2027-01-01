import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isRoomFrame } from '@deckforge/multiplayer'
import { chooseBotMove, startGame, type DeckSize } from '../src/game.js'
import { isFrame, Room, roomNetwork, seats } from '../src/online.js'

function open(size: DeckSize, playerCount = 2) {
  const room = new Room(startGame(size, 17, playerCount))
  assert.deepEqual(room.guests, seats.slice(1, playerCount))
  for (const id of room.guests) {
    assert.equal(room.start(), false)
    room.setPresent(id, true)
  }
  const lobby = room.frame('second')
  assert.ok(isFrame(lobby))
  assert.equal(lobby.status.size, size)
  assert.equal(lobby.view, undefined)
  assert.ok(room.start())
  return room
}

test('Сетевой стол вмещает от двух до шести участников с 36 картами и до восьми с 52', () => {
  const { createHost } = roomNetwork(token => token)
  const params = { team: seats.slice(0, 3), host: 'first', seed: 1, settings: { size: 36 as const } }
  for (const [size, max] of [[36, 6], [52, 8]] as const) {
    for (let n = 2; n <= max; n++) {
      const { draft } = createHost({ ...params, team: seats.slice(0, n), settings: { size } })
      assert.equal(draft.seats.length, n)
    }
    const oversized = [...seats, 'ninth'].slice(0, max + 1)
    assert.throws(() => createHost({ ...params, team: oversized, settings: { size } }))
  }
  for (const team of [['first'], ['first', 'other'], ['first', 'first'], ['first', 'third', 'second']])
    assert.throws(() => createHost({ ...params, team }))
  assert.throws(() => createHost({ ...params, host: 'second' }))
  assert.throws(() => createHost({ ...params, settings: { size: 40 as DeckSize } }))
  assert.throws(() => createHost({ ...params, bots: new Set(['second']) }))
})

test('Кадр гостя содержит его руку, публичные карты и число карт ведущего', () => {
  const room = open(36)
  const guest = room.frame('second')
  const host = room.frame('first')
  const view = guest.view!
  assert.equal(view.viewerId, 'p2')
  assert.equal(view.hand.length, view.opponentCount)
  assert.equal(view.deckCount, 24)
  assert.equal(view.bottom!.suit, view.trump)
  assert.equal(isFrame(host), false)
  assert.ok(!host.view!.hand.some(c => view.hand.some(other => other.id === c.id)))
  assert.equal(isFrame({ ...guest, seed: 0 }), false)
  for (const patch of [
    { viewerId: 'p1' }, { size: 52 }, { opponentHand: host.view!.hand }, { commands: [] },
    { deckCount: 0 }, { hand: [...view.hand.slice(1), view.bottom] }, { table: [null] },
    { bottom: { ...view.bottom, rank: 2 } }, { log: ['<img>'] }, { moves: [null] },
    { moves: [{ kind: 'attack', id: 'm', cardId: host.view!.hand[0]!.id }] },
  ]) assert.equal(isFrame({ ...guest, view: { ...view, ...patch } }), false)
  assert.ok(isFrame({ ...guest, view: { ...view, log: [] } }), 'В ответе может быть только дополнение к журналу')
})

test('Каждое место получает свою руку и только общедоступные сведения о других игроках', () => {
  const room = open(52, 8)
  const frame = room.frame('eighth'), view = frame.view!
  assert.equal(view.viewerId, 'p8')
  assert.equal(view.opponentCount, 42)
  assert.equal(view.deckCount, 4)
  assert.ok(isFrame(frame))
  const [first, ...others] = view.players
  for (const changes of [
    { count: 5 }, { id: 'p2' }, { out: true }, { hand: room.frame('first').view!.hand },
  ]) {
    const players = [{ ...first, ...changes }, ...others]
    assert.equal(isFrame({ ...frame, view: { ...view, players } }), false)
  }
  for (const changes of [
    { me: 'seventh' }, { size: 36 }, { team: [...seats].reverse() },
    { bots: ['second'], present: seats.filter(s => s !== 'second') },
  ]) assert.equal(isFrame({ ...frame, status: { ...frame.status, ...changes } }), false)
  for (const changes of [
    { attackerId: 'p9' }, { defenderId: view.attackerId }, { actorId: view.defenderId },
    { canFinish: true }, { players: others }, { opponentCount: 6 },
  ]) assert.equal(isFrame({ ...frame, view: { ...view, ...changes } }), false)
  const restored = Room.restore(JSON.parse(JSON.stringify(room.save())))
  assert.equal(restored.ready, false)
  for (const id of room.guests) restored.setPresent(id, true)
  assert.deepEqual(restored.frame('eighth'), frame)
})

test('Отсутствовать может только выбывший гость, потеря действующего игрока останавливает стол', () => {
  const room = open(36, 6)
  let view = room.frame('first').view!
  for (let i = 0; i < 150 && !view.players.some(p => p.out); i++) {
    const actor = seats[view.players.findIndex(p => p.id === view.actorId)]!
    assert.ok(room.play(actor, i, chooseBotMove(room.frame(actor).view!).id))
    view = room.frame('first').view!
  }
  const out = seats[view.players.findIndex(p => p.out)]!
  const actor = seats[view.players.findIndex(p => p.id === view.actorId)]!
  const active = seats[view.players.findIndex((p, i) => i > 0 && !p.out && p.id !== view.actorId)]!
  assert.ok(room.guests.includes(out) && room.guests.includes(actor) && room.guests.includes(active))
  room.setPresent(out, false)
  assert.equal(room.ready, true)
  const frame = room.frame(actor)
  assert.equal(frame.status.canContinue, true)
  assert.ok(isFrame(frame))
  assert.equal(isRoomFrame(frame, { min: 2, max: 8 }, () => true), false, 'Другие игры должны разрешить это явно')
  const withoutHost = frame.status.present.filter(id => id !== room.host)
  assert.equal(isFrame({ ...frame, status: { ...frame.status, present: withoutHost } }), false)
  const move = chooseBotMove(frame.view!).id
  assert.equal(room.play(out, frame.revision, move), false)
  room.setPresent(active, false)
  const paused = room.frame(actor)
  assert.equal(room.ready, false)
  assert.ok(isFrame(paused))
  assert.equal(paused.status.canContinue, undefined)
  assert.equal(isFrame({ ...paused, status: { ...paused.status, canContinue: true } }), false)
  assert.equal(room.play(actor, frame.revision, move), false)
  room.setPresent(active, true)
  assert.ok(room.play(actor, frame.revision, move))
  room.setPresent(out, true)
  assert.equal(room.frame(out).revision, frame.revision + 1)
  assert.equal(room.frame(out).status.canContinue, undefined)
})

test('Загрузка посреди защиты сохраняет стол и ревизию, ход без гостя и устаревшие команды отклоняются', () => {
  const room = open(52)
  const actor = room.frame('first').view!.actorId === 'p1' ? 'first' : 'second'
  const other = actor === 'first' ? 'second' : 'first'
  const attack = room.frame(actor).view!.moves[0]!.id
  assert.equal(room.play(other, 0, attack), false)
  assert.ok(room.play(actor, 0, attack))
  const before = room.frame('second')
  assert.equal(before.view!.phase, 'defend')
  assert.equal(before.revision, 1)
  const raw = JSON.parse(JSON.stringify(room.save()))
  assert.throws(() => Room.restore({ ...raw, started: false }))
  assert.throws(() => Room.restore({ ...raw, host: 'second' }))
  const loaded = Room.restore(raw)
  const take = room.frame(other).view!.moves.find(m => m.kind === 'take')!.id
  assert.equal(loaded.play(other, 1, take), false)
  loaded.setPresent('second', true)
  assert.deepEqual(loaded.frame('second'), before)
  assert.equal(loaded.play(other, 0, take), false)
  assert.equal(loaded.play(other, 1, attack), false)
  assert.deepEqual(loaded.save(), raw)
  assert.ok(loaded.play(other, 1, take))
  assert.equal(loaded.frame('first').revision, 2)
})

for (const [size, playerCount] of [[36, 2], [52, 2], [36, 3], [36, 6], [52, 8]] as const) {
  test('Полная сетевая партия, ' + size + ' карт, игроков ' + playerCount + ', приватность рук и общий итог', () => {
    const room = open(size, playerCount)
    for (let revision = 0; revision < 500; revision++) {
      const host = room.frame('first').view!
      const views = [host, ...room.guests.map(id => {
        const raw: unknown = JSON.parse(JSON.stringify(room.frame(id, true)))
        assert.ok(isFrame(raw), 'Неверный кадр ' + revision + ' места ' + id)
        assert.equal(raw.revision, revision)
        const guest = raw.view!
        assert.deepEqual(guest.players, host.players)
        assert.deepEqual(guest.table, host.table)
        assert.deepEqual(guest.bottom, host.bottom)
        assert.deepEqual(guest.log, host.log)
        assert.deepEqual(guest.outcome, host.outcome)
        return guest
      })]
      const cards = views.flatMap(v => v.hand.map(c => c.id))
      assert.equal(new Set(cards).size, cards.length)
      for (const v of views) {
        assert.equal(v.opponentCount, cards.length - v.hand.length)
        if (v.viewerId !== host.actorId) assert.deepEqual(v.moves, [])
      }
      if (host.outcome) {
        assert.equal(host.actorId, null)
        if (host.outcome.kind === 'victory') assert.equal(host.outcome.winnerIds.length, playerCount - 1)
        return
      }
      const index = views.findIndex(v => v.viewerId === host.actorId)
      const move = chooseBotMove(views[index]!).id
      assert.equal(room.play(seats[(index + 1) % playerCount]!, revision, move), false)
      assert.ok(room.play(seats[index]!, revision, move))
    }
    assert.fail('Партия не завершилась')
  })
}
