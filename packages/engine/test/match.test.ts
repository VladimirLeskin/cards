import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as engine from '@deckforge/engine'
import { Game, GameError, isAction, playerIdForSeat, type GameConfig, type MatchState, type Position } from '@deckforge/engine'
import { durakConfig, type DurakMatchState } from './fixtures/durak.js'
import { parkConfig } from './fixtures/park.js'

const options = { seed: 1, players: [{ name: 'Аня' }, { name: 'Боря' }] }
const code = (name: GameError['code']) => (e: unknown) => e instanceof GameError && e.code === name

test('the public package has exactly four runtime exports and Game can be subclassed', () => {
  assert.deepEqual(Object.keys(engine).sort(), ['Game', 'GameError', 'isAction', 'playerIdForSeat'])
  class Durak extends Game<DurakMatchState> {
    constructor() { super(durakConfig) }
  }
  assert.equal(new Durak().name, durakConfig.name)
  assert.equal(playerIdForSeat(0), 'p1')
  assert.throws(() => playerIdForSeat(-1), code('invalidOptions'))
})

test('invalid catalogs, reserved names, broken abilities and invalid limits fail at construction', () => {
  for (const patch of [
    { name: '' }, { maxAutoSteps: 0 }, { shuffleMode: 'biased' }, { playerCount: { min: 2, max: 1 } },
    { actions: { choose: durakConfig.actions.take } },
    { effectHandlers: { draw: {} } }, { events: { cardMoved: {} } },
    { phases: { key: { id: 'mismatch', name: 'bad' } } },
    { cards: { bad: { id: 'bad', name: 'bad', tags: [], data: {}, text: '',
      abilities: [{ id: 't', kind: 'triggered', on: 'resourceChanged', scope: 'eventCard', effects: [] }] } } },
  ]) assert.throws(() => new Game({ ...durakConfig, ...patch } as GameConfig<DurakMatchState>), code('invalidConfig'))
})

test('setup and queued shuffles use the same mode and keep the original sequence by default', () => {
  function run(atSetup: boolean, shuffleMode?: GameConfig['shuffleMode']) {
    const game = new Game<MatchState>({
      name: 'Shuffle', playerCount: { min: 1, max: 1 }, phases: {}, resources: {}, actions: {},
      cards: { tile: { id: 'tile', name: 'Tile', tags: [], data: {}, text: '', abilities: [] } },
      ...(shuffleMode ? { shuffleMode } : {}),
      setup(ctx) {
        const ids = Array.from({ length: 54 }, () => ctx.nextCardId())
        const cards = Object.fromEntries(ids.map(id => [id, { id, definitionId: 'tile', counters: {} }]))
        return {
          players: { p1: { id: 'p1', name: 'A', resources: {} } }, order: ['p1'], cards,
          zones: { deck: { id: 'deck', kind: 'deck', cardIds: atSetup ? ctx.shuffle(ids) : ids } },
          turn: { number: 1, playerIds: ['p1'] }, queue: atSetup ? [] : [{ kind: 'shuffle', zoneId: 'deck' }],
        }
      },
      view: (s, viewerId) => ({ viewerId, turn: s.turn, outcome: null, decision: null, zones: {}, players: [], history: [] }),
      outcome: () => null, advance: () => null, validateState: (s): s is Position<MatchState> => !!s,
    })
    const s = game.createMatch({ seed: 209858, players: [{ name: 'A' }] }).save()
    return { rng: s.rng, order: s.zones.deck!.cardIds }
  }
  const scaled = run(true), uniform = run(true, 'uniform')
  assert.deepEqual(run(false), scaled)
  assert.deepEqual(run(false, 'scaled'), scaled)
  assert.deepEqual(run(false, 'uniform'), uniform)
  assert.equal(scaled.rng, 127993133)
  assert.equal(uniform.rng, 127993133)
  assert.equal(scaled.order[7], 'c50')
  assert.equal(uniform.order[7], 'c33')
})

test('static ability effects are checked before their first activation', () => {
  const cards = { bad: { id: 'bad', name: 'bad', tags: [], data: {}, text: '',
    abilities: [{ id: 'a', kind: 'activated', scope: { zoneKinds: ['hand'] }, effects: [{ kind: 'draw' }] }] } }
  assert.throws(() => new Game<DurakMatchState>({ ...durakConfig, cards: cards as never }),
    { code: 'invalidConfig', path: ['cards', 'bad', 'abilities', 0, 'effects', 0, 'fromZoneId'] })
})

test('seats are checked before setup and the failing input path is retained', () => {
  let calls = 0
  const game = new Game({ ...parkConfig, setup(ctx) { calls++; return parkConfig.setup(ctx) } })
  assert.throws(() => game.createMatch({ seed: 1, players: [{ name: 'A' }, { name: 'B', heroId: 'missing' as never }] }),
    { code: 'invalidOptions', path: ['players', 1, 'heroId'] })
  assert.throws(() => game.createMatch({ ...options, players: [{ name: 'A', id: 'p2' } as { name: string }] }),
    { code: 'invalidOptions', path: ['players', 0, 'id'] })
  assert.throws(() => game.createMatch({ ...options, seed: NaN }), code('invalidOptions'))
  assert.equal(calls, 0)
})

test('command validation and submit do not enumerate candidates and reject extra input fields', () => {
  const attack = durakConfig.actions.attack
  const game = new Game<DurakMatchState>({ ...durakConfig, actions: {
    ...durakConfig.actions, attack: { ...attack, candidates() { throw Error('enumeration') } },
  } })
  const m = game.createMatch(options)
  const p = m.save().turn.playerIds[0]!
  const action = { kind: 'attack', cardId: m.save().zones['hand:' + p]!.cardIds[0]! } as const
  assert.ok(isAction(durakConfig, action))
  for (const bad of [{ ...action, playerId: p }, { ...action, extra: true }, { kind: 'constructor' },
    { kind: 'choose', decisionId: 'd1', optionId: 'a', key: 'secret' }, null]) {
    assert.equal(isAction(durakConfig, bad), false)
    assert.deepEqual(m.submit(p, bad as never), { ok: false, code: 'invalidAction' })
  }
  assert.throws(() => m.getAvailableActions(p), code('ruleError'))
  assert.deepEqual(m.submit(p, action), { ok: true })
  assert.throws(() => m.getAvailableActions('missing'), code('invalidPlayer'))
  assert.throws(() => m.getView('missing'), code('invalidPlayer'))
})

test('rules receive isolated state and a failed rule cannot alter the live position', () => {
  const cfg: GameConfig<DurakMatchState> = { ...durakConfig, actions: {
    ...durakConfig.actions,
    attack: { ...durakConfig.actions.attack, plan(s) {
      Reflect.set(s.players.p1!, 'name', 'intruder')
      throw Error('bad rule')
    } },
  } }
  const game = new Game(cfg)
  cfg.actions.attack.plan = durakConfig.actions.attack.plan
  const m = game.createMatch(options)
  const before = m.save(), p = before.turn.playerIds[0]!
  assert.deepEqual(m.submit(p, m.getAvailableActions(p)[0]!), { ok: false, code: 'ruleError' })
  assert.deepEqual(m.save(), before)
})

test('restore rejects non-JSON data and invalid references without invoking the simulation', () => {
  const saved = new Game(durakConfig).createMatch(options).save()
  const fail = (): never => { throw Error('unexpected rule call') }
  const game = new Game<DurakMatchState>({ ...durakConfig, setup: fail, advance: fail, outcome: fail })
  assert.deepEqual(game.restoreMatch(saved).save(), saved)
  const cycle: Record<string, unknown> = {}
  cycle.self = cycle
  for (const extra of [cycle, undefined, () => {}, NaN, 1n, new Date(), new Map(), new Array(2), Symbol()]) {
    assert.throws(() => game.restoreMatch({ ...saved, extra }), code('invalidSnapshot'))
  }
  for (const patch of [
    { nextId: 1 }, { rng: -1 }, { order: ['p1', 'p1'] },
    { history: [{ kind: 'unknown' }] }, { history: [{ kind: 'cardDrawn' }] },
    { dice: { d: { id: 'd', faces: [1, 2], faceIndex: 2 } } },
    { tokens: { t: { supply: 0, holders: { missing: 1 } } } },
    { counters: { invalid: Infinity } }, { outcome: { kind: 'victory', reason: 'end', winnerIds: ['missing'] } },
  ]) assert.throws(() => game.restoreMatch({ ...saved, ...patch }), code('invalidSnapshot'))
})

test('a minimal game needs no cards, phases, actions, or custom handlers', () => {
  let nextCardId: (() => string) | undefined
  const config: GameConfig = {
    name: 'Minimal', playerCount: { min: 1, max: 1 }, cards: {}, phases: {}, resources: {}, actions: {},
    setup(ctx) {
      nextCardId = ctx.nextCardId
      const { id, name } = ctx.seats[0]!
      return {
        players: { [id]: { id, name, resources: {} } }, order: [id], zones: {}, cards: {},
        turn: { number: 1, playerIds: [id] },
      }
    },
    view: (s, viewerId) => ({ viewerId, turn: s.turn, outcome: null, decision: null, zones: {}, players: [], history: [] }),
    outcome: () => null, advance: () => null, validateState: (s): s is Position<MatchState> => !!s,
  }
  const game = new Game(config)
  const match = game.createMatch({ seed: 0, players: [{ name: 'A' }] })
  assert.deepEqual(match.getAvailableActions('p1'), [])
  assert.throws(() => nextCardId!())
  assert.deepEqual(game.restoreMatch(match.save()).save(), match.save())
})
