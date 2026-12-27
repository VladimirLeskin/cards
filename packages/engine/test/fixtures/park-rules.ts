import type { BuiltinEffect } from '@deckforge/engine'
import {
  active, add, cleanup, count, damage, definition, health, ids, offer, resource, slots,
  type ParkConfig, type ParkEvent, type S, type Step,
} from './park-model.js'

type Field = 'id' | 'sectorResult' | 'eventIndex' | 'enemyIndex'
type Value<F> = F extends 'id' ? string : F extends 'sectorResult' ? 'done' | 'lost' : number

// The same payload checks apply to live commands, deferred effects and restored history.
function shape<K extends string, const P extends Record<string, Field>>(kind: K, fields: P) {
  type Payload = { kind: K } & { [Key in keyof P]: Value<P[Key]> }
  return (value: unknown, issue: (...path: string[]) => false): value is Payload => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return issue()
    if (!Object.hasOwn(value, 'kind') || !('kind' in value) || value.kind !== kind) return issue('kind')
    for (const [field, type] of Object.entries(fields)) {
      if (!Object.hasOwn(value, field)) return issue(field)
      const input: unknown = Reflect.get(value, field)
      if (type === 'id') {
        if (typeof input !== 'string' || !input.length) return issue(field)
      } else if (type === 'sectorResult') {
        if (input !== 'done' && input !== 'lost') return issue(field)
      } else if (typeof input !== 'number' || !Number.isInteger(input) || input < 0 ||
          input > (type === 'enemyIndex' ? 2 : 1)) return issue(field)
    }
    return Object.keys(value).length === Object.keys(fields).length + 1 || issue()
  }
}

const cost = (s: S, c: string) => definition(s, c).data.cost!
const canAct = (s: S, p: string) => !s.outcome && !s.pending && !s.queue.length &&
  s.turn.phaseId === 'action' && active(s) === p && health(s, p) > 0
const canBuy = (s: S, p: string, c: string) => !!offer(s, c) && resource(s, p, 'samples') >= cost(s, c)
const targets = (s: S) => [...ids(s, 'active'), ...ids(s, 'sector')]
const canAttack = (s: S, p: string, c: string) => resource(s, p, 'attack') > 0 && targets(s).includes(c)

function useHero(s: S, p: string): Step[] {
  const use = count('heroUsed', 1)
  switch (s.heroByPlayer[p]) {
    case 'rick': return [use, add(p, 'attack', 1), add(p, 'samples', 1)]
    case 'morty': return [use, { kind: 'takeOne', playerId: p }]
    case 'summer': return [use, { kind: 'dissect', playerId: p }]
    default: throw Error('No activated hero power')
  }
}

export const actions: ParkConfig['actions'] = {
  playCard: {
    validate: shape('playCard', { cardId: 'id' }),
    candidates: (s, p) => ids(s, p + ':hand').map(cardId => ({ kind: 'playCard', cardId })),
    allowed: (s, p, a) => canAct(s, p) && ids(s, p + ':hand').includes(a.cardId),
    plan: (_, playerId, a) => ({ effects: [{ kind: 'play', playerId, cardId: a.cardId }] }),
  },
  buy: {
    validate: shape('buy', { cardId: 'id' }),
    candidates: s => slots.flatMap(z => ids(s, z).map(cardId => ({ kind: 'buy' as const, cardId }))),
    allowed: (s, p, a) => canAct(s, p) && canBuy(s, p, a.cardId),
    plan: (_, buyerId, a) => ({ effects: [{ kind: 'buyCard', buyerId, cardId: a.cardId }] }),
  },
  attack: {
    validate: shape('attack', { cardId: 'id' }),
    candidates: s => targets(s).map(cardId => ({ kind: 'attack', cardId })),
    allowed: (s, p, a) => canAct(s, p) && canAttack(s, p, a.cardId),
    plan: (_, playerId, a) => ({ effects: [{ kind: 'strike', playerId, cardId: a.cardId }] }),
  },
  heal: {
    validate: shape('heal', { targetId: 'id' }),
    candidates: s => s.order.map(targetId => ({ kind: 'heal', targetId })),
    allowed: (s, p, a) => canAct(s, p) && resource(s, p, 'heal') > 0 &&
      s.order.includes(a.targetId) && health(s, a.targetId) > 0 && health(s, a.targetId) < 10,
    plan: (_, p, a) => ({ effects: [add(p, 'heal', -1), add(a.targetId, 'health', 1)] }),
  },
  useHero: {
    validate: shape('useHero', {}),
    candidates: () => [{ kind: 'useHero' }],
    allowed: (s, p) => canAct(s, p) && s.heroByPlayer[p] !== 'beth' && !s.counters.heroUsed,
    plan: (s, p) => ({ effects: useHero(s, p) }),
  },
  useGun: {
    validate: shape('useGun', {}),
    candidates: () => [{ kind: 'useGun' }],
    allowed: (s, p) => canAct(s, p) && !s.counters.gunUsed,
    plan: (_, playerId) => ({ effects: [count('gunUsed', 1), { kind: 'takeOne', playerId }] }),
  },
  spendSample: {
    validate: shape('spendSample', {}),
    candidates: () => [{ kind: 'spendSample' }],
    allowed: (s, p) => canAct(s, p) && s.tokens.sample.holders[p]! > 0,
    plan: (_, playerId) => ({ effects: [{ kind: 'spend', playerId }] }),
  },
  endTurn: {
    validate: shape('endTurn', {}),
    candidates: () => [{ kind: 'endTurn' }],
    allowed: canAct,
    plan: cleanup,
  },
}

const move = (cardId: string, fromZoneId: string, toZoneId: string): BuiltinEffect =>
  ({ kind: 'moveCard', cardId, fromZoneId, toZoneId, position: 'top' })
const token = (from: string | null, to: string | null): BuiltinEffect =>
  ({ kind: 'moveToken', tokenId: 'sample', from, to, amount: 1 })

function clear(s: S, p: string): BuiltinEffect[] {
  const changes: BuiltinEffect[] = []
  for (const z of [p + ':hand', p + ':play']) {
    for (const c of ids(s, z)) {
      if (z === p + ':play' && definition(s, c).data.stays) continue
      changes.push(move(c, z, p + ':discard'))
    }
  }
  for (const k of ['attack', 'samples', 'heal']) {
    const n = resource(s, p, k)
    if (n) changes.push(add(p, k, -n))
  }
  return changes
}

function hurt(s: S, p: string, amount: number): BuiltinEffect[] {
  const hp = health(s, p)
  if (!hp) return []
  return [add(p, 'health', -Math.min(amount, hp)), ...(hp <= amount ? clear(s, p) : [])]
}

function drawOne(s: S, from: string, to: string, discard: string) {
  const changes: BuiltinEffect[] = []
  if (!ids(s, from).length) {
    if (!ids(s, discard).length) return { changes }
    for (const c of ids(s, discard)) changes.push(move(c, discard, from))
    changes.push({ kind: 'shuffle', zoneId: from })
  }
  changes.push({ kind: 'draw', fromZoneId: from, toZoneId: to })
  return { changes }
}

function closeSector(s: S, result: 'done' | 'lost') {
  const c = ids(s, 'sector')[0]!
  const changes = [move(c, 'sector', result)]
  for (const e of [...ids(s, 'active')].reverse()) {
    if (damage(s, e)) changes.push(count('damage', -damage(s, e), e))
    changes.push(move(e, 'active', 'defeated'))
  }
  const events: ParkEvent[] = [{ kind: 'sectorClosed', cardId: c, result }]
  const next = ids(s, 'locations').at(-1)
  if (next) {
    changes.push(move(next, 'locations', 'sector'))
    events.push({ kind: 'sectorOpened', cardId: next })
  }
  return { changes, events }
}

function spawn(s: S) {
  return ids(s, 'active').length === 3 ? closeSector(s, 'lost') : drawOne(s, 'parasites', 'active', 'defeated')
}

export function discardChoice(s: S, source: string) {
  const playerId = active(s)
  const hand = playerId + ':hand'
  return {
    kind: 'single' as const, playerId, prompt: 'Сбросьте карту',
    options: ids(s, hand).map(c => ({
      id: source + '/' + c, label: definition(s, c).name, effects: [move(c, hand, playerId + ':discard')],
    })),
  }
}

export const effectHandlers: ParkConfig['effectHandlers'] = {
  play: {
    validate: shape('play', { playerId: 'id', cardId: 'id' }),
    resolve: (_, { playerId, cardId }) => ({
      changes: [move(cardId, playerId + ':hand', playerId + ':play')],
      events: [{ kind: 'cardPlayed', playerId, cardId }],
    }),
  },
  buyCard: {
    validate: shape('buyCard', { buyerId: 'id', cardId: 'id' }),
    resolve: ({ state: s }, { buyerId: p, cardId: c }) => {
      const slot = offer(s, c)
      if (!slot || !canBuy(s, p, c)) throw Error('Unavailable offer')
      const changes = [add(p, 'samples', -cost(s, c)), move(c, slot, p + ':discard')]
      changes.push({ kind: 'setCardOwner', cardId: c, ownerId: p })
      if (ids(s, 'market').length) changes.push({ kind: 'draw', fromZoneId: 'market', toZoneId: slot })
      return { changes, events: [{ kind: 'cardPurchased', buyerId: p, cardId: c }] }
    },
  },
  dissect: {
    validate: shape('dissect', { playerId: 'id' }),
    resolve: ({ state: s }, { playerId }) => {
      const c = ids(s, 'market').at(-1)
      const changes = c ? [move(c, 'market', 'banished')] : []
      changes.push(add(playerId, 'attack', c ? cost(s, c) : 1))
      return { changes }
    },
  },
  strike: {
    validate: shape('strike', { playerId: 'id', cardId: 'id' }),
    resolve: ({ state: s }, { playerId: p, cardId: c }) => {
      if (!canAttack(s, p, c)) throw Error('Invalid attack')
      const hp = definition(s, c).data.health!
      const changes = [add(p, 'attack', -1), count('damage', 1, c)]
      if (damage(s, c) + 1 < hp) return { changes }
      if (ids(s, 'active').includes(c)) {
        changes.push(count('damage', -hp, c), move(c, 'active', 'defeated'))
        return { changes, events: [{ kind: 'enemyDefeated', cardId: c, playerId: p }] }
      }
      const closed = closeSector(s, 'done')
      return { changes: [...changes, ...closed.changes], events: closed.events }
    },
  },
  spawn: {
    validate: shape('spawn', {}),
    resolve: ({ state }) => spawn(state),
  },
  spend: {
    validate: shape('spend', { playerId: 'id' }),
    resolve: (_, { playerId }) => ({ changes: [token(playerId, null), add(playerId, 'attack', 1)] }),
  },
  grantSample: {
    validate: shape('grantSample', { playerId: 'id' }),
    resolve: ({ state }, { playerId }) => ({ changes: state.tokens.sample.supply ? [token(null, playerId)] : [] }),
  },
  takeOne: {
    validate: shape('takeOne', { playerId: 'id' }),
    resolve: ({ state }, { playerId: p }) => drawOne(state, p + ':deck', p + ':hand', p + ':discard'),
  },
  reveal: {
    validate: shape('reveal', {}),
    resolve: ({ state }) => drawOne(state, 'events', 'revealed', 'spent'),
  },
  resolveEvent: {
    validate: shape('resolveEvent', { index: 'eventIndex' }),
    resolve: ({ state: s }, { index }) => {
      const source = ids(s, 'revealed')[index]!
      const p = active(s)
      switch (definition(s, source).id) {
        case 'ap-spasm': return { changes: hurt(s, p, 1) }
        case 'ap-fever': return { changes: s.order.flatMap(q => hurt(s, q, 1)) }
        case 'ap-infestation': return spawn(s)
        case 'ap-collapse': {
          const decision = discardChoice(s, source)
          if (!decision.options.length) return { changes: hurt(s, p, 2) }
          if (decision.options.length === 1) return { changes: decision.options[0]!.effects }
          return { decision }
        }
        default: throw Error('Unknown complication')
      }
    },
  },
  coreHit: {
    validate: shape('coreHit', {}),
    resolve: ({ state }) => ({ changes: hurt(state, active(state), 1) }),
  },
  enemyHit: {
    validate: shape('enemyHit', { index: 'enemyIndex' }),
    resolve: ({ state: s }, { index }) => {
      const c = ids(s, 'active')[index]
      return { changes: c ? hurt(s, active(s), definition(s, c).data.attack!) : [] }
    },
  },
  tidy: {
    validate: shape('tidy', { playerId: 'id' }),
    resolve: ({ state: s }, { playerId }) => {
      const changes = clear(s, playerId)
      for (const key of ['heroUsed', 'gunUsed'] as const) if (s.counters[key]) changes.push(count(key, -1))
      for (const c of ids(s, 'revealed')) changes.push(move(c, 'revealed', 'spent'))
      return { changes }
    },
  },
}

export const events: ParkConfig['events'] = {
  cardPlayed: { validate: shape('cardPlayed', { playerId: 'id', cardId: 'id' }), view: e => e },
  cardPurchased: { validate: shape('cardPurchased', { buyerId: 'id', cardId: 'id' }), view: e => e },
  enemyDefeated: { validate: shape('enemyDefeated', { playerId: 'id', cardId: 'id' }), view: e => e },
  sectorClosed: { validate: shape('sectorClosed', { cardId: 'id', result: 'sectorResult' }), view: e => e },
  sectorOpened: { validate: shape('sectorOpened', { cardId: 'id' }), view: e => e },
}
