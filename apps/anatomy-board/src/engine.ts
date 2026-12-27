import {
  Game, GameError, type CardInstance, type Dice, type GameConfig, type Initial, type Plan, type SetupContext, type Zone,
} from '@deckforge/engine'
import { heroes, plans, reactions, tiles } from './catalog.js'
import { definitions } from './abilities.js'
import { actions } from './actions.js'
import { answer, exchange, question } from './decisions.js'
import {
  ask, cell, change, contents, finish, hand, initiative, log, natural, owner, read, record, seat, set, shot, text, zone,
  type Effect, type Event, type ParkState, type S, type Seat, type Step,
} from './model.js'
import { begin, build, close, kill, shift, take } from './operations.js'
import { finalPrompt, result, type Choice, type Task } from './rules.js'
import { publicTable } from './view.js'

function setup({ seats, nextCardId, shuffle }: SetupContext<ParkState>, advanced: boolean): Initial<ParkState> {
  const order = seats.map(x => x.id)
  if (new Set(seats.map(x => x.input.hero)).size !== seats.length) throw new GameError('invalidOptions', ['players'])
  const cards: Record<string, CardInstance> = {}, zones: Record<string, Zone> = {}, dice: Record<string, Dice> = {}
  function add(id: string, ids: string[] = [], kind = id, ownerId?: string) {
    const own = ownerId ? { ownerId } : {}
    const cardIds = ids.map(definitionId => {
      const key = nextCardId()
      cards[key] = { id: key, definitionId, counters: {}, ...own }
      return key
    })
    zones[id] = { id, kind, cardIds, ...own }
    return cardIds
  }
  const deck = shuffle(Object.keys(tiles).filter(id => id !== 'entrance'))
  const heart = (id: string) => reactions[id]!.kind === 'heart'
  const upper = shuffle(Object.keys(reactions).filter(id => !heart(id)))
  const lower = shuffle([...upper.splice(0, Math.floor(upper.length / 2)), ...Object.keys(reactions).filter(heart)])
  const first = lower.indexOf('heart1'), second = lower.indexOf('heart2')
  lower[Math.max(first, second)] = 'heart1'
  lower[Math.min(first, second)] = 'heart2'
  const objectives = advanced ? shuffle(Object.keys(plans)) : []
  const start = add('board', ['entrance'])[0]!
  for (const { id, input } of seats) {
    add(id + ':hero', [input.hero], 'hero', id)
    add(id + ':hand', deck.splice(-3).reverse(), 'hand', id)
    add(id + ':plan', advanced ? [objectives.pop()!] : [], 'plan', id)
  }
  add('plans', objectives)
  add('deck', deck)
  add('reactions', [...lower, ...upper])
  for (const z of ['discard', 'washed', 'reaction', 'spent', 'diseases', 'effects']) add(z)
  for (const id of [...order.map(p => 'first:' + p), 'shot:0', 'shot:1', 'shot:2']) {
    dice[id] = { id, faces: [1, 2, 3, 4, 5, 6], faceIndex: null }
  }
  return {
    advanced, cards, zones, dice, order, turn: { number: 1, playerIds: [], phaseId: 'initiative' },
    players: Object.fromEntries(seats.map(({ id, name }) => [id, { id, name, resources: { points: 0 } }])),
    counters: { usePower: 1, support: 0, bonusTurn: 0, extra: 0, heartTurn: 0, recycled: 0, rollCount: 0 },
    placements: { '0,0': { cardId: start } }, positions: order.map(() => '0,0'), shifted: [], infections: {},
    queue: rollInitiative(order),
  }
}

const rollInitiative = (order: readonly string[]): Step[] => order.map(p => ({ kind: 'rollDice', diceId: 'first:' + p }))

function start(s: S, p: string, number: number): Plan<ParkState> {
  const cell = s.positions[s.order.indexOf(p)]!
  const losses = Math.min(zone(s, p + ':hand').length, Object.values(s.infections).filter(c => c === cell).length)
  const effects: Step[] = [{ kind: 'begin' }]
  if (losses) effects.push(ask({ kind: 'discard', phase: 'start', count: losses }))
  return { turn: { playerIds: [p], number, phaseId: 'move' }, effects }
}

function advance(s: S): Plan<ParkState> | null {
  switch (s.turn.phaseId) {
    case 'initiative': {
      const rolls = initiative(s), best = Math.max(...rolls)
      if (rolls.indexOf(best) !== rolls.lastIndexOf(best)) return { effects: rollInitiative(s.order) }
      return start(s, s.order[rolls.indexOf(best)]!, 1)
    }
    case 'finish': {
      const excess = zone(s, hand(s)).length - 5
      if (excess > 0) return { effects: [ask({ kind: 'discard', phase: 'discard', count: excess })] }
      return { turn: { ...s.turn, phaseId: 'next' }, effects: [{ kind: 'close' }] }
    }
    case 'next': {
      if (s.counters.bonusTurn) return start(s, owner(s), s.turn.number + 1)
      for (let n = 1; n <= s.order.length; n++) {
        const i = (seat(s) + n) % s.order.length, p = s.order[i]!
        if (s.positions[i] !== null && (!s.counters.heartTurn || s.counters['left:' + p]! > 0))
          return start(s, p, s.turn.number + 1)
      }
      throw Error('Нет участника для следующего хода')
    }
    default: return null
  }
}

function check<K extends Effect['kind']>(kind: K, valid: (v: Record<string, unknown>) => boolean = () => true) {
  return (v: unknown): v is Effect & { kind: K } => record(v) && v.kind === kind && valid(v)
}
const effectHandlers: GameConfig<ParkState>['effectHandlers'] = {
  begin: { validate: check('begin'), resolve: ({ state }) => begin(state) },
  close: { validate: check('close'), resolve: ({ state }) => close(state) },
  exchange,
  toggle: { validate: check('toggle'), resolve: ({ state }) =>
    ({ changes: [set(state, 'usePower', Number(!state.counters.usePower))] }) },
  firstHeart: {
    validate: check('firstHeart'),
    resolve({ state: s }) {
      if (s.counters.heartTurn) return { changes: [], events: [finish('secondHeart')] }
      return { changes: [change('heartTurn', s.turn.number),
        ...s.order.map((p, i) => change('left:' + p, s.positions[i] === null ? 0 : 2))] }
    },
  },
  moveHero: {
    validate: check('moveHero', v => natural(v.seat) && (cell(v.cell) || v.cell === null) && text(v.label)),
    resolve({ state: s }, e) {
      const positions = [...s.positions]
      positions[e.seat] = e.cell
      return { changes: [], fields: { positions }, events: [log(e.label)] }
    },
  },
  shift: { validate: check('shift', v => cell(v.from) && cell(v.cell) && text(v.label)),
    resolve: ({ state }, e) => shift(state, e.from, e.cell, e.label) },
  build: { validate: check('build', v => text(v.cardId) && cell(v.cell) && (!('focusId' in v) || text(v.focusId))),
    resolve: ({ state }, e) => build(state, e) },
  shoot: {
    validate: check('shoot', v => text(v.cardId) && natural(v.count) && v.count > 0 && v.count <= 3),
    resolve({ state }, { cardId, count }) {
      const roll = shot(state, count)
      return { changes: [set(state, 'rollCount', count)], events: [
        log('Бросок · ' + roll.join(', ') + (roll.includes(6) ? ' · попадание' : ' · промах')),
        { kind: 'shot', cardId, roll },
      ] }
    },
  },
  kill: { validate: check('kill', v => text(v.cardId)), resolve: ({ state }, e) => kill(state, e.cardId) },
  take: { validate: check('take', v => !('cell' in v) || cell(v.cell)), resolve: ({ state }, e) => take(state, e.cell) },
  announceDraw: { validate: check('announceDraw', v => v.count === 2 || v.count === 3),
    resolve: ({ state }, e) => ({ changes: [], events: [log(state.players[owner(state)]!.name + ' берёт ' + e.count + ' квадрата')] }) },
  ask: { validate: check('ask', v => record(v.task) && text(v.task.kind)),
    resolve: ({ state }, e) => question(state, e.task as Task) },
  answer: { validate: check('answer', v => record(v.task) && text(v.task.kind) && record(v.choice) && text(v.choice.kind)),
    resolve: ({ state }, e) => answer(state, e.task as Task, e.choice as Choice) },
}

function fact<K extends Event['kind']>(kind: K, valid: (v: Record<string, unknown>) => boolean = () => true) {
  return { validate: (v: unknown): v is Event & { kind: K } => record(v) && v.kind === kind && valid(v),
    view: () => null }
}

function valid(s: S, advanced: boolean) {
  if (s.advanced !== advanced || !s.counters || !s.dice || s.turn.playerIds.length !== 1 ||
    s.positions.length !== s.order.length || s.order.length !== Object.keys(s.players).length) return false
  const squares = new Set(Object.values(s.placements).map(p => p.cardId))
  if (squares.size !== Object.keys(s.placements).length || squares.size !== zone(s, 'board').length ||
    !zone(s, 'board').every(id => squares.has(id)) || zone(s, 'diseases').length !== Object.keys(s.infections).length ||
    !zone(s, 'diseases').every(id => !!s.infections[id]) || !contents(s, 'board').includes('entrance')) return false
  if (Object.values(s.zones).reduce((n, z) => n + z.cardIds.length, 0) !== Object.keys(s.cards).length) return false
  return s.order.every(p => natural(s.players[p]!.resources.points) &&
    zone(s, p + ':hero').length === 1 && zone(s, p + ':plan').length === Number(advanced) &&
    zone(s, p + ':hand').every(id => s.cards[id]!.ownerId === p))
}

export function game(advanced: boolean) {
  if (typeof advanced !== 'boolean') throw new GameError('invalidOptions', ['advanced'])
  return new Game<ParkState>({
    name: 'Анатомический парк', playerCount: { min: 2, max: 4 }, shuffleMode: 'uniform',
    resources: { points: { id: 'points', name: 'Победные очки' } }, cards: definitions(),
    phases: {
      initiative: { id: 'initiative', name: 'Первый ход' }, move: { id: 'move', name: 'Перемещение' },
      action: { id: 'action', name: 'Действие' }, finish: { id: 'finish', name: 'Лимит руки' },
      next: { id: 'next', name: 'Передача хода' },
    },
    mutableFields: {
      placements: (v): v is ParkState['placements'] => record(v) && Object.entries(v).every(([key, p]) =>
        cell(key) && record(p) && text(p.cardId) && (!('hidden' in p) || typeof p.hidden === 'boolean') &&
        (!('owner' in p) || natural(p.owner))),
      positions: (v): v is ParkState['positions'] => Array.isArray(v) && v.every(p => p === null || cell(p)),
      infections: (v): v is ParkState['infections'] => record(v) && Object.values(v).every(cell),
      shifted: (v): v is string[] => Array.isArray(v) && v.every(text),
    },
    validateSeat: (v): v is Seat => record(v) && text(v.hero) && Object.hasOwn(heroes, v.hero) &&
      v.name === heroes[v.hero]!.name && Object.keys(v).length === 2,
    setup: ctx => setup(ctx, advanced),
    actions, effectHandlers, advance, view: publicTable,
    orderAbilities: (_, __, refs) => [...refs].sort((a, b) => Number(b.abilityId === 'bloom') - Number(a.abilityId === 'bloom')),
    events: {
      log: fact('log', v => text(v.text)), deckRecycled: fact('deckRecycled'),
      tileBuilt: fact('tileBuilt', v => text(v.cardId) && cell(v.cell)),
      trackPlaced: fact('trackPlaced', v => text(v.cardId) && cell(v.cell)),
      resolved: fact('resolved', v => text(v.cardId)), defeated: fact('defeated', v => text(v.cardId)),
      shot: fact('shot', v => text(v.cardId) && Array.isArray(v.roll) && v.roll.every(n => natural(n) && n <= 6)),
      finished: fact('finished', v => text(v.reason) && Object.hasOwn(finalPrompt, v.reason)),
    },
    outcome(s) {
      const end = s.history.at(-1)
      if (end?.kind !== 'finished') return null
      const { winners } = result(read(s), end.reason)
      const [first, ...others] = winners.map(i => s.order[i]!)
      return first ? { kind: 'victory', reason: end.reason, winnerIds: [first, ...others] } : { kind: 'draw', reason: end.reason }
    },
    validateState: (s, issue): s is S => valid(s as S, advanced) || issue('position'),
  })
}
