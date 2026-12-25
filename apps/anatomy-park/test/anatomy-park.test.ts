import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { isDeepStrictEqual } from 'node:util'
import { Game, type Action, type CreateOptions, type Snapshot } from '@deckforge/engine'
import { parkConfig, type ParkState } from '../src/park.js'
import { board, target } from '../src/screens.js'

type Save = Snapshot<ParkState>
type Command = { playerId: string; action: Action<ParkState>; beforeChoice?: object }
type Turn = { number: number; playerId: string; before: object; submissions: Command[]; after: object }
const scenario: {
  initial: { options: CreateOptions<ParkState>; definitions: object }
  turns: Turn[]; skippedActions: object[]; outcome: object
} = JSON.parse(readFileSync(new URL('../../../docs/examples/anatomy-park-match.json', import.meta.url), 'utf8'))
const expected: {
  counts: Record<string, number>; drawsByDestinationKind: Record<string, number>
  purchases: { turn: number; action: Action<ParkState>; facts: object[] }[]
} = JSON.parse(readFileSync(new URL('../../../docs/examples/builtin-events.json', import.meta.url), 'utf8')).park

function position(s: Save) {
  const ids = (z: string) => s.zones[z]!.cardIds
  const damage = (c: string) => [c, s.cards[c]!.counters.damage ?? 0]
  return {
    turn: s.turn.number, phase: s.turn.phaseId, health: s.order.map(p => s.players[p]!.resources.health),
    sector: ids('sector').map(damage)[0] ?? null, parasites: ids('active').map(damage), events: [...ids('revealed')],
    supply: s.tokens.sample.supply, rng: s.rng, nextId: s.nextId,
    ...(s.pending?.kind === 'single' ? { decisionId: s.pending.id, options: s.pending.options.map(o => o.id) } : {}),
    ...(s.outcome ? { done: ids('done'), lost: ids('lost'), outcome: s.outcome } : {}),
  }
}

function counts(keys: string[]) {
  const result: Record<string, number> = {}
  for (const key of keys) result[key] = (result[key] ?? 0) + 1
  return result
}

test('Анатомический парк проходит 134 команды с загрузкой перед каждым действием', () => {
  // A skipped action phase never becomes a save point. Check it at the transition.
  const skipped = new Map<number, object>()
  const game = new Game<ParkState>({
    ...parkConfig,
    advance(s) {
      if (s.turn.phaseId === 'threat' && s.players[s.turn.playerIds[0]!]!.resources.health === 0)
        skipped.set(s.turn.number, position(s))
      return parkConfig.advance(s)
    },
  })
  const match = game.createMatch(scenario.initial.options)
  assert.deepEqual(Object.fromEntries(Object.values(match.save().cards).map(c => [c.id, c.definitionId])),
    scenario.initial.definitions)
  let commands = 0, questions = 0, purchases = 0
  for (const turn of scenario.turns) {
    assert.deepEqual(position(match.save()), turn.before)
    for (const { playerId, action, beforeChoice } of turn.submissions) {
      const before = match.save()
      const label = 'Ход ' + turn.number + ', команда ' + ++commands + ' (' + action.kind + ')'
      const restored = game.restoreMatch(JSON.parse(JSON.stringify(before)))
      assert.deepEqual(restored.save(), before, label)
      const offered = match.getAvailableActions(playerId)
      assert.ok(offered.some(a => isDeepStrictEqual(a, action)), label)
      assert.deepEqual(restored.getAvailableActions(playerId), offered, label)
      if (action.kind === 'choose') {
        questions++
        assert.deepEqual(position(before), beforeChoice)
        const prompt = restored.getView(playerId).decision
        assert.equal(prompt?.status, 'choose')
        assert.equal(prompt.decisionId, action.decisionId)
        const other = before.order.find(p => p !== playerId)!
        assert.deepEqual(restored.getAvailableActions(other), [])
        assert.equal(restored.getView(other).decision?.status, 'waiting')
        assert.deepEqual(restored.submit(other, action), { ok: false, code: 'invalidAction' })
        assert.deepEqual(restored.save(), before)
      }
      assert.deepEqual(match.submit(playerId, action), { ok: true }, label)
      assert.deepEqual(restored.submit(playerId, action), { ok: true }, label)
      const after = match.save()
      assert.deepEqual(restored.save(), after, label)
      if (action.kind === 'choose') {
        assert.deepEqual(restored.submit(playerId, action), { ok: false, code: 'invalidAction' })
        assert.deepEqual(restored.save(), after)
      }
      const facts = after.history.slice(before.history.length)
      const purchase = expected.purchases.find(p => p.turn === turn.number && isDeepStrictEqual(p.action, action))
      if (purchase) {
        purchases++
        assert.deepEqual(facts, purchase.facts)
      }
      if (turn.number === 8 && action.kind === 'playCard' && ['c9', 'c10'].includes(action.cardId)) {
        const kinds = facts.map(f => f.kind)
        assert.deepEqual(kinds.slice(0, 2), ['cardMoved', 'cardPlayed'])
        assert.deepEqual(kinds.slice(-2), ['cardDrawn', 'tokensMoved'])
        assert.equal(kinds.includes('zoneShuffled'), action.cardId === 'c9')
      }
    }
    assert.deepEqual(position(match.save()), turn.after)
  }
  assert.equal(commands, 134)
  assert.equal(questions, 5)
  assert.equal(purchases, expected.purchases.length)
  assert.deepEqual([...skipped.values()], scenario.skippedActions)
  const final = match.save()
  assert.deepEqual(match.outcome, scenario.outcome)
  assert.deepEqual(game.restoreMatch(final).save(), final)
  assert.deepEqual(counts(final.history.map(e => e.kind)), expected.counts)
  const draws = final.history.filter(e => e.kind === 'cardDrawn')
  assert.deepEqual(counts(draws.map(e => final.zones[e.toZoneId]!.kind)), expected.drawsByDestinationKind)
  assert.deepEqual(final.zones['p2:play']!.cardIds, ['c9', 'c10'])
  assert.deepEqual(match.submit('p3', { kind: 'endTurn' }), { ok: false, code: 'matchFinished' })
  for (const p of final.order) assert.deepEqual(match.getAvailableActions(p), [])
})

test('Два «Отказа системы» сохраняют разные варианты и ровно три оставшиеся атаки', () => {
  const game = new Game<ParkState>(parkConfig)
  const match = game.createMatch(scenario.initial.options)
  for (const turn of scenario.turns) {
    if (turn.number === 10) break
    for (const { playerId, action } of turn.submissions) assert.ok(match.submit(playerId, action).ok)
  }
  const attacks = [0, 1, 2].map(index => ({ kind: 'enemyHit', index }))
  assert.deepEqual(match.save().queue, [{ kind: 'resolveEvent', index: 1 }, ...attacks])
  assert.ok(match.submit('p1', { kind: 'choose', decisionId: 'd63', optionId: 'c28/c40' }).ok)
  const saved = match.save()
  assert.equal(saved.pending?.id, 'd64')
  assert.deepEqual(saved.queue, attacks)
  assert.equal(saved.players.p1!.resources.health, 9)
  const corrupted: ParkState = JSON.parse(JSON.stringify(saved))
  corrupted.queue.pop()
  assert.throws(() => game.restoreMatch(corrupted), { code: 'invalidSnapshot' })
  const modified: ParkState = JSON.parse(JSON.stringify(saved))
  assert.equal(modified.pending?.kind, 'single')
  modified.pending.options.at(-1)!.effects = []
  assert.throws(() => game.restoreMatch(modified), { code: 'invalidSnapshot' })
  const second = { kind: 'choose', decisionId: 'd64', optionId: 'c30/c34' } as const
  const limited = new Game<ParkState>({ ...parkConfig, maxAutoSteps: 1 }).restoreMatch(saved)
  assert.deepEqual(limited.submit('p1', second), { ok: false, code: 'ruleError' })
  assert.deepEqual(limited.save(), saved)
  const resumed = game.restoreMatch(saved)
  assert.ok(resumed.submit('p1', second).ok)
  const after = resumed.save()
  assert.equal(after.players.p1!.resources.health, 5)
  assert.equal(after.turn.phaseId, 'action')
  assert.deepEqual(after.zones['p1:hand']!.cardIds, ['c1', 'c35', 'c38'])
  assert.equal(after.rng, saved.rng)
})

test('Закрытый рынок не влияет на доступные действия и представление до «Вскрытия»', () => {
  const game = new Game<ParkState>(parkConfig)
  const match = game.createMatch(scenario.initial.options)
  for (const { playerId, action } of scenario.turns[0]!.submissions) assert.ok(match.submit(playerId, action).ok)
  const changed: ParkState = JSON.parse(JSON.stringify(match.save()))
  const market = changed.zones.market!.cardIds
  assert.equal(market.at(-1), 'c5')
  const last = market.length - 1
  const top = market[last]!
  market[last] = market[0]!
  market[0] = top
  const other = game.restoreMatch(changed)
  assert.deepEqual(match.getView('p2'), other.getView('p2'))
  assert.deepEqual(match.getAvailableActions('p2'), other.getAvailableActions('p2'))
  for (const current of [match, other]) {
    assert.deepEqual(current.submit('p2', { kind: 'buy', cardId: 'c5' }), { ok: false, code: 'invalidAction' })
    assert.ok(current.submit('p2', { kind: 'useHero' }).ok)
  }
  assert.equal(match.save().players.p2!.resources.attack, 3)
  assert.equal(other.save().players.p2!.resources.attack, 2)
  assert.deepEqual(match.save().zones.banished!.cardIds, ['c5'])
  assert.deepEqual(other.save().zones.banished!.cardIds, ['c2'])
})

test('На столе есть кнопка для каждой доступной команды, включая выбор карты при «Отказе системы»', () => {
  const match = new Game(parkConfig).createMatch(scenario.initial.options)
  function checkButtons(playerId: string) {
    const offered = match.getAvailableActions(playerId)
    const markup = board(match.getView(playerId), offered)
    const buttons = Array.from(markup.matchAll(/data-action="([^"]+)" data-target="([^"]*)"/g),
      ([, kind, id]) => [kind, id])
    const expected = offered.map(a => [a.kind, target(a)])
    assert.deepEqual(buttons.sort(), expected.sort())
  }
  for (const turn of scenario.turns) {
    for (const { playerId, action } of turn.submissions) {
      checkButtons(playerId)
      assert.ok(match.submit(playerId, action).ok)
    }
  }
  assert.ok(match.outcome)
  checkButtons('p1')
})
