import type { Inspect, Issue } from '@deckforge/engine'
import {
  active, advance, afterReveal, atCore, cards, damage, definition, health, ids, outcome,
  setup, slots, starters, stock, type ParkConfig, type ParkEvent, type ParkState, type S, type Seat,
} from './park-model.js'
import { actions, discardChoice, effectHandlers, events } from './park-rules.js'

export type { ParkState } from './park-model.js'

// Engine snapshots contain plain JSON. Object key order can change on a round trip,
// whereas option order and the order of queued effects must be preserved.
function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every(key =>
    Object.hasOwn(b, key) && sameJson(Reflect.get(a, key), Reflect.get(b, key)))
}

function validSeat(value: unknown, issue: Issue): value is Seat {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return issue()
  if (!('name' in value) || typeof value.name !== 'string' || !value.name.trim()) return issue('name')
  if ('heroId' in value && (typeof value.heroId !== 'string' || !Object.hasOwn(starters, value.heroId)))
    return issue('heroId')
  for (const key of Object.keys(value)) if (key !== 'name' && key !== 'heroId') return issue(key)
  return true
}

function hasExtensions(s: Inspect<ParkState>, issue: Issue): s is S {
  const heroes = s.heroByPlayer
  if (!heroes || typeof heroes !== 'object' || Array.isArray(heroes) ||
      Object.keys(heroes).length !== s.order.length || new Set(Object.values(heroes)).size !== s.order.length)
    return issue('heroByPlayer')
  for (const id of s.order) {
    const hero: unknown = Reflect.get(heroes, id)
    if (typeof hero !== 'string' || !Object.hasOwn(starters, hero)) return issue('heroByPlayer', id)
  }
  for (const key of ['heroUsed', 'gunUsed']) {
    const value = s.counters?.[key]
    if (value !== 0 && value !== 1) return issue('counters', key)
  }
  const pile = s.tokens?.sample
  if (!pile || s.order.some(id => !Object.hasOwn(pile.holders, id)) ||
      pile.supply + Object.values(pile.holders).reduce((a, b) => a + b, 0) !== 8) return issue('tokens', 'sample')
  return true
}

// Reconstruct the one legal continuation without drawing cards or running game effects.
function checkPause(s: S, issue: Issue): boolean {
  const d = s.pending
  if (!d) return s.outcome !== null || (s.turn.phaseId === 'action' && health(s, active(s)) > 0) || issue('turn')
  if (d.kind !== 'single' || d.playerId !== active(s) || s.turn.phaseId !== 'threat') return issue('pending')
  const opened = ids(s, 'revealed')
  const hand = ids(s, active(s) + ':hand')
  const index = opened.findIndex(c => d.options[0]?.id === c + '/' + hand[0])
  if (opened.length !== (atCore(s) ? 2 : 1) || index < 0 || hand.length < 2 ||
      definition(s, opened[index]!).id !== 'ap-collapse') return issue('pending', 'options')
  const expected = discardChoice(s, opened[index]!)
  if (d.prompt !== expected.prompt || !sameJson(d.options, expected.options)) return issue('pending')
  return sameJson(s.queue, afterReveal(opened.length, index + 1)) || issue('queue')
}

function checkStock(s: S, issue: Issue) {
  const groups = {
    market: ['market', 'banished', ...slots],
    parasites: ['parasites', 'active', 'defeated'],
    events: ['events', 'revealed', 'spent'],
    locations: ['locations', 'sector', 'done', 'lost'],
  }
  const remaining = new Map<string, number>()
  for (const [group, zones] of Object.entries(groups)) {
    const counts = stock[group as keyof typeof stock]
    for (const [key, count] of Object.entries(counts)) remaining.set('ap-' + key, count)
    for (const z of zones) {
      if (s.zones[z]!.kind !== (slots.includes(z) ? 'offer' : z)) return issue('zones', z, 'kind')
      for (const c of ids(s, z)) {
        if (s.cards[c]!.ownerId || !Object.hasOwn(counts, definition(s, c).id.slice(3))) return issue('zones', z)
      }
    }
  }
  for (const p of s.order) {
    const [swipe, vial, bandage] = starters[s.heroByPlayer[p]!]
    for (const [key, count] of Object.entries({ swipe, vial, bandage })) remaining.set(p + ':ap-' + key, count)
  }
  // Starter cards stay with their original hero. Purchased cards count against the common market.
  for (const zone of Object.values(s.zones)) {
    for (const c of zone.cardIds) {
      const def = definition(s, c)
      if (zone.ownerId && def.data.cost === undefined && !['ap-swipe', 'ap-vial', 'ap-bandage'].includes(def.id))
        return issue('zones', zone.id)
      const key = zone.ownerId && !def.data.cost ? zone.ownerId + ':' + def.id : def.id
      const left = remaining.get(key)
      if (!left) return issue('cards', c)
      remaining.set(key, left - 1)
    }
  }
  return [...remaining.values()].every(n => n === 0) || issue('zones')
}

function validateState(s: Inspect<ParkState>, issue: Issue): s is S {
  if (!hasExtensions(s, issue)) return false
  const n = s.order.length
  if (n !== Object.keys(s.players).length || n < 1 || n > 4 || s.turn.number > 18 * n ||
      s.turn.playerIds.length !== 1 || active(s) !== s.order[(s.turn.number - 1) % n]) return issue('turn')
  if (Object.keys(s.cards).length !== 32 + 9 * n) return issue('cards')
  const shared = ['market', 'events', 'parasites', 'locations', 'banished', 'defeated', 'spent',
    'revealed', 'done', 'lost', 'sector', 'active', ...slots]
  if (Object.keys(s.zones).length !== shared.length + 4 * n || shared.some(z => !s.zones[z])) return issue('zones')
  for (const p of s.order) {
    const r = s.players[p]!.resources
    if (s.players[p]!.teamId !== 'party' || health(s, p) > 10 || ['health', 'attack', 'samples', 'heal']
      .some(k => !Number.isSafeInteger(r[k]) || r[k]! < 0)) return issue('players', p, 'resources')
    for (const kind of ['hand', 'play', 'deck', 'discard']) {
      const z = p + ':' + kind
      if (s.zones[z]?.ownerId !== p || s.zones[z]?.kind !== kind ||
          ids(s, z).some(c => s.cards[c]!.ownerId !== p)) return issue('zones', z)
    }
    if (!health(s, p) && (ids(s, p + ':hand').length || r.attack || r.samples || r.heal ||
        ids(s, p + ':play').some(c => !definition(s, c).data.stays))) return issue('players', p)
  }
  if (!checkStock(s, issue)) return false
  if (slots.some(z => ids(s, z).length > 1 || (!ids(s, z).length && ids(s, 'market').length))) return issue('zones', 'market')
  if (ids(s, 'active').length > 3) return issue('zones', 'active')
  const closed = [...ids(s, 'done'), ...ids(s, 'lost')].some(c => definition(s, c).id === 'ap-core')
  if (ids(s, 'sector').length !== (closed ? 0 : 1) || (closed && !s.outcome)) return issue('zones', 'sector')
  if (!closed && (ids(s, 'locations').length !== (atCore(s) ? 0 : 1) ||
      ids(s, 'locations').some(c => definition(s, c).id !== 'ap-core'))) return issue('zones', 'locations')
  for (const c of [...ids(s, 'active'), ...ids(s, 'sector')]) {
    const hp = definition(s, c).data.health
    if (!hp || !Number.isInteger(damage(s, c)) || damage(s, c) < 0 || damage(s, c) >= hp) return issue('cards', c)
  }
  if (ids(s, 'defeated').some(c => damage(s, c))) return issue('zones', 'defeated')
  if (s.outcome?.kind === 'victory' && !sameJson(s.outcome.winnerIds, s.order)) return issue('outcome')
  const cleared = ids(s, 'done').some(c => definition(s, c).id === 'ap-core')
  const timedOut = s.turn.phaseId === 'cleanup' && s.turn.number === 18 * n
  const reason = s.order.every(p => health(s, p) === 0) ? 'all-stunned'
    : cleared ? 'coreCleared' : closed ? 'locations-overrun' : timedOut ? 'turn-limit' : undefined
  if (s.outcome?.reason !== reason || (s.outcome && s.outcome.kind !== (cleared ? 'victory' : 'defeat')))
    return issue('outcome')
  return checkPause(s, issue)
}

function publicHistory(s: S) {
  const history: (ParkEvent | { kind: 'hurt'; playerId: string; amount: number })[] = []
  for (const e of s.history) {
    switch (e.kind) {
      case 'cardPlayed': case 'cardPurchased': case 'enemyDefeated': case 'sectorClosed': case 'sectorOpened':
        history.push(e)
        break
      case 'resourceChanged':
        if (e.resourceId === 'health' && e.before > e.after)
          history.push({ kind: 'hurt', playerId: e.playerId, amount: e.before - e.after })
        break
    }
  }
  return history
}

const view: ParkConfig['view'] = (s, viewerId) => {
  const d = s.pending
  const decision = !d ? null : d.kind === 'single' && d.playerId === viewerId
    ? { status: 'choose' as const, decisionId: d.id, prompt: d.prompt,
      options: d.options.map(({ id, label }) => ({ id, label })) }
    : { status: 'waiting' as const, playerId: active(s) }
  const open = (z: string) => ids(s, z).map(id => ({
    id, definitionId: definition(s, id).id, damage: damage(s, id),
  }))
  const players = s.order.map(id => {
    const { name, resources } = s.players[id]!
    return {
      id, name, heroId: s.heroByPlayer[id]!,
      resources: { health: resources.health!, attack: resources.attack!, samples: resources.samples!, heal: resources.heal! },
      samplesHeld: s.tokens.sample.holders[id]!, hand: open(id + ':hand'), play: open(id + ':play'),
      discard: open(id + ':discard'), deckSize: ids(s, id + ':deck').length,
    }
  })
  return {
    viewerId, players, turn: s.turn, round: 1 + Math.floor((s.turn.number - 1) / s.order.length),
    counters: s.counters, decision, supply: s.tokens.sample.supply, outcome: s.outcome, history: publicHistory(s),
    zones: { market: slots.map(z => open(z)[0] ?? null), sector: open('sector')[0] ?? null,
      parasites: open('active'), events: open('revealed'), done: open('done'), lost: open('lost'),
      remaining: {
        market: ids(s, 'market').length, parasites: ids(s, 'parasites').length,
        events: ids(s, 'events').length, locations: ids(s, 'locations').length,
      } },
  }
}

export const parkConfig: ParkConfig = {
  name: 'Анатомический парк', playerCount: { min: 1, max: 4 },
  cards, setup, advance, actions, events, effectHandlers, outcome, view, validateSeat: validSeat, validateState,
  resources: {
    health: { id: 'health', name: 'Здоровье' }, attack: { id: 'attack', name: 'Атака' },
    samples: { id: 'samples', name: 'Образцы' }, heal: { id: 'heal', name: 'Сыворотка' },
  },
  phases: {
    threat: { id: 'threat', name: 'Угрозы' }, action: { id: 'action', name: 'Действия' },
    cleanup: { id: 'cleanup', name: 'Уборка' },
  },
}
