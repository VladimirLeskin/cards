import {
  Game, GameError, type CardInstance, type GameConfig, type Initial, type SetupContext, type Zone,
} from '@deckforge/engine'
import { cards, darkDeck, heroes, locations, marketDeck, villainDeck, villains } from './catalog.js'
import { definitions, orderAbilities } from './abilities.js'
import { effectHandlers } from './effects.js'
import {
  active, change, check, counter, definition, difficultyLevel, drawOne, full, hero, heroOf, market, move,
  natural, note, personal, reason, record, resource, text, top, zone, type S, type Seat, type State, type Step,
} from './model.js'
import { table } from './table.js'

export const playerCount = Object.freeze({ min: 2, max: 4 })

const begin = (turn: number, name: string) => note('Ход ' + turn + ' · ' + name)

function setup({ seats, nextCardId, shuffle }: SetupContext<State>, difficulty: number): Initial<State> {
  if (new Set(seats.map(s => s.input.hero)).size !== seats.length) throw new GameError('invalidOptions', ['players'])
  const instances: Record<string, CardInstance> = {}, zones: Record<string, Zone> = {}
  function make(definitionId: string, ownerId?: string) {
    const id = nextCardId()
    instances[id] = { id, definitionId, counters: {}, ...(ownerId ? { ownerId } : {}) }
    return id
  }
  function add(id: string, cardIds: string[], kind = id, ownerId?: string) {
    zones[id] = { id, kind, cardIds, ...(ownerId ? { ownerId } : {}) }
  }
  for (const { id, input } of seats) {
    const deck = shuffle(heroes[input.hero].deck.map(c => make(c, id)))
    const hand = deck.splice(-5).reverse()
    for (const kind of personal) {
      const ids = kind === 'hero' ? [make(input.hero, id)] : kind === 'deck' ? deck : kind === 'hand' ? hand : []
      add(id + ':' + kind, ids, kind, id)
    }
  }
  add('events', shuffle(darkDeck.map(c => make(c))))
  add('eventDiscard', [])
  const opponents = shuffle(villainDeck.map(c => make(c)))
  add('villain', [opponents.pop()!])
  add('villains', opponents)
  add('defeated', [])
  const stock = shuffle(marketDeck.map(c => make(c)))
  for (const slot of market) add(slot, [stock.pop()!], 'offer')
  add('stock', stock)
  const sites = locations.map((l, i) => {
    const id = make(l.id)
    instances[id]!.counters.influence = difficulty === 3 ? 1 : i === 0 ? difficulty : 0
    return id
  })
  add('location', [sites.shift()!])
  add('locations', sites.reverse())
  add('captured', [])
  return {
    difficulty, cards: instances, zones, order: seats.map(s => s.id),
    players: Object.fromEntries(seats.map(({ id, name }) => [id, {
      id, name, resources: { health: 10, seals: 0, attack: 0 },
    }])),
    turn: { number: 1, playerIds: [seats[0]!.id], phaseId: 'dark' },
    queue: [begin(1, seats[0]!.name)],
  }
}

function mayAct(s: S, p: string, revision: number, phase = 'action') {
  return active(s) === p && s.turn.phaseId === phase && s.history.length === revision
}

function endTurn(s: S, p: string) {
  const effects: Step[] = [{ kind: 'cleanup' }]
  if (!full(s) || top(s, 'locations')) {
    for (let i = 0; i < 5; i++) effects.push(drawOne(p))
    for (const id of s.order) {
      if (!resource(s, id, 'health')) {
        effects.push(change(id, 'health', 10), note(s.players[id]!.name + ' приходит в сознание · 10 здоровья'))
      }
    }
  }
  return { turn: { ...s.turn, phaseId: 'cleanup' }, effects }
}

const actions: GameConfig<State>['actions'] = {
  revealDarkArts: {
    validate: check('revealDarkArts', { revision: natural }),
    candidates: s => [{ kind: 'revealDarkArts', revision: s.history.length }],
    allowed: (s, p, a) => mayAct(s, p, a.revision, 'dark'),
    plan: s => ({ turn: { ...s.turn, phaseId: 'villain' }, effects: [{ kind: 'reveal' }] }),
  },
  resolveVillain: {
    validate: check('resolveVillain', { revision: natural }),
    candidates: s => [{ kind: 'resolveVillain', revision: s.history.length }],
    allowed: (s, p, a) => mayAct(s, p, a.revision, 'villain'),
    plan: s => ({ turn: { ...s.turn, phaseId: 'action' }, effects: [{ kind: 'activate', cardId: top(s, 'villain')! }] }),
  },
  playCard: {
    validate: check('playCard', { revision: natural, cardId: text }),
    candidates: (s, p) => zone(s, p + ':hand').map(cardId => ({ kind: 'playCard', cardId, revision: s.history.length })),
    allowed: (s, p, a) => mayAct(s, p, a.revision) && zone(s, p + ':hand').includes(a.cardId),
    plan: (_, p, a) => ({ effects: [move(a.cardId, p + ':hand', p + ':played')] }),
  },
  attack: {
    validate: check('attack', { revision: natural, cardId: text }),
    candidates: s => zone(s, 'villain').map(cardId => ({ kind: 'attack', cardId, revision: s.history.length })),
    allowed: (s, p, a) => mayAct(s, p, a.revision) && top(s, 'villain') === a.cardId && resource(s, p, 'attack') > 0,
    plan(s, _, { cardId }) {
      const effects: Step[] = [{ kind: 'strike', cardId }]
      if (!top(s, 'villains') && counter(s, cardId, 'damage') + 1 === villains[definition(s, cardId)]!.health) {
        effects.push(note('Все злодеи побеждены. Хогвартс спасён!'))
      }
      return { effects }
    },
  },
  buyCard: {
    validate: check('buyCard', { revision: natural, cardId: text }),
    candidates: s => market.flatMap(id => zone(s, id).map(cardId => ({ kind: 'buyCard' as const, cardId, revision: s.history.length }))),
    allowed: (s, p, a) => mayAct(s, p, a.revision) && market.some(id => top(s, id) === a.cardId) &&
      cards[definition(s, a.cardId)]!.cost <= resource(s, p, 'seals'),
    plan: (_, __, { cardId }) => ({ effects: [{ kind: 'purchase', cardId }] }),
  },
  endTurn: {
    validate: check('endTurn', { revision: natural }),
    candidates: s => [{ kind: 'endTurn', revision: s.history.length }],
    allowed: (s, p, a) => mayAct(s, p, a.revision),
    plan: endTurn,
  },
}

function validPosition(s: S) {
  if (!difficultyLevel(s.difficulty) || s.turn.playerIds.length !== 1 || !s.order.includes(active(s)) ||
    !s.turn.phaseId || s.order.length !== Object.keys(s.players).length || zone(s, 'location').length !== 1 ||
    zone(s, 'villain').length > 1 || market.some(id => zone(s, id).length > 1)) return false
  let count = 0
  for (const z of Object.values(s.zones)) {
    count += z.cardIds.length
    if (z.cardIds.some(id => s.cards[id]!.ownerId !== z.ownerId)) return false
  }
  if (count !== Object.keys(s.cards).length || new Set(s.order.map(p => heroOf(s, p))).size !== s.order.length) return false
  return s.order.every(p => {
    const id = heroOf(s, p)
    return hero(id) && heroes[id].name === s.players[p]!.name &&
      personal.every(k => s.zones[p + ':' + k]?.ownerId === p) && zone(s, p + ':hero').length === 1 &&
      natural(resource(s, p, 'health')) && resource(s, p, 'health') <= 10 &&
      natural(resource(s, p, 'attack')) && natural(resource(s, p, 'seals'))
  })
}

export function game(difficulty = 0) {
  if (!difficultyLevel(difficulty)) throw new GameError('invalidOptions', ['difficulty'])
  return new Game<State>({
    name: 'Битва за Хогвартс', playerCount,
    resources: {
      health: { id: 'health', name: 'Здоровье' }, attack: { id: 'attack', name: 'Атака' },
      seals: { id: 'seals', name: 'Печати' },
    },
    phases: {
      dark: { id: 'dark', name: 'Тёмные искусства' }, villain: { id: 'villain', name: 'Способность злодея' },
      action: { id: 'action', name: 'Действия волшебника' }, cleanup: { id: 'cleanup', name: 'Завершение хода' },
    },
    cards: definitions(), actions, orderAbilities, effectHandlers,
    events: {
      log: { validate: check('log', { text }), view: e => e },
      forcedDiscarded: { validate: check('forcedDiscarded', { cardId: text, reason }), view: e => e },
      villainActivated: { validate: check('villainActivated', { cardId: text }), view: e => e },
      villainDefeated: { validate: check('villainDefeated', { cardId: text }), view: e => e },
    },
    validateSeat: (v): v is Seat => record(v) && hero(v.hero) && v.name === heroes[v.hero].name &&
      Object.keys(v).length === 2,
    setup: ctx => setup(ctx, difficulty),
    advance(s) {
      if (s.turn.phaseId !== 'cleanup') return null
      const next = s.order[(s.order.indexOf(active(s)) + 1) % s.order.length]!
      const number = s.turn.number + 1
      return { turn: { number, playerIds: [next], phaseId: 'dark' }, effects: [begin(number, s.players[next]!.name)] }
    },
    outcome(s) {
      // The executor checks before each step. Finish rewards and the last log entry first.
      if (s.queue.length) return null
      if (!top(s, 'villain') && !top(s, 'villains')) {
        return { kind: 'victory', reason: 'villains', winnerIds: [s.order[0]!, ...s.order.slice(1)] }
      }
      if (s.turn.phaseId === 'cleanup' && full(s) && !top(s, 'locations')) return { kind: 'defeat', reason: 'locations' }
      return null
    },
    validateState: (s, issue): s is S => validPosition(s as S) || issue('position'),
    view: table,
  })
}
