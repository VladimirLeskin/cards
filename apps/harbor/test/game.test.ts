import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chooseBotMove, restoreGame, startGame, type GameMatch } from '../src/game.js'
import { bids, docks, rounds, sectors, tokens, type Move, type View } from '../src/model.js'
import { harbor } from '../src/rules.js'

const team = tokens.slice(0, 3)
function copy<T>(data: T): T { return JSON.parse(JSON.stringify(data)) }
function act(game: GameMatch, p: string, kind: Move['kind'], target?: number) {
  const move = game.getView(p).moves.find(m => m.kind === kind && (m.dock ?? m.bid) === target)
  assert.ok(move, p + ' ' + kind)
  assert.ok(game.submit(p, move.id))
}
function firstAuction() {
  const game = startGame(team, 0)
  act(game, 'p1', 'roll')
  act(game, 'p1', 'sail', 2)
  act(game, 'p1', 'auction')
  return game
}

test('Первая перевозка, отказ чужим и устаревшим командам, покупка и аренда', () => {
  const game = startGame(team, 2)
  const v = game.getView('p1')
  assert.deepEqual(v.dice, [])
  assert.deepEqual(v.players.map(p => [p.position, p.cash, p.capital]), team.map(() => [0, 24, 24]))
  assert.deepEqual(game.getView('p2').moves, [])
  const roll = v.moves[0]!.id
  const initial = game.save()
  assert.equal(game.submit('unknown', roll), false)
  assert.equal(game.submit('p2', roll), false)
  assert.deepEqual(game.save(), initial)
  assert.ok(game.submit('p1', roll))
  const rolled = game.getView('p1'), afterRoll = game.save()
  assert.deepEqual(rolled.dice, [2, 3])
  assert.deepEqual(rolled.moves.map(m => m.dock), [2, 3])
  assert.equal(game.submit('p1', roll), false)
  assert.equal(game.submit('p1', 'm1-p1-sail-10'), false)
  assert.deepEqual(game.save(), afterRoll)
  act(game, 'p1', 'sail', 2)
  assert.equal(game.getView('p1').players[0]!.cash, 26)
  act(game, 'p1', 'buy')
  const bought = game.getView('p2')
  assert.equal(bought.properties[2]!.ownerId, 'p1')
  assert.equal(bought.players[0]!.cash, 12)
  assert.equal(bought.players[0]!.capital, 26)
  assert.equal(bought.activeId, 'p2')
  act(game, 'p2', 'roll')
  act(game, 'p2', 'sail', 2)
  const next = game.getView('p3')
  assert.equal(next.activeId, 'p3')
  assert.equal(next.phase, 'roll')
  assert.equal(next.players[0]!.cash, 18)
  assert.equal(next.players[1]!.cash, 20)
})

test('Дубль оставляет один курс. В обход предложений нельзя поплыть на произвольный причал', () => {
  const game = harbor.createMatch({ seed: 0, players: [{ name: 'Аня' }, { name: 'Боря' }] })
  assert.ok(game.submit('p1', { kind: 'roll' }).ok)
  assert.deepEqual(game.getAvailableActions('p1'), [{ kind: 'sail', dock: 2 }])
  const before = game.save()
  for (const id of ['p1', 'p2']) {
    assert.equal(game.submit(id, { kind: 'sail', dock: 5 }).ok, false)
    assert.equal(game.submit(id, { kind: 'buy' }).ok, false)
  }
  assert.equal(game.submit('p2', { kind: 'sail', dock: 2 }).ok, false)
  assert.deepEqual(game.save(), before)
})

test('Закрытые ответы не выдают ставок. После загрузки выигрывает старшая ставка с приоритетом по кругу', () => {
  const a = firstAuction(), b = firstAuction()
  assert.deepEqual(a.getView('p2').moves.map(m => m.bid), bids)
  const bid = a.getView('p3').moves.find(m => m.bid === 21)!.id
  assert.ok(a.submit('p3', bid))
  act(b, 'p3', 'bid', 0)
  for (const id of ['p1', 'p2']) assert.deepEqual(a.getView(id), b.getView(id))
  const saved = copy(a.save())
  assert.equal(a.submit('p3', bid), false)
  assert.deepEqual(a.save(), saved)
  const replay = restoreGame(saved)
  for (const match of [a, replay]) {
    assert.deepEqual(match.getView('p3').moves, [])
    act(match, 'p1', 'bid', 3)
    const waiting = match.getView('p2')
    assert.equal(waiting.phase, 'auction')
    assert.equal(waiting.properties[2]!.ownerId, null)
    assert.deepEqual(waiting.players.map(p => p.cash), [26, 24, 24])
    act(match, 'p2', 'bid', 21)
    const settled = match.getView('p2')
    assert.equal(settled.properties[2]!.ownerId, 'p2')
    assert.equal(settled.players[1]!.cash, 3)
    assert.equal(settled.players[1]!.capital, 17)
    assert.equal(settled.activeId, 'p2')
    assert.equal(settled.phase, 'roll')
    assert.equal(settled.log.length, waiting.log.length + 1)
  }
  assert.deepEqual(a.getView('p2'), replay.getView('p2'))
  assert.deepEqual(a.save(), replay.save())
})

test('При общих пасах собственник не назначается. Инициатор вторых торгов имеет приоритет над первым местом', () => {
  const game = firstAuction()
  for (const p of ['p3', 'p1', 'p2']) act(game, p, 'bid', 0)
  const passed = game.getView('p2')
  assert.equal(passed.properties[2]!.ownerId, null)
  assert.equal(passed.activeId, 'p2')
  act(game, 'p2', 'roll')
  act(game, 'p2', 'sail', 5)
  act(game, 'p2', 'auction')
  for (const p of ['p1', 'p3', 'p2']) act(game, p, 'bid', 12)
  assert.equal(game.getView('p1').properties[5]!.ownerId, 'p2')
})

test('На последнем ходу сначала завершаются торги. Очки начисляются лишь победителю торгов', () => {
  const game = startGame(tokens.slice(0, 2), 3)
  for (let turn = 0; turn < 2 * rounds; turn++) {
    const p = turn % 2 ? 'p2' : 'p1'
    act(game, p, 'roll')
    act(game, p, 'sail', game.getView(p).moves[0]!.dock)
    act(game, p, 'auction')
    act(game, 'p1', 'bid', 0)
    assert.equal(game.getView('p1').outcome, null)
    if (turn === 2 * rounds - 1) break
    act(game, 'p2', 'bid', 0)
  }
  const before = game.getView('p2')
  const last = before.players[1]!.position
  assert.equal(before.round, 10)
  assert.equal(before.phase, 'auction')
  act(game, 'p2', 'bid', 3)
  const final = game.getView('p2')
  assert.equal(final.phase, 'finished')
  assert.equal(final.players[1]!.capital, before.players[1]!.cash - 3 + docks[last]!.price)
  assert.equal(final.properties[last]!.ownerId, 'p2')
  assert.ok(final.outcome)
})

function checkCapital(v: View) {
  for (const p of v.players) {
    assert.ok(p.cash >= 0)
    const owned = docks.filter((_, i) => v.properties[i]!.ownerId === p.id)
    const improved = v.properties.filter(c => c.ownerId === p.id && c.upgraded).length
    const complete = sectors.filter((_, i) => owned.filter(c => c.sector === i).length === 3).length
    assert.equal(p.capital, p.cash + owned.reduce((sum, d) => sum + d.price, 0) + 6 * improved + 8 * complete)
  }
}

for (const n of [2, 3, 4, 5, 6]) {
  test('Полная партия с ботами, мест ' + n + ', развитие причалов, капитал и восстановление результата', () => {
    const game = startGame(tokens.slice(0, n), n === 2 ? 8 : 0)
    let rolls = 0, upgrades = 0
    while (game.revision <= rounds * n * (3 + n)) {
      const current = game.getView('p1')
      checkCapital(current)
      if (current.outcome) break
      const v = current.players.map(p => game.getView(p.id)).find(p => p.moves.length)!
      const move = chooseBotMove(v)
      assert.ok(game.submit(v.viewerId, move.id))
      if (move.kind === 'roll') rolls++
      if (move.kind === 'bid') assert.ok(move.bid! <= v.players.find(p => p.id === v.viewerId)!.cash)
      if (move.kind === 'upgrade') {
        upgrades++
        const after = game.getView(v.viewerId)
        const owner = v.players.find(p => p.id === v.viewerId)!
        assert.equal(after.players.find(p => p.id === owner.id)!.cash, owner.cash - 5)
        assert.equal(after.properties[owner.position]!.upgraded, true)
      }
    }
    const final = game.getView('p1')
    assert.equal(rolls, rounds * n)
    if (n === 6) assert.ok(upgrades)
    assert.equal(final.phase, 'finished')
    assert.equal(final.round, rounds)
    const best = Math.max(...final.players.map(p => p.capital))
    const winners = final.players.filter(p => p.capital === best).map(p => p.id)
    if (n === 2) assert.equal(final.outcome?.kind, 'draw')
    else assert.deepEqual(final.outcome, { kind: 'victory', reason: 'capital', winnerIds: winners })
    const saved = game.save(), replay = restoreGame(copy(saved))
    for (const { id } of final.players) {
      assert.deepEqual(game.getView(id).moves, [])
      assert.deepEqual(replay.getView(id), game.getView(id))
      assert.equal(game.submit(id, saved.commands[0]!.moveId), false)
    }
    assert.deepEqual(game.save(), saved)
  })
}

test('Повреждённый повтор, повторное место, неизвестный игрок и неправильная команда отклоняются', () => {
  const saved = firstAuction().save()
  for (const patch of [
    { format: 9 }, { team: ['jade'] }, { team: ['jade', 'jade'] }, { team: ['jade', 'fake'] },
    { seed: -1 }, { seed: 2 ** 32 }, { commands: [null] }, { commands: [saved.commands[0], saved.commands[0]] },
    { commands: [{ playerId: 'p2', moveId: saved.commands[0]!.moveId }] }, { extra: 'unexpected' },
  ]) assert.throws(() => restoreGame({ ...saved, ...patch }), { code: 'invalidSnapshot' })
})

test('Движок восстанавливает открытые торги и отклоняет подмену ключа ставки, кубика или фазы', () => {
  const match = harbor.createMatch({ seed: 0, players: [{ name: 'Аня' }, { name: 'Боря' }] })
  for (const kind of ['roll', 'sail', 'auction'] as const) {
    const action = match.getAvailableActions('p1').find(m => m.kind === kind)!
    assert.ok(match.submit('p1', action).ok)
  }
  assert.ok(match.submit('p2', match.getAvailableActions('p2')[1]!).ok)
  const saved = copy(match.save())
  const replay = harbor.restoreMatch(saved)
  const finalBid = match.getAvailableActions('p1')[2]!
  assert.ok(match.submit('p1', finalBid).ok)
  assert.ok(replay.submit('p1', finalBid).ok)
  assert.deepEqual(replay.save(), match.save())

  assert.ok(saved.pending?.kind === 'joint')
  const [first, second] = saved.pending.requests
  const wrongKey = { ...first, options: first!.options.map(o => ({ ...o, key: '100' })) }
  for (const patch of [
    { pending: { ...saved.pending, requests: [wrongKey, second] } },
    { dice: { ...saved.dice, wind: { ...saved.dice.wind, faces: ['1', '2', '3', '4', '5', '6'] } } },
    { turn: { number: 1, playerIds: ['p1'] } },
    { counters: { ...saved.counters, p1: 12 } },
  ]) assert.throws(() => harbor.restoreMatch({ ...saved, ...patch }), { code: 'invalidSnapshot' })
})

test('Улучшенная аренда ограничена доступными монетами, комплект отрасли даёт разовый бонус', () => {
  const match = harbor.createMatch({ seed: 0, players: [{ name: 'Аня' }, { name: 'Боря' }] })
  assert.ok(match.submit('p1', { kind: 'roll' }).ok)
  const s = match.save()
  const cards = { ...s.cards }
  for (const i of [2, 6, 10]) {
    const id = s.zones.harbor!.cardIds[i]!
    cards[id] = { ...cards[id]!, ownerId: 'p2', counters: { upgrade: i === 2 ? 1 : 0 } }
  }
  for (const initial of [0, 7, 24]) {
    const players = { ...s.players, p1: { ...s.players.p1!, resources: { cash: initial } } }
    const play = harbor.restoreMatch({ ...s, cards, players })
    const capital = 24 + 14 + 8 + 12 + 6 + 8
    assert.equal(play.getView('p2').players[1]!.capital, capital)
    assert.ok(play.submit('p1', { kind: 'sail', dock: 2 }).ok)
    const v = play.getView('p2')
    const paid = Math.min(initial + 2, 9)
    assert.equal(v.players[1]!.capital, capital + paid)
    assert.equal(v.players[0]!.cash, initial + 2 - paid)
    assert.equal(v.phase, 'roll')
  }
})
