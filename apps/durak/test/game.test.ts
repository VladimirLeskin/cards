import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chooseBotMove, maxPlayers, restoreGame, startGame, type Card, type GameMatch, type View } from '../src/game.js'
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
    assert.deepEqual(copy(game), { format: 1, size, seed: 0, playerCount: 2, commands: [] })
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

test('Старое сохранение на двоих без размера стола воспроизводит исходную раздачу и ходы', () => {
  for (const [size, first, second] of [[36, 'm0-attack-c11', 'm1-defend-c16'], [52, 'm0-attack-c29', 'm1-defend-c34']] as const) {
    const p = size === 36 ? 'p1' : 'p2'
    const commands = [{ playerId: p, moveId: first }, { playerId: other(p), moveId: second }]
    const game = restoreGame({ format: 1, size, seed: 0, commands })
    assert.equal(game.save().playerCount, 2)
    assert.equal(actor(game).actorId, p)
    assert.equal(actor(game).canFinish, true)
  }
})

test('Число мест ограничено колодой, у каждого ровно шесть карт и только своя рука', () => {
  for (const [size, limit] of [[36, 6], [52, 8]] as const) {
    assert.equal(maxPlayers(size), limit)
    for (const n of [0, 1, 2.5, limit + 1, Infinity]) {
      assert.throws(() => startGame(size, 0, n), { code: 'invalidOptions' })
      assert.throws(() => restoreGame({ ...startGame(size, 0).save(), playerCount: n }), { code: 'invalidSnapshot' })
    }
    for (let n = 2; n <= limit; n++) {
      const game = startGame(size, 0, n)
      const first = actor(game)
      assert.equal(first.deckCount, size - 6 * n)
      assert.equal(first.players.length, n)
      assert.equal(first.bottom === null, size === n * 6)
      const all = first.players.map(p => game.getView(p.id))
      assert.equal(new Set(all.flatMap(v => v.hand.map(face))).size, n * 6)
      for (const v of all) {
        assert.deepEqual(v.players, first.players)
        assert.equal(v.hand.length, 6)
        assert.equal(v.opponentCount, (n - 1) * 6)
        assert.equal(v.moves.length, v.viewerId === first.viewerId ? 6 : 0)
        const encoded = JSON.stringify(v)
        for (const rival of all) if (rival !== v)
          for (const c of rival.hand) assert.ok(!encoded.includes(JSON.stringify(c.id)))
      }
    }
  }
})

test('Шесть мест и 36 карт, масть определяет последняя карта шестого игрока', () => {
  const players = Array.from({ length: 6 }, (_, i) => ({ name: 'Игрок ' + (i + 1) }))
  const game = games[36]
  const match = game.createMatch({ seed: 2, players })
  const s = match.save(), last = s.zones['hand:p6']!.cardIds.at(-1)!
  assert.equal(s.trump, game.cards[s.cards[last]!.definitionId]!.data.suit)
  assert.deepEqual(s.zones.deck!.cardIds, [])
  assert.ok(match.getView(s.turn.playerIds[0]!).zones.hand.some(c => c.rank === 6 && c.suit === s.trump))
  assert.throws(() => game.restoreMatch({ ...s, counters: { passes: 1 } }), { code: 'invalidSnapshot' })
  assert.throws(() => game.restoreMatch({ ...s, turn: { ...s.turn, playerIds: [...s.turn.playerIds].reverse() } }),
    { code: 'invalidSnapshot' })
})

function play(game: GameMatch, id: string, action: string) {
  const v = game.getView(id)
  const move = v.moves.find(m => m.cardId ? v.hand.some(c => c.id === m.cardId && face(c) === action) : m.kind === action)
  assert.ok(move && game.submit(id, move.id), id + ' ' + action)
}

test('Подкидывание по кругу, пас и повтор из сохранения между пасом и «Бито»', () => {
  const game = startGame(36, 0, 4)
  play(game, 'p4', '7spades')
  play(game, 'p1', '12spades')
  const before = actor(game)
  assert.equal(before.canFinish, false)
  play(game, 'p4', 'finish')
  const after = actor(game)
  assert.equal(after.actorId, 'p2')
  assert.equal(after.log.at(-1), 'Игрок 4 пасует')
  assert.deepEqual(after.table, before.table)
  assert.deepEqual(after.players, before.players)
  const saved = copy(game)
  assert.equal(game.submit('p4', after.moves[0]!.id), false)
  assert.deepEqual(copy(game), saved)
  const replay = restoreGame(saved)
  assert.deepEqual(actor(replay), after)
  for (const current of [game, replay]) {
    play(current, 'p2', '12diamonds')
    play(current, 'p1', '11hearts')
    play(current, 'p2', '11clubs')
    play(current, 'p1', '14clubs')
    assert.equal(actor(current).canFinish, false)
    play(current, 'p2', 'finish')
    assert.equal(actor(current).canFinish, true)
    play(current, 'p3', 'finish')
    const next = actor(current)
    assert.equal(next.actorId, 'p1')
    assert.equal(next.defenderId, 'p2')
    assert.equal(next.discardCount, 6)
    assert.equal(next.log.at(-1), 'Игрок 3 объявляет «Бито»')
    assert.deepEqual(next.players.map(p => p.count), [6, 6, 6, 6])
  }
  assert.deepEqual(actor(replay), actor(game))
})

test('Четыре карты добора на восьмерых, сначала нападавшие и последним защитник', () => {
  const game = startGame(52, 0, 8)
  const bottom = actor(game).bottom!
  play(game, 'p7', '2hearts')
  play(game, 'p8', '3hearts')
  play(game, 'p7', '2clubs')
  play(game, 'p8', '9clubs')
  play(game, 'p7', 'finish')
  play(game, 'p1', 'finish')
  play(game, 'p2', '3diamonds')
  const take = restoreGame(copy(game))
  play(take, 'p8', 'take')
  assert.equal(actor(take).actorId, 'p1')
  assert.equal(actor(take).deckCount, 1)
  assert.equal(actor(take).table.length, 0)
  assert.equal(take.getView('p8').hand.length, 9)

  play(game, 'p8', '8diamonds')
  for (const id of ['p2', 'p3', 'p4', 'p5', 'p6']) play(game, id, 'finish')
  const next = actor(game)
  assert.equal(next.actorId, 'p8')
  assert.equal(next.deckCount, 0)
  assert.equal(next.bottom, null)
  assert.ok(next.hand.some(c => c.id === bottom.id))
  assert.deepEqual(next.players.map(p => p.count), [6, 6, 6, 6, 6, 6, 6, 4])
})

for (const [size, n, drawSeed] of [[36, 6, 6], [52, 8, 1]] as const) {
  test(n + ' игроков, выход после добора, пропуск вышедших и оба исхода', () => {
    for (const seed of [0, drawSeed]) {
      const game = startGame(size, seed, n)
      let step = game.getView('p1'), skipped = false
      while (!step.outcome) {
        assert.ok(game.revision < 400)
        const v = game.getView(step.actorId!)
        const defender = v.players.find(p => p.id === v.defenderId)!
        assert.ok(!defender.out && !v.players.find(p => p.id === v.actorId)!.out)
        assert.equal(v.hand.length + v.opponentCount + v.table.length + v.deckCount + v.discardCount, size)
        if (v.phase === 'throwIn' && (!defender.count || v.table.length === 12)) {
          assert.ok(v.canFinish)
          assert.deepEqual(v.moves.map(m => m.kind), ['finish'])
        }
        const move = chooseBotMove(v)
        assert.ok(game.submit(v.viewerId, move.id))
        step = game.getView('p1')
        assert.equal(step.log.length, game.revision)
        assert.deepEqual(step.log.slice(0, -1), v.log)
        if (move.cardId || (move.kind === 'finish' && !v.canFinish)) {
          assert.deepEqual(step.players.map(p => p.out), v.players.map(p => p.out))
          continue
        }
        for (const p of step.players) assert.equal(p.out, !p.count)
        if (step.outcome) break
        const start = step.players.findIndex(p => p.id === v.defenderId) + (move.kind === 'take' ? 1 : 0)
        const circle = [...step.players.slice(start), ...step.players.slice(0, start)]
        const active = circle.filter(p => !p.out)
        if (active.length < n) skipped = true
        assert.equal(step.actorId, active[0]!.id)
        assert.equal(step.defenderId, active[1]!.id)
      }
      assert.ok(skipped)
      const winners = step.players.filter(p => p.out).map(p => p.id)
      if (seed === drawSeed) {
        assert.equal(winners.length, n)
        assert.deepEqual(step.outcome, { kind: 'draw', reason: 'allOut' })
      } else {
        assert.equal(winners.length, n - 1)
        assert.deepEqual(step.outcome, { kind: 'victory', reason: 'outOfCards', winnerIds: winners })
      }
      const replay = restoreGame(copy(game))
      for (const { id } of step.players) {
        const final = game.getView(id)
        assert.deepEqual(final, replay.getView(id))
        assert.deepEqual(final.moves, [])
        assert.equal(final.actorId, null)
      }
    }
  })
}
