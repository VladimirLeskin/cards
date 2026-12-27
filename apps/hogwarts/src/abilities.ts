import type { Ability, CardDefinition, OrderAbilities } from '@deckforge/engine'
import { cards, darkArts, heroes, locations, villains } from './catalog.js'
import { active, change, counter, definition, drawOne, heal, note, top, zone, type S, type State, type Step } from './model.js'

type Power = Ability<State>
type Play = (s: S, p: string, cardId: string) => Step[]
const coin: Play = (_, p) => [change(p, 'seals', 1)]
const companion: Play = (_, __, cardId) => [{ kind: 'askReward', cardId }]
const attackAndHeal: Play = (s, p) => [change(p, 'attack', 1), heal(s, p, 1)]
const attackAndSeal: Play = (_, p) => [change(p, 'attack', 1), change(p, 'seals', 1)]
const plays: Record<string, Play> = {
  alohomora: coin, remembrall: coin, cloak: coin,
  hedwig: companion, owl: companion, robin: companion, sparrow: companion, reparo: companion,
  rook: attackAndSeal, quill: attackAndSeal, shears: attackAndHeal, quidditch: attackAndHeal,
  whistle: (s, p) => [change(p, 'seals', 1), heal(s, p, 1)],
  notes: (_, p) => [change(p, 'seals', 1), drawOne(p)],
  bolt: (s, p) => [change(p, 'attack', 1), ...(!top(s, 'villain') ? [change(p, 'seals', 1)] : [])],
  dumbledore: s => s.order.flatMap(p => [change(p, 'attack', 1), change(p, 'seals', 1), heal(s, p, 1), drawOne(p)]),
  hagrid: (s, p) => [change(p, 'attack', 1), ...s.order.map(id => heal(s, id, 1))],
  hat: (_, p) => [change(p, 'seals', 2)],
  lumos: s => s.order.map(drawOne),
  snitch: (_, p) => [change(p, 'seals', 2), drawOne(p)],
  counter: (_, p) => [change(p, 'attack', 2)],
}

function played(apply: Play): Power {
  return {
    id: 'play', kind: 'triggered', on: 'cardMoved', scope: 'eventCard',
    condition: ({ state, sourceZone, event }) => sourceZone.kind === 'played' &&
      event.fromZoneId === active(state) + ':hand',
    effects: ({ state, source }) => [
      note(state.players[active(state)]!.name + ' · ' + cards[source.definitionId]!.name),
      ...apply(state, active(state), source.id),
    ],
  }
}

const extras: Record<string, Power> = {
  cloak: {
    id: 'protect', kind: 'passive', scope: { zoneKinds: ['hand'] },
    condition: ({ source, query }) => source.ownerId === query.playerId,
    modify: (_, amount) => Math.min(1, amount),
  },
  remembrall: {
    id: 'remember', kind: 'triggered', on: 'forcedDiscarded', scope: 'eventCard',
    effects: ({ source }) => [change(source.ownerId!, 'seals', 2), note('Напоминалка · +2 печати за сброс')],
  },
  bolt: {
    id: 'boltBonus', kind: 'triggered', on: 'villainDefeated', scope: { zoneKinds: ['played'] },
    effects: ({ source }) => [change(source.ownerId!, 'seals', 1), note('Молния · +1 печать за победу')],
  },
  hat: {
    id: 'sort', kind: 'triggered', on: 'cardMoved', scope: { zoneKinds: ['played'] },
    // Multiple hats still give just one choice for a purchased ally.
    condition: ({ state, source, sourceZone, event }) => event.toZoneId === source.ownerId + ':purchase' &&
      source.id === sourceZone.cardIds.find(id => definition(state, id) === 'hat'),
    effects: ({ event }) => [{ kind: 'placeAlly', cardId: event.cardId }],
  },
}

const stunned: Power = {
  id: 'stunned', kind: 'triggered', on: 'resourceChanged', scope: { zoneKinds: ['hero'] },
  condition: ({ event, source }) => event.playerId === source.ownerId && event.resourceId === 'health' &&
    event.before > 0 && event.after === 0,
  effects: ({ state, source }) => [
    { kind: 'askDiscard', reason: 'stun', count: Math.floor(zone(state, source.ownerId + ':hand').length / 2) },
    { kind: 'influence' },
  ],
}

function darkPower(id: string): Power {
  const effects: Step[] = id === 'name' ? [{ kind: 'influence' }] :
    [{ kind: 'hurt', amount: id === 'expulso' ? 2 : 1, source: darkArts[id]!.name }]
  effects.unshift(note('Тёмные искусства · ' + darkArts[id]!.name))
  if (id === 'flipendo') effects.push({ kind: 'askDiscard', count: 1, reason: 'flipendo' })
  return {
    id: 'dark', kind: 'triggered', on: 'cardDrawn', scope: 'eventCard',
    condition: ({ event }) => event.fromZoneId === 'events', effects,
  }
}

const villainPowers: Record<string, Power> = {
  draco: {
    id: 'punish', kind: 'triggered', on: 'counterChanged', scope: { zoneKinds: ['villain'] },
    condition: ({ event }) => event.key === 'influence' && event.after > event.before,
    effects: [{ kind: 'hurt', amount: 2, source: villains.draco!.name }],
  },
  crabbe: {
    id: 'punish', kind: 'triggered', on: 'forcedDiscarded', scope: { zoneKinds: ['villain'] },
    condition: ({ event }) => event.reason === 'flipendo',
    effects: [{ kind: 'hurt', amount: 1, source: villains.crabbe!.name }],
  },
  quirrell: {
    id: 'punish', kind: 'triggered', on: 'villainActivated', scope: 'eventCard',
    effects: [{ kind: 'hurt', amount: 1, source: villains.quirrell!.name }],
  },
}
const reward: Power = {
  id: 'reward', kind: 'triggered', on: 'villainDefeated', scope: 'eventCard',
  effects({ state, source }) {
    if (source.definitionId === 'crabbe') return state.order.map(drawOne)
    if (source.definitionId === 'quirrell') return state.order.flatMap(p => [change(p, 'seals', 1), heal(state, p, 1)])
    const cardId = top(state, 'location')!
    return counter(state, cardId, 'influence') ? [{ kind: 'changeCounter', key: 'influence', cardId, delta: -1 }] : []
  },
}

// Resolve the discarded card or defeated villain before observers of that same fact.
export const orderAbilities: OrderAbilities<State> = (_, cause, refs) => {
  if (cause.kind !== 'triggered' || !('cardId' in cause.event)) return refs
  const cardId = cause.event.cardId
  return [...refs].sort((a, b) => Number(b.cardId === cardId) - Number(a.cardId === cardId))
}

export function definitions() {
  const result: Record<string, CardDefinition<State>> = {}
  function add(card: { id: string; name: string; text: string }, tag: string,
    abilities: Power[], data: CardDefinition<State>['data'] = {}) {
    const { id, name, text } = card
    result[id] = { id, name, text, tags: [tag], data, abilities }
  }
  for (const c of Object.values(cards)) {
    const powers = [played(plays[c.id]!)]
    if (extras[c.id]) powers.push(extras[c.id]!)
    add(c, c.kind, powers, { cost: c.cost })
  }
  for (const h of Object.values(heroes)) add(h, 'hero', [stunned])
  for (const e of Object.values(darkArts)) add(e, 'dark', [darkPower(e.id)])
  for (const v of Object.values(villains)) add(v, 'villain', [villainPowers[v.id]!, reward], { health: v.health })
  for (const l of locations) add(l, 'location', [], { limit: l.limit })
  return result
}
