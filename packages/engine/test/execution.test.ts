import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game, GameError, type GameConfig, type MatchState, type MatchView, type Position } from '@deckforge/engine'

type Duel = { kind: 'duel' }
type Begin = { kind: 'begin' }
type State = MatchState<Duel, { action: Begin; event: never; view: MatchView; cardData: object }>
const options = { seed: 33, players: [{ name: 'Аня' }, { name: 'Боря' }] }
const increment = { kind: 'changeCounter', key: 'points', delta: 1 } as const
const begin = { kind: 'begin' } as const
const invalid = { ok: false, code: 'invalidAction' }
const error = { ok: false, code: 'ruleError' }
const choose = (optionId: string) => ({ kind: 'choose', decisionId: 'd1', optionId } as const)

function config(): GameConfig<State> {
  return {
    name: 'Дуэль', playerCount: { min: 2, max: 2 }, resources: {}, phases: {}, cards: {},
    setup({ seats }) {
      return {
        players: Object.fromEntries(seats.map(({ id, name }) => [id, { id, name, resources: {} }])),
        turn: { number: 1, playerIds: [] }, zones: {}, cards: {}, counters: {},
        order: seats.map(s => s.id), dice: { d: { id: 'd', faces: [1, 2, 3], faceIndex: null } },
      }
    },
    actions: {
      begin: {
        validate: (v): v is Begin => !!v && typeof v === 'object' && 'kind' in v
          && v.kind === 'begin' && Object.keys(v).length === 1,
        candidates: () => [begin],
        allowed: (_, p) => p === 'p1',
        plan: () => ({ effects: [{ kind: 'duel' }, increment] }),
      },
    },
    effectHandlers: {
      duel: {
        validate: (v): v is Duel => !!v && typeof v === 'object' && 'kind' in v
          && v.kind === 'duel' && Object.keys(v).length === 1,
        resolve: ({ state }) => ({ decision: {
          kind: 'joint', requests: state.order.map(playerId => ({
            playerId, prompt: 'Сторона',
            options: [{ id: 'a', key: 'left', label: 'Лево' }, { id: 'b', key: 'right', label: 'Право' }],
          })),
        } }),
        complete(_, source, answers) {
          assert.deepEqual(source, { kind: 'duel' })
          assert.deepEqual(answers, [{ playerId: 'p1', key: 'left' }, { playerId: 'p2', key: 'right' }])
          return { changes: [{ ...increment, delta: 10 }] }
        },
      },
    },
    validateState: (s): s is Position<State> => !!s.counters,
    advance: () => null,
    outcome: s => s.counters?.points === 11 ? { kind: 'draw', reason: 'done' } : null,
    view(s, viewerId) {
      const d = s.pending
      const request = d?.kind === 'joint' && d.requests.find(r => r.playerId === viewerId && r.answerId === null)
      return {
        viewerId, turn: s.turn, players: Object.values(s.players), outcome: s.outcome, zones: {}, history: [],
        decision: d && request ? { status: 'choose', prompt: request.prompt, decisionId: d.id,
          options: request.options.map(({ id, label }) => ({ id, label })) } : d && { status: 'waiting' },
      }
    },
  }
}

test('joint responses survive a pause, resolve in seat order once and resume the queue', () => {
  const game = new Game(config())
  const match = game.createMatch(options)
  assert.deepEqual(match.submit('p1', begin), { ok: true })
  const other = game.restoreMatch(match.save())
  assert.deepEqual(match.getAvailableActions('p2'), [choose('a'), choose('b')])
  assert.deepEqual(match.submit('p1', begin), invalid)
  assert.deepEqual(match.submit('p1', { ...choose('a'), decisionId: 'd2' }), invalid)
  assert.deepEqual(match.submit('p1', choose('a')), { ok: true })
  assert.deepEqual(match.getAvailableActions('p1'), [])
  assert.deepEqual(match.getView('p1').decision, { status: 'waiting' })
  assert.doesNotMatch(JSON.stringify(match.getView('p2')), /left|answerId|points/)
  assert.deepEqual(match.submit('p1', choose('a')), invalid)
  assert.deepEqual(match.save().history, [])
  const loaded = game.restoreMatch(JSON.parse(JSON.stringify(match.save())))
  assert.deepEqual(loaded.submit('p2', choose('b')), { ok: true })
  assert.deepEqual(other.submit('p2', choose('b')), { ok: true })
  assert.deepEqual(other.submit('p1', choose('a')), { ok: true })
  assert.deepEqual(loaded.save(), other.save())
  assert.deepEqual(loaded.save().history.map(f => 'after' in f && f.after), [10, 11])
  assert.deepEqual(loaded.outcome, { kind: 'draw', reason: 'done' })
  assert.deepEqual(loaded.getAvailableActions('p2'), [])
  assert.deepEqual(loaded.submit('p1', begin), { ok: false, code: 'matchFinished' })
})

test('corrupt requests, answers, source and remaining operations are rejected at restore', () => {
  const game = new Game(config())
  const match = game.createMatch(options)
  match.submit('p1', begin)
  match.submit('p1', choose('a'))
  const saved = match.save(), d = saved.pending
  assert.ok(d?.kind === 'joint')
  const [a, b] = d.requests
  for (const patch of [
    { requests: [a, a] }, { requests: [a, { ...b, answerId: 'b' }] },
    { requests: [{ ...a, answerId: 'x' }, b] }, { requests: [a, { ...b, options: [] }] },
    { source: { kind: 'rollDice', diceId: 'd' } }, { source: { kind: 'unknown' } },
  ]) assert.throws(() => game.restoreMatch({ ...saved, pending: { ...d, ...patch } }), { code: 'invalidSnapshot' })
  assert.throws(() => game.restoreMatch({ ...saved, queue: [{ kind: 'rollDice', diceId: 'x' }] }),
    { code: 'invalidSnapshot', path: ['queue', 0, 'diceId'] })
  assert.throws(() => game.restoreMatch({ ...saved, pending: null }), { code: 'invalidSnapshot' })
  assert.deepEqual(match.save(), saved)
})

test('failed complete rolls back random state, history and only the last answer', () => {
  const cfg = config()
  cfg.effectHandlers.duel.complete = () => ({ changes: [
    { kind: 'rollDice', diceId: 'd' }, increment, { kind: 'rollDice', diceId: 'missing' },
  ] })
  const match = new Game(cfg).createMatch(options)
  match.submit('p1', begin)
  match.submit('p1', choose('a'))
  const before = match.save()
  assert.deepEqual(match.submit('p2', choose('b')), error)
  assert.deepEqual(match.save(), before)
  assert.deepEqual(match.getAvailableActions('p1'), [])
  assert.deepEqual(match.getAvailableActions('p2'), [choose('a'), choose('b')])
})

test('the last response has a fresh budget covering complete, each change and the remaining queue', () => {
  for (const maxAutoSteps of [2, 3]) {
    const match = new Game<State>({ ...config(), maxAutoSteps }).createMatch(options)
    match.submit('p1', begin)
    match.submit('p1', choose('a'))
    const saved = match.save()
    assert.deepEqual(match.submit('p2', choose('b')), maxAutoSteps === 3 ? { ok: true } : error)
    if (maxAutoSteps === 2) assert.deepEqual(match.save(), saved)
  }
})

test('turn changes, advance and standalone effects cost one step each, final checks cost none', () => {
  for (const maxAutoSteps of [2, 3]) {
    const cfg = config()
    cfg.maxAutoSteps = maxAutoSteps
    cfg.actions.begin.plan = () => ({ turn: { number: 2, playerIds: ['p2'] }, effects: [increment] })
    cfg.advance = s => s.turn.number === 2 ? { turn: { number: 3, playerIds: ['p1'] }, effects: [] } : null
    cfg.outcome = s => s.turn.number === 3 ? { kind: 'defeat', reason: 'end' } : null
    const match = new Game(cfg).createMatch(options)
    const saved = match.save()
    assert.deepEqual(match.submit('p1', begin), maxAutoSteps === 3 ? { ok: true } : error)
    if (maxAutoSteps === 2) assert.deepEqual(match.save(), saved)
    else assert.equal(match.outcome?.reason, 'end')
  }
})

test('a command cannot return a plan without a transition or any effects', () => {
  const cfg = config()
  cfg.actions.begin.plan = () => ({ effects: [] })
  const match = new Game(cfg).createMatch(options)
  const before = match.save()
  assert.deepEqual(match.submit('p1', begin), error)
  assert.deepEqual(match.save(), before)
})

test('advance cannot loop indefinitely or issue a plan with no transition or work', () => {
  const cfg = config()
  cfg.maxAutoSteps = 3
  for (const advance of [() => ({ effects: [] }), () => ({ turn: { number: 1, playerIds: [] }, effects: [] })]) {
    assert.throws(() => new Game<State>({ ...cfg, advance }).createMatch(options),
      e => e instanceof GameError && e.code === 'ruleError')
  }
})

test('an immediate outcome discards the tail before another operation or advance', () => {
  const cfg = config()
  cfg.actions.begin.plan = () => ({ effects: [increment, increment] })
  cfg.outcome = s => s.counters?.points === 1 ? { kind: 'draw', reason: 'stop' } : null
  const match = new Game(cfg).createMatch(options)
  assert.deepEqual(match.submit('p1', begin), { ok: true })
  assert.equal(match.save().history.length, 1)
  assert.deepEqual(match.save().queue, [])
  assert.equal(match.outcome?.reason, 'stop')
})
