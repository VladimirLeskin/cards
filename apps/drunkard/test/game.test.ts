import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isAction, playerIdForSeat, type Match } from '@deckforge/engine'
import { createDrunkard, drunkardConfig, type DrunkardState, type Face } from '../src/game.js'

const a = playerIdForSeat(0)
const b = playerIdForSeat(1)
const options = { seed: 42, players: [{ name: 'Аня' }, { name: 'Боря' }] }
const reveal = { kind: 'revealTop' } as const
const card = (rank: number, suit: Face['suit'] = 'clubs'): Face => ({ rank, suit })
const nine = card(9), eight = card(8, 'hearts'), sevenA = card(7, 'diamonds'), sevenB = card(7, 'spades')
const example = [[nine, sevenA], [eight, sevenB]] as const

function open(match: Match<DrunkardState>, player: string) {
  assert.deepEqual(match.submit(player, reveal), { ok: true })
}

function snapshot(match: Match<DrunkardState>): DrunkardState {
  return JSON.parse(JSON.stringify(match.save()))
}

function deck(match: Match<DrunkardState>, player: string): Face[] {
  const saved = match.save()
  return saved.zones[player + ':deck']!.cardIds.map(id => drunkardConfig.cards[saved.cards[id]!.definitionId]!.data)
}

function check(match: Match<DrunkardState>, turn: number, active: string | null,
  counts: [number, number], table: Face[]) {
  for (const viewer of [a, b]) {
    const view = match.getView(viewer)
    assert.equal(view.viewerId, viewer)
    assert.equal(view.turn.number, turn)
    assert.equal(view.activePlayerId, active)
    assert.deepEqual(view.players, [
      { id: a, name: 'Аня', count: counts[0] },
      { id: b, name: 'Боря', count: counts[1] },
    ])
    assert.deepEqual(view.zones, { table })
    assert.deepEqual(view.outcome, match.outcome)
    assert.deepEqual(match.getAvailableActions(viewer), viewer === active ? [reveal] : [])
  }
}

test('Спор из спецификации продолжается после загрузки и пустой колоды в середине пары', () => {
  const game = createDrunkard(example)
  const match = game.createMatch(options)
  check(match, 1, a, [2, 2], [])
  open(match, a)
  check(match, 1, b, [1, 2], [sevenA])
  open(match, b)
  check(match, 2, a, [1, 1], [sevenA, sevenB])
  const restored = game.restoreMatch(snapshot(match))
  assert.deepEqual(restored.save(), match.save())
  for (const current of [match, restored]) {
    open(current, a)
    check(current, 2, b, [0, 1], [sevenA, sevenB, nine])
    assert.equal(current.outcome, null)
    open(current, b)
    check(current, 2, null, [4, 0], [])
    assert.deepEqual(current.outcome, { kind: 'victory', winnerIds: [a], reason: 'opponentOutOfCards' })
    assert.deepEqual(current.getView(b).history, [sevenA, sevenB, nine, eight].map((face, i) =>
      ({ kind: 'reveal', playerId: i % 2 === 0 ? a : b, card: face })))
  }
  assert.deepEqual(restored.save(), match.save())
  const finished = game.restoreMatch(snapshot(match))
  assert.deepEqual(finished.submit(a, reveal), { ok: false, code: 'matchFinished' })
  assert.deepEqual(finished.save(), match.save())
  const saved = finished.save()
  assert.deepEqual(deck(finished, a).reverse(), [sevenA, sevenB, nine, eight])
  assert.deepEqual(saved.history.map(e => e.kind), [
    'cardDrawn', 'cardDrawn', 'cardDrawn', 'cardDrawn',
    'cardMoved', 'cardMoved', 'cardMoved', 'cardMoved',
  ])
})

test('После двух равенств Боря получает пары по порядку, в каждой его карта выходит первой', () => {
  const sixA = card(6, 'hearts'), sixB = card(6, 'spades')
  const game = createDrunkard([[eight, sixA, sevenA], [nine, sixB, sevenB]])
  const match = game.createMatch(options)
  for (const p of [a, b, a, b]) open(match, p)
  check(match, 3, a, [1, 1], [sevenA, sevenB, sixA, sixB])
  const restored = game.restoreMatch(snapshot(match))
  open(restored, a)
  open(restored, b)
  check(restored, 3, null, [0, 6], [])
  assert.deepEqual(restored.outcome, { kind: 'victory', winnerIds: [b], reason: 'opponentOutOfCards' })
  assert.deepEqual(restored.getView(a).history.map(e => e.card), [sevenA, sevenB, sixA, sixB, eight, nine])
  assert.deepEqual(deck(restored, b).reverse(), [sevenB, sevenA, sixB, sixA, nine, eight])
  assert.deepEqual(game.restoreMatch(snapshot(restored)).save(), restored.save())
})

test('Открытая карта видна обоим, порядок закрытых карт и их идентификаторы скрыты', () => {
  const original = createDrunkard(example).createMatch(options)
  const swapped = createDrunkard([[sevenA, nine], [sevenB, eight]]).createMatch(options)
  for (const p of [a, b]) {
    assert.deepEqual(original.getView(p), swapped.getView(p))
    assert.deepEqual(original.getAvailableActions(p), swapped.getAvailableActions(p))
    assert.deepEqual(original.getView(p).history, [])
  }
  const suppliedCard = { ...reveal, cardId: 'c1' }
  assert.equal(isAction(drunkardConfig, suppliedCard), false)
  assert.equal(isAction(drunkardConfig, reveal), true)
  const start = original.save()
  assert.deepEqual(original.submit(a, suppliedCard), { ok: false, code: 'invalidAction' })
  assert.deepEqual(original.submit(b, reveal), { ok: false, code: 'invalidAction' })
  assert.deepEqual(original.save(), start)
  open(original, a)
  open(swapped, a)
  for (const p of [a, b]) {
    assert.deepEqual(original.getView(p).history, [{ kind: 'reveal', playerId: a, card: sevenA }])
    assert.deepEqual(swapped.getView(p).history, [{ kind: 'reveal', playerId: a, card: nine }])
  }
})

test('При равенстве стол получает единственный игрок с картами, иначе получается ничья', () => {
  for (const winner of [a, b, null]) {
    const match = createDrunkard([
      winner === a ? [nine, sevenA] : [sevenA],
      winner === b ? [eight, sevenB] : [sevenB],
    ]).createMatch(options)
    open(match, a)
    assert.equal(match.outcome, null)
    open(match, b)
    if (winner) {
      assert.deepEqual(match.outcome, { kind: 'victory', winnerIds: [winner], reason: 'opponentOutOfCards' })
      check(match, 1, null, winner === a ? [3, 0] : [0, 3], [])
    } else {
      assert.deepEqual(match.outcome, { kind: 'draw', reason: 'bothOut' })
      check(match, 1, null, [0, 0], [sevenA, sevenB])
    }
  }
})

test('Туз старше шестёрки, взятка следует за остатком колоды', () => {
  const ace = card(14, 'spades'), six = card(6)
  const match = createDrunkard([[sevenA, ace], [card(10), nine, six]]).createMatch(options)
  open(match, a)
  open(match, b)
  check(match, 2, a, [3, 2], [])
  open(match, a)
  open(match, b)
  open(match, a)
  open(match, b)
  open(match, a)
  assert.deepEqual(match.getView(a).history.filter(e => e.playerId === a).map(e => e.card),
    [ace, sevenA, ace, six])
})

test('Проверки отклоняют ошибочное число мест, повтор карты и ложный итог', () => {
  assert.throws(() => createDrunkard([[sevenA], [sevenA]]), { code: 'invalidConfig' })
  assert.throws(() => createDrunkard([[card(5)], [eight]]), { code: 'invalidConfig' })
  const game = createDrunkard(example)
  assert.throws(() => game.createMatch({ seed: 1, players: [{ name: 'Аня' }] }), { code: 'invalidOptions' })
  const match = game.createMatch(options)
  const broken = snapshot(match)
  const deck = Object.values(broken.zones).find(z => z.cardIds.length)!
  deck.cardIds.push(deck.cardIds[0]!)
  assert.throws(() => game.restoreMatch(broken), { code: 'invalidSnapshot' })
  const ended = snapshot(match)
  ended.outcome = { kind: 'victory', winnerIds: [a], reason: 'opponentOutOfCards' }
  assert.throws(() => game.restoreMatch(ended), { code: 'invalidSnapshot' })
  const nextPair = snapshot(match)
  nextPair.turn.number++
  assert.throws(() => game.restoreMatch(nextPair), { code: 'invalidSnapshot' })
  check(match, 1, a, [2, 2], [])
})

test('Пустые колоды завершают партию до первого действия', () => {
  const empty = createDrunkard([[], []]).createMatch(options)
  check(empty, 1, null, [0, 0], [])
  assert.deepEqual(empty.outcome, { kind: 'draw', reason: 'bothOut' })
  const onlyB = createDrunkard([[], [eight]]).createMatch(options)
  check(onlyB, 1, null, [0, 1], [])
  assert.deepEqual(onlyB.outcome, { kind: 'victory', reason: 'opponentOutOfCards', winnerIds: [b] })
})

function playToLimit(seed: number) {
  const game = createDrunkard()
  const match = game.createMatch({ ...options, seed })
  for (let pair = 1; pair < 500; pair++) {
    open(match, a)
    open(match, b)
  }
  assert.equal(match.getView(a).turn.number, 500)
  open(match, a)
  assert.equal(match.outcome, null)
  open(match, b)
  assert.deepEqual(game.restoreMatch(snapshot(match)).save(), match.save())
  return match
}

test('На 500-й паре с разными рангами игрок получает взятку до ничьей по лимиту', () => {
  const match = playToLimit(1)
  assert.deepEqual(match.outcome, { kind: 'draw', reason: 'roundLimit' })
  check(match, 500, null, [16, 20], [])
})

test('Равенство на 500-й паре оставляет обе шестёрки на столе', () => {
  const match = playToLimit(823)
  assert.deepEqual(match.outcome, { kind: 'draw', reason: 'roundLimit' })
  check(match, 500, null, [4, 30], [card(6, 'spades'), card(6)])
})

test('Победа ровно на 500-й паре важнее лимита', () => {
  const match = playToLimit(3928)
  assert.deepEqual(match.outcome, { kind: 'victory', reason: 'opponentOutOfCards', winnerIds: [a] })
  check(match, 500, null, [36, 0], [])
})

test('Полная раздача с seed 10 воспроизводит победу второго игрока за 40 пар', () => {
  const game = createDrunkard()
  const match = game.createMatch({ ...options, seed: 10 })
  const replay = game.createMatch({ ...options, seed: 10 })
  check(match, 1, a, [18, 18], [])
  const initial = match.save()
  const deck = Object.values(initial.cards).map(c => game.cards[c.definitionId]!.data)
  const expected = ['clubs', 'diamonds', 'hearts', 'spades'].flatMap(suit =>
    Array.from({ length: 9 }, (_, i) => suit + (i + 6)))
  assert.deepEqual(deck.map(c => c.suit + c.rank).sort(), expected.sort())
  assert.deepEqual(replay.save(), initial)
  assert.notDeepEqual(game.createMatch({ ...options, seed: 43 }).save().zones, initial.zones)
  for (let pair = 1; pair <= 40; pair++) {
    for (const p of [a, b]) {
      open(match, p)
      open(replay, p)
    }
  }
  assert.deepEqual(match.outcome, { kind: 'victory', reason: 'opponentOutOfCards', winnerIds: [b] })
  check(match, 40, null, [0, 36], [])
  const final = match.getView(a)
  assert.equal(final.history.length, 80)
  assert.deepEqual(final.history.slice(0, 4).map(e => e.card),
    [card(12), card(14), card(7), card(10, 'hearts')])
  assert.deepEqual(match.save(), replay.save())
})

test('При обмене колодами после каждой пары меняются местами и результаты игроков', () => {
  const original = createDrunkard().createMatch({ ...options, seed: 10 })
  const mirror = createDrunkard([deck(original, b), deck(original, a)]).createMatch(options)
  for (let pair = 1; pair <= 40; pair++) {
    for (const p of [a, b]) {
      open(original, p)
      open(mirror, p)
    }
    const left = original.getView(a), right = mirror.getView(a)
    assert.deepEqual(left.players.map(p => p.count), right.players.map(p => p.count).reverse())
    assert.deepEqual(left.history.slice(-2).map(e => e.card), right.history.slice(-2).map(e => e.card).reverse())
    assert.equal(left.activePlayerId, right.activePlayerId)
  }
  assert.deepEqual(original.outcome, { kind: 'victory', reason: 'opponentOutOfCards', winnerIds: [b] })
  assert.deepEqual(mirror.outcome, { kind: 'victory', reason: 'opponentOutOfCards', winnerIds: [a] })
  assert.deepEqual(deck(original, b), deck(mirror, a))
})
