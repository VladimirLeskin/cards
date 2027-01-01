import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chooseBotMove, restoreGame, startGame, type Card, type GameMatch, type View } from '../src/game.js'
import { games } from '../src/rules.js'

const copy = (game: GameMatch) => JSON.parse(JSON.stringify(game.save()))
const other = (id: string) => id === 'p1' ? 'p2' : 'p1'
const actor = (game: GameMatch) => game.getView(game.getView('p1').actorId!)
const cards = (a: View, b: View) => [...a.hand, ...b.hand, ...a.table, ...(a.bottom ? [a.bottom] : [])]
const face = (c: Card) => c.rank + c.suit

for (const size of [36, 52] as const) {
  test(size + ' карт, шесть на руке, первый заход с младшим козырем и только видимые данные', () => {
    const game = startGame(size, 0)
    const a = game.getView('p1'), b = game.getView('p2')
    const visible = cards(a, b)
    assert.equal(new Set(visible.map(face)).size, 13)
    for (const [view, opponent] of [[a, b], [b, a]] as const) {
      assert.equal(view.size, size)
      assert.equal(view.hand.length, 6)
      assert.equal(view.opponentCount, 6)
      assert.equal(view.deckCount, size - 12)
      assert.equal(view.bottom!.suit, view.trump)
      assert.deepEqual(view.log, [])
      assert.deepEqual(view.table, [])
      for (const c of opponent.hand) assert.ok(!JSON.stringify(view).includes(JSON.stringify(c.id)))
      for (const key of ['seed', 'rng', 'commands', 'queue', 'history']) assert.ok(!(key in view))
    }
    const first = actor(game)
    const lowest = [...a.hand, ...b.hand].filter(c => c.suit === first.trump).sort((x, y) => x.rank - y.rank)[0]!
    assert.ok(first.hand.some(c => c.id === lowest.id))
    assert.equal(first.moves.length, 6)
    assert.ok(first.moves.every(m => m.kind === 'attack'))
    assert.deepEqual(game.getView(other(first.viewerId)).moves, [])
    assert.deepEqual(copy(game), { format: 1, size, seed: 0, commands: [] })
  })

  test(size + ' карт, другая закрытая рука и порядок колоды не меняют данные наблюдателя', () => {
    const game = games[size]
    const match = game.createMatch({ seed: 3, players: [{ name: 'Аня' }, { name: 'Боря' }] })
    const snapshot = match.save(), rival = match.getView('p2')
    const stock = [...snapshot.zones.deck!.cardIds], hand = [...snapshot.zones['hand:p2']!.cardIds]
    const i = hand.findIndex(id => rival.zones.hand.find(c => c.id === id)!.suit !== rival.trump)
    const replacement = stock.findIndex((id, index) =>
      index > 0 && game.cards[snapshot.cards[id]!.definitionId]!.data.suit !== rival.trump)
    const held = hand[i]!
    hand[i] = stock[replacement]!
    stock[replacement] = held
    const changed = game.restoreMatch({ ...snapshot, zones: {
      ...snapshot.zones, deck: { ...snapshot.zones.deck, cardIds: stock },
      'hand:p2': { ...snapshot.zones['hand:p2'], cardIds: hand },
    } })
    assert.notDeepEqual(changed.getView('p2'), rival)
    assert.deepEqual(changed.getView('p1'), match.getView('p1'))
    assert.deepEqual(changed.getAvailableActions('p1'), match.getAvailableActions('p1'))
  })

  test(size + ' карт, защита после восстановления, отказ чужому и повторному ходу, «беру» сразу закрывает стол', () => {
    const game = startGame(size, 4)
    const first = actor(game), lead = first.moves[0]!
    const a = first.viewerId, b = other(a)
    for (const id of [b, 'outsider']) assert.equal(game.submit(id, lead.id), false)
    assert.equal(game.revision, 0)
    assert.ok(game.submit(a, lead.id))
    const after = copy(game)
    assert.equal(game.submit(a, lead.id), false)
    assert.equal(game.submit(b, lead.id), false)
    assert.deepEqual(copy(game), after)
    const replay = restoreGame(after)
    assert.equal(replay.revision, 1)
    assert.equal(replay.getView(a).actorId, b)
    const defend = replay.getView(b)
    assert.equal(defend.phase, 'defend')
    assert.deepEqual(defend, game.getView(b))
    const take = defend.moves.find(m => m.kind === 'take')!
    for (const current of [game, replay]) {
      assert.ok(current.submit(b, take.id))
      const next = current.getView(b)
      assert.equal(next.actorId, a)
      assert.equal(next.phase, 'lead')
      assert.equal(next.turn, 2)
      assert.equal(next.deckCount, size - 13)
      assert.equal(next.hand.length, 7)
      assert.equal(next.opponentCount, 6)
      assert.equal(next.discardCount, 0)
      assert.deepEqual(next.table, [])
      assert.ok(next.hand.some(c => c.id === lead.cardId))
    }
    assert.deepEqual(replay.save(), game.save())
    for (const id of [a, b]) assert.deepEqual(replay.getView(id), game.getView(id))
  })

  test(size + ' карт, прямой submit отвергает подмену места, фазы или карты даже в обход интерфейса', () => {
    const match = games[size].createMatch({ seed: 1, players: [{ name: 'Аня' }, { name: 'Боря' }] })
    const a = match.getView('p1').actorId!, b = other(a)
    const initial = match.save(), first = match.getView(a).zones.hand[0]!
    const hidden = match.getView(b).zones.hand[0]!
    assert.deepEqual(match.submit(a, { kind: 'attack', cardId: hidden.id }), { ok: false, code: 'invalidAction' })
    assert.deepEqual(match.submit(b, { kind: 'attack', cardId: hidden.id }), { ok: false, code: 'invalidAction' })
    assert.deepEqual(match.submit(a, { kind: 'finish' }), { ok: false, code: 'invalidAction' })
    assert.deepEqual(match.save(), initial)
    assert.ok(match.submit(a, { kind: 'attack', cardId: first.id }).ok)
    const waiting = match.save()
    assert.equal(match.submit(b, { kind: 'attack', cardId: hidden.id }).ok, false)
    const bad = match.getView(b).zones.hand.find(c => c.suit !== first.suit && c.suit !== waiting.trump)!
    assert.equal(match.submit(b, { kind: 'defend', cardId: bad.id }).ok, false)
    assert.deepEqual(match.save(), waiting)
  })

  test(size + ' карт, полная партия проверяет каждую защиту, подкидывание, порядок добора и открытый козырь', () => {
    const game = startGame(size, size === 36 ? 19 : 0)
    const initial = game.getView('p1')
    const seen = new Set<string>()
    let six = false, bottomDrawn = false, defendedRank = false
    while (!game.getView('p1').outcome) {
      assert.ok(game.revision < 250)
      const before = actor(game), p = before.viewerId, q = other(p)
      const opponent = game.getView(q)
      assert.equal(before.log.length, game.revision)
      assert.deepEqual(opponent.moves, [])
      assert.deepEqual(opponent.log, before.log)
      assert.equal(before.trump, initial.trump)
      for (const c of cards(before, opponent)) seen.add(face(c))
      assert.equal(before.hand.length + before.opponentCount + before.deckCount +
        before.discardCount + before.table.length, size)
      const n = before.table.length
      if (n === 12) six = true
      const top = before.table.at(-1)!
      for (const c of before.hand) {
        const play = before.moves.find(m => m.cardId === c.id)
        if (before.phase === 'defend') {
          const beats = c.suit === top.suit ? c.rank > top.rank : c.suit === before.trump
          assert.equal(!!play, beats)
        } else if (before.phase === 'throwIn') {
          const valid = n < 12 && before.opponentCount > 0 && before.table.some(t => t.rank === c.rank)
          assert.equal(!!play, valid)
          if (valid && !before.table.some((t, i) => i % 2 === 0 && t.rank === c.rank)) defendedRank = true
        } else assert.equal(play?.kind, 'attack')
      }
      const move = chooseBotMove(before)
      assert.ok(game.submit(p, move.id))
      const next = game.getView(p)
      assert.deepEqual(next.log.slice(0, -1), before.log)
      assert.equal(next.log.length, game.revision)
      if (move.cardId) {
        assert.equal(next.table.length, n + 1)
        assert.equal(next.table.at(-1)!.id, move.cardId)
        assert.equal(next.turn, before.turn)
        assert.equal(next.actorId, q)
        assert.equal(next.deckCount, before.deckCount)
      } else {
        const take = move.kind === 'take'
        const attackSize = take ? before.opponentCount : before.hand.length
        const defendSize = take ? before.hand.length + n : before.opponentCount
        const attackDraws = Math.min(before.deckCount, Math.max(0, 6 - attackSize))
        const defendDraws = Math.min(before.deckCount - attackDraws, Math.max(0, 6 - defendSize))
        const a = game.getView(before.attackerId), b = game.getView(other(before.attackerId))
        assert.equal(a.hand.length, attackSize + attackDraws)
        assert.equal(b.hand.length, defendSize + defendDraws)
        assert.equal(next.discardCount, before.discardCount + (take ? 0 : n))
        assert.equal(next.deckCount, before.deckCount - attackDraws - defendDraws)
        if (before.deckCount && !next.deckCount) {
          const recipient = defendDraws > 0 ? b : a
          assert.ok(recipient.hand.some(c => c.id === initial.bottom!.id))
          assert.equal(next.bottom, null)
          bottomDrawn = true
        }
        if (!next.outcome) {
          assert.equal(next.actorId, q)
          assert.equal(next.turn, before.turn + 1)
        }
      }
    }
    assert.equal(seen.size, size)
    assert.ok(bottomDrawn && defendedRank)
    if (size === 36) assert.ok(six)
    const final = restoreGame(copy(game))
    for (const id of ['p1', 'p2']) {
      const v = final.getView(id)
      assert.deepEqual(v, game.getView(id))
      assert.equal(v.actorId, null)
      assert.equal(v.outcome?.kind, 'victory')
      assert.deepEqual(v.moves, [])
      assert.equal(final.submit(id, initial.moves[0]?.id ?? ''), false)
    }
    assert.deepEqual(final.save(), game.save())
  })

  test(size + ' карт, одновременный выход обоих игроков даёт ничью', () => {
    const game = startGame(size, size === 36 ? 2 : 3)
    while (!game.getView('p1').outcome && game.revision < 250) {
      const v = actor(game)
      assert.ok(game.submit(v.viewerId, chooseBotMove(v).id))
    }
    assert.deepEqual(game.getView('p1').outcome, { kind: 'draw', reason: 'bothOut' })
    assert.equal(game.getView('p2').hand.length, 0)
    assert.equal(game.getView('p1').opponentCount, 0)
  })
}

test('Восстановление отклоняет неправильный размер, неполные данные, поддельную и устаревшую команды', () => {
  const match = startGame(36, 67)
  const v = actor(match)
  for (const p of ['p1', 'p2']) assert.ok(!match.getView(p).hand.some(c => c.suit === v.trump))
  assert.equal(restoreGame(copy(match)).getView('p1').actorId, v.viewerId)
  assert.ok(match.submit(v.viewerId, v.moves[0]!.id))
  const saved = match.save()
  const lead = saved.commands[0]!
  for (const patch of [
    { format: 2 }, { size: 54 }, { seed: -1 }, { seed: 2 ** 32 }, { commands: null }, { commands: [null] },
    { commands: [{ ...lead, playerId: other(lead.playerId) }] }, { commands: [lead, lead] },
    { commands: [{ ...lead, moveId: 'made-up' }] }, { queue: [] },
  ]) assert.throws(() => restoreGame({ ...saved, ...patch }), { code: 'invalidSnapshot' })
  lead.moveId = 'changed'
  assert.notDeepEqual(match.save(), saved)
})
