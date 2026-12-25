import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { isDeepStrictEqual } from 'node:util'
import { GameError, playerIdForSeat, type BuiltinEvent, type Match } from '@deckforge/engine'
import { createDurak, type DurakAction, type DurakMatchState } from '../fixtures/durak.js'

type Seat = 'anya' | 'borya'
type Scenario = {
  players: { id: Seat; name: string }[]
  cards: Record<string, string>
  shuffledTopFirst: string[]
  initial: {
    trumpSuit: string
    attacker: Seat
    hands: Record<Seat, string[]>
    stockTopFirst: string[]
  }
  turns: {
    number: number
    attacker: Seat
    submissions: { playerId: Seat; action: DurakAction }[]
    expected: {
      draws: Record<Seat, string[]>
      deckSize: number
      handSizes: Record<Seat, number>
      outcome: null | { kind: 'victory'; winnerIds: Seat[]; reason: string }
    }
  }[]
}

const url = new URL('../../../../docs/examples/durak-match.json', import.meta.url)
const scenario: Scenario = JSON.parse(readFileSync(url, 'utf8'))
const facts: {
  counts: Record<string, number>
  lastDraw: Extract<BuiltinEvent, { kind: 'cardDrawn' }>
} = JSON.parse(readFileSync(new URL('builtin-events.json', url), 'utf8')).durak
const game = createDurak(scenario.shuffledTopFirst)
const options = { seed: 42, players: scenario.players.map(({ name }) => ({ name })) }
const seat = (name: Seat) => playerIdForSeat(scenario.players.findIndex(p => p.id === name))
const a = seat('anya'), b = seat('borya')
const hand = (p: string) => 'hand:' + p

function snapshot(match: Match<DurakMatchState>): DurakMatchState {
  return JSON.parse(JSON.stringify(match.save()))
}

test('Дурак — 18 атак и 58 команд с восстановлением перед каждой командой', () => {
  const match = game.createMatch(options)
  const start = match.save()
  assert.deepEqual(Object.fromEntries(Object.entries(start.cards).map(([id, c]) => [id, c.definitionId])),
    scenario.cards)
  assert.equal(start.trumpSuit, scenario.initial.trumpSuit)
  assert.deepEqual(start.turn.playerIds, [seat(scenario.initial.attacker)])
  assert.deepEqual([...start.zones.deck!.cardIds].reverse(), scenario.initial.stockTopFirst)
  for (const { id } of scenario.players) {
    assert.deepEqual(start.zones[hand(seat(id))]!.cardIds, scenario.initial.hands[id])
  }
  assert.deepEqual(start.history, [])
  assert.equal(scenario.turns.length, 18)
  let commands = 0
  for (const turn of scenario.turns) {
    const before = match.save()
    assert.deepEqual(before.turn, { number: turn.number, phaseId: 'lead', playerIds: [seat(turn.attacker)] })
    for (const { playerId, action } of turn.submissions) {
      const label = `Ход ${turn.number}, команда ${++commands}, ${playerId} — ${action.kind}`
      const p = seat(playerId)
      const copy = game.restoreMatch(snapshot(match))
      assert.deepEqual(copy.save(), match.save())
      for (const viewer of [a, b]) {
        assert.deepEqual(copy.getView(viewer), match.getView(viewer))
        assert.deepEqual(copy.getAvailableActions(viewer), match.getAvailableActions(viewer))
      }
      assert.equal(match.getView(a).actingPlayerId, p)
      assert.deepEqual(match.getAvailableActions(p === a ? b : a), [])
      assert.ok(match.getAvailableActions(p).some(x => isDeepStrictEqual(x, action)), label)
      assert.deepEqual(match.submit(p, action), { ok: true }, label)
      assert.deepEqual(copy.submit(p, action), { ok: true }, label)
      assert.deepEqual(copy.save(), match.save(), label)
    }

    const after = match.save()
    const { expected } = turn
    const draws = after.history.slice(before.history.length).filter(event => event.kind === 'cardDrawn')
    for (const { id } of scenario.players) {
      const zone = hand(seat(id))
      assert.deepEqual(draws.filter(e => e.toZoneId === zone).map(e => e.cardId), expected.draws[id])
      assert.equal(after.zones[zone]!.cardIds.length, expected.handSizes[id])
    }
    assert.equal(after.zones.deck!.cardIds.length, expected.deckSize)
    assert.deepEqual(after.zones.table!.cardIds, [])
    assert.deepEqual(match.outcome, expected.outcome && {
      ...expected.outcome, winnerIds: expected.outcome.winnerIds.map(seat),
    })
    if (turn.number === 15) {
      // The final draw took the public bottom card. Both players remember its face.
      for (const p of [a, b]) {
        const view = match.getView(p)
        assert.deepEqual(view.zones.deck, { count: 0, bottom: null })
        assert.equal(view.trumpSuit, 'diamonds')
        assert.deepEqual(view.history.at(-1), { kind: 'drawn', to: hand(a), suit: 'diamonds', rank: 12 })
      }
    }
  }
  assert.equal(commands, 58)
  assert.equal(match.save().zones.discard!.cardIds.length, 24)
  const { history } = match.save()
  const counts: Record<string, number> = {}
  for (const { kind } of history) counts[kind] = (counts[kind] ?? 0) + 1
  assert.deepEqual(counts, facts.counts)
  assert.equal(facts.lastDraw.toZoneId, 'hand:anya')
  assert.deepEqual(history.filter(e => e.kind === 'cardDrawn').at(-1),
    { ...facts.lastDraw, toZoneId: hand(a) })
  const finished = game.restoreMatch(snapshot(match))
  assert.deepEqual(finished.save(), match.save())
  assert.deepEqual(finished.outcome, { kind: 'victory', winnerIds: [a], reason: 'outOfCards' })
  for (const p of [a, b]) assert.deepEqual(finished.getAvailableActions(p), [])
  assert.deepEqual(finished.submit(b, { kind: 'finish' }), { ok: false, code: 'matchFinished' })
  assert.deepEqual(finished.save(), match.save())
})

test('Перестановка скрытых карт не меняет представление, команды и ошибки соперника', () => {
  const match = game.createMatch(options)
  const swapped = snapshot(match)
  const opponent = swapped.zones[hand(b)]!.cardIds
  const deck = swapped.zones.deck!.cardIds
  const hidden = opponent[0]!
  opponent[0] = deck.at(-1)!
  deck[deck.length - 1] = hidden
  const variant = game.restoreMatch(swapped)
  assert.notDeepEqual(variant.getView(b), match.getView(b))
  assert.deepEqual(variant.getView(a), match.getView(a))
  assert.deepEqual(variant.getAvailableActions(a), match.getAvailableActions(a))
  assert.deepEqual(match.getView(a).zones.hands[1], { ownerId: b, count: 6 })
  assert.deepEqual(match.getView(a).zones.deck, {
    count: 24, bottom: { id: 'c16', rank: 12, suit: 'diamonds' },
  })
  for (const branch of [match, variant]) {
    const before = branch.save()
    for (const cardId of [hidden, 'unknown', 'c16']) {
      assert.deepEqual(branch.submit(a, { kind: 'attack', cardId }), { ok: false, code: 'invalidAction' })
    }
    assert.deepEqual(branch.save(), before)
    assert.ok(branch.submit(a, { kind: 'attack', cardId: 'c20' }).ok)
    assert.ok(branch.submit(b, { kind: 'defend', cardId: 'c27' }).ok)
    assert.ok(branch.submit(a, { kind: 'finish' }).ok)
  }
  // The swapped card was drawn by A. B sees the draw, without the card's face or id.
  const history = match.getView(b).history
  assert.deepEqual(history.at(-2), { kind: 'drawn', to: hand(a) })
  assert.deepEqual(history.at(-1), { kind: 'drawn', to: hand(b), suit: 'spades', rank: 8 })
  assert.deepEqual(variant.getView(b).history, history)
  assert.notDeepEqual(variant.getView(a).history, match.getView(a).history)
})

test('Независимые партии и два продолжения одной позиции после захода', () => {
  const normal = createDurak()
  const first = normal.createMatch(options)
  const other = normal.createMatch(options)
  const start = snapshot(first)
  assert.deepEqual(other.save(), start)
  const p = start.turn.playerIds[0]!
  assert.equal(first.getAvailableActions(p).length, 6)
  assert.ok(first.submit(p, first.getAvailableActions(p)[0]!).ok)
  assert.deepEqual(other.save(), start)

  const match = game.createMatch(options)
  assert.ok(match.submit(a, { kind: 'attack', cardId: 'c20' }).ok)
  const saved = snapshot(match)
  const take = game.restoreMatch(saved)
  const cover = game.restoreMatch(saved)
  saved.zones.table!.cardIds.length = 0
  assert.deepEqual(take.save(), match.save())
  assert.deepEqual(cover.save(), match.save())
  assert.ok(take.submit(b, { kind: 'take' }).ok)
  assert.equal(take.getView(a).actingPlayerId, a)
  assert.equal(take.save().zones[hand(b)]!.cardIds.length, 7)
  assert.deepEqual(cover.save(), match.save())
  assert.ok(cover.submit(b, { kind: 'defend', cardId: 'c27' }).ok)
  assert.ok(cover.submit(a, { kind: 'finish' }).ok)
  assert.equal(cover.getView(a).actingPlayerId, b)
  assert.deepEqual(cover.save().zones.discard!.cardIds, ['c20', 'c27'])
  assert.equal(take.save().zones.discard!.cardIds.length, 0)
  assert.deepEqual(match.save().zones.table!.cardIds, ['c20'])
  assert.equal(saved.zones.table!.cardIds.length, 0)
})

test('Без козырей в руках первый игрок определяется один раз генератором партии', () => {
  const firstTwelve = Array.from({ length: 12 }, (_, i) => 'c' + (i + 1))
  const top = [...firstTwelve, 'c19']
  const rest = Object.keys(scenario.cards).filter(card => !top.includes(card))
  const randomLead = createDurak([...top, ...rest])
  const match = randomLead.createMatch(options)
  const start = match.save()
  assert.equal(start.trumpSuit, 'hearts')
  assert.notEqual(start.rng, options.seed)
  assert.deepEqual(randomLead.createMatch(options).save(), start)
  assert.deepEqual(randomLead.restoreMatch(snapshot(match)).save(), start)
  assert.equal(match.getAvailableActions(start.turn.playerIds[0]!).length, 6)
})

test('Прямой submit проверяет отбои и подкидывание по карте защиты', () => {
  const match = game.createMatch(options)
  assert.ok(match.submit(a, { kind: 'attack', cardId: 'c20' }).ok)
  const before = match.save()
  // 9♣ cannot cover 7♥. Only A♥ or taking the table is legal here.
  assert.deepEqual(match.submit(b, { kind: 'defend', cardId: 'c4' }), { ok: false, code: 'invalidAction' })
  assert.deepEqual(match.submit(a, { kind: 'finish' }), { ok: false, code: 'invalidAction' })
  assert.deepEqual(match.save(), before)
  assert.ok(match.submit(b, { kind: 'defend', cardId: 'c27' }).ok)
  assert.deepEqual(match.getAvailableActions(a), [{ kind: 'finish' }])
  assert.deepEqual(match.submit(a, { kind: 'attack', cardId: 'c10' }), { ok: false, code: 'invalidAction' })

  const add = endgame(['c11', 'c5'], ['c4', 'c14'], ['c1', 'c2'])
  assert.ok(add.submit(a, { kind: 'attack', cardId: 'c11' }).ok)
  assert.deepEqual(add.getAvailableActions(b), [{ kind: 'defend', cardId: 'c14' }, { kind: 'take' }])
})

function endgame(first: string[], second: string[], table: string[] = []) {
  const state = snapshot(game.createMatch(options))
  const inPlay = new Set([...first, ...second, ...table])
  state.zones.deck!.cardIds = []
  state.zones[hand(a)]!.cardIds = first
  state.zones[hand(b)]!.cardIds = second
  state.zones.table!.cardIds = table
  state.zones.discard!.cardIds = Object.keys(state.cards).filter(id => !inPlay.has(id))
  state.turn = { number: 12, playerIds: [a], phaseId: table.length ? 'throwIn' : 'lead' }
  return game.restoreMatch(state)
}

test('Пустая рука при незавершённой атаке — ещё не победа', () => {
  const cover = endgame(['c1'], ['c2'])
  assert.ok(cover.submit(a, { kind: 'attack', cardId: 'c1' }).ok)
  assert.equal(cover.outcome, null)
  const take = game.restoreMatch(snapshot(cover))
  assert.ok(cover.submit(b, { kind: 'defend', cardId: 'c2' }).ok)
  assert.equal(cover.outcome, null)
  assert.ok(cover.submit(a, { kind: 'finish' }).ok)
  assert.deepEqual(cover.outcome, { kind: 'draw', reason: 'bothOut' })
  assert.deepEqual(game.restoreMatch(snapshot(cover)).outcome, cover.outcome)
  assert.ok(take.submit(b, { kind: 'take' }).ok)
  assert.deepEqual(take.outcome, { kind: 'victory', winnerIds: [a], reason: 'outOfCards' })
})

test('После шестой пары или последней защиты нельзя подкинуть даже подходящий ранг', () => {
  for (const match of [
    endgame(['c25'], ['c26'], ['c1', 'c2', 'c11', 'c12', 'c21', 'c22', 'c31', 'c32', 'c5', 'c6', 'c15', 'c16']),
    endgame(['c11', 'c15'], [], ['c1', 'c2']),
  ]) {
    const before = match.save()
    assert.deepEqual(match.getAvailableActions(a), [{ kind: 'finish' }])
    const cardId = before.zones[hand(a)]!.cardIds[0]!
    assert.deepEqual(match.submit(a, { kind: 'attack', cardId }), { ok: false, code: 'invalidAction' })
    assert.deepEqual(match.save(), before)
  }
})

test('Загрузка отклоняет несовместимые с раздачей данные, сохраняя исходную партию', () => {
  const match = game.createMatch(options)
  const original = match.save()
  const corruptions: ((s: DurakMatchState) => void)[] = [
    s => { s.zones.deck!.cardIds[0] = 'c4' },
    s => { s.turn.phaseId = 'defend' },
    s => { s.outcome = { kind: 'draw', reason: 'bothOut' } },
    s => { s.cards.c1!.definitionId = 'clubs-7' },
    s => { s.zones[hand(a)]!.ownerId = b },
    s => { s.zones.deck!.cardIds.pop() },
  ]
  for (const change of corruptions) {
    const data = snapshot(match)
    change(data)
    assert.throws(() => game.restoreMatch(data), { code: 'invalidSnapshot' })
  }
  for (const trumpSuit of ['hearts', 'invalid', null]) {
    assert.throws(() => game.restoreMatch({ ...original, trumpSuit }),
      (error: unknown) => error instanceof GameError && error.code === 'invalidSnapshot')
  }
  assert.deepEqual(match.save(), original)
})
