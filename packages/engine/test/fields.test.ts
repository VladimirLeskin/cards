import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game, type Changes, type Check, type GameConfig, type MatchState, type MatchView, type Position } from '@deckforge/engine'

type Board = { route: number[] }
type Place = { kind: 'place' }
type Extend = { kind: 'extend' }
type Table = MatchState<Extend, {
  action: Place; event: never; view: MatchView; cardData: object; mutable: 'park' | 'score'
}> & { park: Board; score: number; readonly season: string }

const options = { seed: 145, players: [{ name: 'Аня' }] }
const place = { kind: 'place' } as const
const increment = { kind: 'changeCounter', key: 'placed', delta: 1 } as const
const validBoard: Check<Board> = (value, issue): value is Board => {
  if (!value || typeof value !== 'object' || !('route' in value)) return issue()
  return Array.isArray(value.route) && value.route.every(Number.isSafeInteger) || issue('route')
}

function config(): GameConfig<Table> {
  return {
    name: 'Парк', cards: {}, resources: {}, phases: {}, playerCount: { min: 1, max: 1 },
    mutableFields: {
      park: validBoard,
      score: (value): value is number => Number.isSafeInteger(value),
    },
    setup(ctx) {
      const { id, name } = ctx.seats[0]!
      ctx.shuffle([1, 2, 3])
      return {
        players: { [id]: { id, name, resources: {} } }, order: [id], turn: { number: 1, playerIds: [id] },
        cards: {}, zones: {}, counters: {}, park: { route: [ctx.seed] }, season: 'summer', score: 0,
      }
    },
    actions: {
      place: {
        validate: (v): v is Place => !!v && typeof v === 'object' && 'kind' in v && v.kind === 'place',
        candidates: () => [place], allowed: () => true,
        plan: () => ({ effects: [{ kind: 'extend' }] }),
      },
    },
    effectHandlers: {
      extend: {
        validate: (v): v is Extend => !!v && typeof v === 'object' && 'kind' in v && v.kind === 'extend',
        resolve: ({ state }) => ({
          changes: [increment], fields: { park: { route: [...state.park.route, 10] }, score: state.score + 1 },
        }),
      },
    },
    advance: () => null,
    outcome: () => null,
    view: (s, viewerId) => ({
      viewerId, players: Object.values(s.players), turn: s.turn, outcome: s.outcome, zones: {}, history: [], decision: null,
    }),
    validateState: (s, issue): s is Position<Table> => s.season === 'summer' || issue('season'),
  }
}

test('setup receives the original seed and replacement fields commit together with built-in changes', () => {
  const cfg = config()
  cfg.outcome = s => {
    // Even intermediate observations must never see the counter move alone.
    assert.equal(s.counters?.placed ?? 0, s.score)
    assert.equal(s.park.route.length, s.score + 1)
    return null
  }
  const game = new Game(cfg)
  const match = game.createMatch(options)
  const initial = match.save()
  assert.deepEqual(initial.park.route, [options.seed])
  assert.notEqual(initial.rng, options.seed)
  assert.deepEqual(match.submit('p1', place), { ok: true })
  const saved = match.save()
  assert.deepEqual(saved.park.route, [options.seed, 10])
  assert.equal(saved.score, 1)
  assert.equal(saved.season, 'summer')
  assert.equal(saved.counters?.placed, 1)
  assert.deepEqual(saved.history.map(e => e.kind), ['counterChanged'])
  const restored = game.restoreMatch(JSON.parse(JSON.stringify(saved)))
  assert.deepEqual(restored.save(), saved)
  assert.deepEqual(restored.submit('p1', place), { ok: true })
  assert.equal(restored.save().score, 2)
  assert.deepEqual(match.save(), saved)
  assert.deepEqual(game.createMatch(options).save(), initial)
})

test('setup and restore validate required fields even when validateState only checks the fixed extension', () => {
  const cfg = config()
  const setup = cfg.setup
  const game = new Game(cfg)
  const saved = game.createMatch(options).save()
  assert.throws(() => game.restoreMatch({ ...saved, park: { route: [false] } }),
    { code: 'invalidSnapshot', path: ['park', 'route'] })
  const { score: _, ...missing } = saved
  assert.throws(() => game.restoreMatch(missing), { code: 'invalidSnapshot', path: ['score'] })
  cfg.setup = ctx => ({ ...setup(ctx), park: { route: [1.5] } })
  assert.throws(() => new Game(cfg).createMatch(options), { code: 'ruleError', path: ['park', 'route'] })
  cfg.setup = ctx => {
    const data = setup(ctx)
    Reflect.deleteProperty(data, 'park')
    return data
  }
  assert.throws(() => new Game(cfg).createMatch(options), { code: 'ruleError', path: ['park'] })
})

const protectedKeys = [
  'players', 'order', 'cards', 'zones', 'turn', 'pending', 'queue', 'outcome', 'rng', 'nextId',
  'history', 'tokens', 'dice', 'counters', '__proto__', 'prototype', 'constructor', 'hasOwnProperty', 'toString',
]

test('mutable field registration rejects reserved names, non-checks and inherited checks', () => {
  for (const key of [...protectedKeys, ' ']) {
    const cfg = config()
    cfg.mutableFields = { ...cfg.mutableFields, [key]: validBoard }
    assert.throws(() => new Game(cfg), { code: 'invalidConfig', path: ['mutableFields', key] })
  }
  for (const invalid of [null, [], {}, { park: 1 }, Object.create({ park: validBoard })]) {
    const cfg = config()
    cfg.mutableFields = invalid
    assert.throws(() => new Game(cfg), { code: 'invalidConfig' })
  }
})

test('invalid, unregistered or inherited replacements roll back every change in the submission', () => {
  for (const fields of [
    ...[...protectedKeys, 'season', 'unknown'].map(key => ({ [key]: 1 })),
    Object.create({ park: { route: [2] } }), null, [], { park: { route: [false] } },
    { park: { route: [2] }, score: 'bad' }, { score: Infinity }, { score: undefined },
  ]) {
    const cfg = config()
    cfg.effectHandlers.extend.resolve = () => ({ changes: [increment], fields } as Changes<Table>)
    const match = new Game(cfg).createMatch(options)
    const before = match.save()
    assert.deepEqual(match.submit('p1', place), { ok: false, code: 'ruleError' })
    assert.deepEqual(match.save(), before)
  }
})

test('validators receive frozen copies and partial replacements cannot retain mutable aliases', () => {
  const cfg = config()
  const other = { route: [11, 12] }
  cfg.mutableFields.park = (v, issue): v is Board =>
    validBoard(v, issue) && Object.isFrozen(v.route) && Object.isFrozen(v)
  cfg.effectHandlers.extend.resolve = () => ({ changes: [], fields: { park: other } })
  const match = new Game(cfg).createMatch(options)
  assert.deepEqual(match.submit('p1', place), { ok: true })
  other.route.push(13)
  assert.deepEqual(match.save().park, { route: [11, 12] })
  assert.equal(match.save().score, 0)
})

test('field changes count toward the same execution budget and late failures roll back the board', () => {
  const cfg = config()
  cfg.maxAutoSteps = 3 // handler, built-in counter, two replacements require four steps
  const match = new Game(cfg).createMatch(options)
  const before = match.save()
  assert.deepEqual(match.submit('p1', place), { ok: false, code: 'ruleError' })
  assert.deepEqual(match.save(), before)
  cfg.maxAutoSteps = 4
  cfg.advance = s => {
    if (s.score) throw Error('failed after placement')
    return null
  }
  const second = new Game(cfg).createMatch(options)
  assert.deepEqual(second.submit('p1', place), { ok: false, code: 'ruleError' })
  assert.deepEqual(second.save(), before)
})
