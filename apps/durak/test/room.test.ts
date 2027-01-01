import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chooseBotMove, startGame, type DeckSize } from '../src/game.js'
import { isFrame, Room, roomNetwork } from '../src/online.js'

function open(size: DeckSize) {
  const room = new Room(startGame(size, 17))
  assert.equal(room.start(), false)
  room.setPresent('second', true)
  const lobby = room.frame('second')
  assert.ok(isFrame(lobby))
  assert.equal(lobby.status.size, size)
  assert.equal(lobby.view, undefined)
  assert.ok(room.start())
  return room
}

test('Сетевой стол рассчитан на двух участников и колоду из 36 или 52 карт', () => {
  const { createHost } = roomNetwork(token => token)
  const params = { team: ['first', 'second'], host: 'first', seed: 1, settings: { size: 36 as const } }
  assert.doesNotThrow(() => createHost(params))
  for (const team of [['first'], ['first', 'other'], ['first', 'first'], ['first', 'second', 'third']])
    assert.throws(() => createHost({ ...params, team }))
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

for (const size of [36, 52] as const) {
  test('Полная сетевая партия, ' + size + ' карт, приватность обеих рук и общий итог', () => {
    const room = open(size)
    for (let revision = 0; revision < 500; revision++) {
      const host = room.frame('first').view!
      const raw: unknown = JSON.parse(JSON.stringify(room.frame('second', true)))
      assert.ok(isFrame(raw), 'Неверный кадр ' + revision)
      const guest = raw.view!
      assert.equal(raw.revision, revision)
      assert.equal(host.hand.length, guest.opponentCount)
      assert.equal(guest.hand.length, host.opponentCount)
      assert.ok(host.hand.every(c => !guest.hand.some(other => c.id === other.id)))
      assert.deepEqual(host.table, guest.table)
      assert.deepEqual(host.bottom, guest.bottom)
      assert.deepEqual(host.log, guest.log)
      assert.deepEqual(host.outcome, guest.outcome)
      if (host.outcome) {
        assert.deepEqual(host.moves, [])
        assert.deepEqual(guest.moves, [])
        return
      }
      const [active, waiting] = host.actorId === 'p1' ? [host, guest] : [guest, host]
      assert.deepEqual(waiting.moves, [])
      assert.ok(room.play(active.viewerId === 'p1' ? 'first' : 'second', revision, chooseBotMove(active).id))
    }
    assert.fail('Партия не завершилась')
  })
}
