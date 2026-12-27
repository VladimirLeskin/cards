import type { Issue } from '../types/config.js'
import type { BuiltinEffect, BuiltinEvent, Catalog, Named, State } from '../types/state.js'
import { has, natural, numeric, record, requireValid, text } from './data.js'
import { rollFace, shuffle } from './random.js'

const effectFields = {
  moveCard: ['cardId', 'fromZoneId', 'toZoneId', 'position'],
  draw: ['fromZoneId', 'toZoneId'],
  shuffle: ['zoneId'],
  setCardOwner: ['cardId', 'ownerId'],
  changeResource: ['playerId', 'resourceId', 'delta'],
  changeCounter: ['key', 'delta', 'cardId'],
  moveToken: ['tokenId', 'from', 'to', 'amount'],
  rollDice: ['diceId'],
} satisfies Record<BuiltinEffect['kind'], string[]>

const eventFields = {
  cardMoved: ['cardId', 'fromZoneId', 'toZoneId', 'fromIndex', 'toIndex'],
  cardDrawn: ['cardId', 'fromZoneId', 'toZoneId', 'fromIndex', 'toIndex'],
  zoneShuffled: ['zoneId'],
  cardOwnerChanged: ['cardId', 'before', 'after'],
  resourceChanged: ['playerId', 'resourceId', 'before', 'after'],
  counterChanged: ['key', 'before', 'after', 'cardId'],
  tokensMoved: ['tokenId', 'from', 'to', 'amount'],
  diceRolled: ['diceId', 'faceIndex'],
} satisfies Record<BuiltinEvent['kind'], string[]>

export const builtinKinds: ReadonlySet<string> = new Set(Object.keys(effectFields))
export const builtinEventKinds: ReadonlySet<string> = new Set(Object.keys(eventFields))

// Catalogs can be checked before setup. Check permanent references once a
// position exists. Balances, sizes and card locations can still change.
function validate(
  state: State | undefined, value: unknown, resources: Catalog<Named>, issue: Issue,
  fields: Readonly<Record<string, readonly string[]>>,
): boolean {
  if (!record(value)) return issue()
  const v = value
  if (!Object.hasOwn(v, 'kind') || !has(fields, v.kind)) return issue('kind')
  const allowed = fields[v.kind]!
  for (const field of Object.keys(v)) {
    if (field !== 'kind' && !allowed.includes(field)) return issue(field)
  }
  for (const field of allowed) {
    if (field === 'cardId' && (v.kind === 'changeCounter' || v.kind === 'counterChanged')
      && !Object.hasOwn(v, field)) continue
    if (!Object.hasOwn(v, field)) return issue(field)
    if (field === 'cardId' && !(state ? has(state.cards, v.cardId) : text(v.cardId))) return issue(field)
  }
  const playerOrNull = (id: unknown) => id === null || (state ? has(state.players, id) : text(id))
  const zone = (id: unknown) => state ? has(state.zones, id) : text(id)
  switch (v.kind) {
    case 'moveCard':
    case 'draw':
    case 'cardMoved':
    case 'cardDrawn':
      if (!zone(v.fromZoneId)) return issue('fromZoneId')
      if (!zone(v.toZoneId)) return issue('toZoneId')
      if ((v.kind === 'draw' || v.kind === 'cardDrawn') && v.fromZoneId === v.toZoneId) return issue('toZoneId')
      if (v.kind === 'draw') return true
      if (v.kind === 'moveCard')
        return v.position === 'top' || v.position === 'bottom' || natural(v.position) || issue('position')
      if (!natural(v.fromIndex)) return issue('fromIndex')
      if (!natural(v.toIndex) || (v.fromZoneId === v.toZoneId && v.fromIndex === v.toIndex)) return issue('toIndex')
      return true
    case 'shuffle':
    case 'zoneShuffled':
      return zone(v.zoneId) || issue('zoneId')
    case 'setCardOwner':
      return playerOrNull(v.ownerId) || issue('ownerId')
    case 'cardOwnerChanged':
      if (!playerOrNull(v.before)) return issue('before')
      return (playerOrNull(v.after) && v.before !== v.after) || issue('after')
    case 'changeResource':
    case 'resourceChanged':
    case 'changeCounter':
    case 'counterChanged':
      if (v.kind === 'changeResource' || v.kind === 'resourceChanged') {
        if (!text(v.playerId) || (state && !has(state.players, v.playerId))) return issue('playerId')
        if (!has(resources, v.resourceId) || (state && !has(state.players[v.playerId]!.resources, v.resourceId)))
          return issue('resourceId')
      } else {
        if (!text(v.key)) return issue('key')
        if (state && !Object.hasOwn(v, 'cardId') && !state.counters) return issue('key')
      }
      if (v.kind === 'changeResource' || v.kind === 'changeCounter') return numeric(v.delta) || issue('delta')
      if (!numeric(v.before)) return issue('before')
      return (numeric(v.after) && v.after !== v.before) || issue('after')
    case 'moveToken':
    case 'tokensMoved': {
      if (!text(v.tokenId) || (state && !has(state.tokens, v.tokenId))) return issue('tokenId')
      const holders = state?.tokens?.[v.tokenId]?.holders
      for (const side of ['from', 'to']) {
        if (!playerOrNull(v[side]) || (state && v[side] !== null && !has(holders, v[side]))) return issue(side)
      }
      if (v.from === v.to) return issue('to')
      return natural(v.amount, 1) || issue('amount')
    }
    case 'rollDice':
    case 'diceRolled': {
      if (!state) return text(v.diceId) || issue('diceId')
      if (!has(state.dice, v.diceId)) return issue('diceId')
      const count = state.dice![v.diceId]!.faces.length
      if (!count) return issue('diceId')
      return v.kind === 'rollDice' || (natural(v.faceIndex) && v.faceIndex < count) || issue('faceIndex')
    }
    default: return issue('kind')
  }
}

export function validateBuiltin(
  state: State | undefined, value: unknown, resources: Catalog<Named>, issue: Issue,
): value is BuiltinEffect {
  return validate(state, value, resources, issue, effectFields)
}

export function validateBuiltinEvent(
  state: State, value: unknown, resources: Catalog<Named>, issue: Issue,
): value is BuiltinEvent {
  return validate(state, value, resources, issue, eventFields)
}

function transfer(state: State, e: Extract<BuiltinEffect, { kind: 'draw' | 'moveCard' }>): BuiltinEvent | null {
  const { fromZoneId, toZoneId } = e
  const from = state.zones[fromZoneId]!.cardIds
  const to = state.zones[toZoneId]!.cardIds
  const fromIndex = e.kind === 'draw' ? from.length - 1 : from.indexOf(e.cardId)
  if (fromIndex < 0) throw Error('Card unavailable in source zone')
  const cardId = from[fromIndex]!
  const length = to.length - (fromZoneId === toZoneId ? 1 : 0)
  const position = e.kind === 'draw' ? 'top' : e.position
  const toIndex = position === 'top' ? length : position === 'bottom' ? 0 : position
  if (toIndex > length) throw Error('Invalid card position')
  if (fromZoneId === toZoneId && fromIndex === toIndex) return null
  from.splice(fromIndex, 1)
  to.splice(toIndex, 0, cardId)
  return { kind: e.kind === 'draw' ? 'cardDrawn' : 'cardMoved', cardId, fromZoneId, toZoneId, fromIndex, toIndex }
}

function change(values: Record<string, number>, name: string, delta: number) {
  const before = Object.hasOwn(values, name) ? values[name]! : 0
  const after = before + delta
  if (!numeric(before) || !numeric(after)) throw Error('Invalid numeric result')
  if (before === after) return null
  // Counter names are game data, including names inherited by ordinary objects.
  Object.defineProperty(values, name, { value: after, writable: true, enumerable: true, configurable: true })
  return { before, after }
}

export function applyBuiltin(state: State, effect: unknown, resources: Catalog<Named>,
  shuffleMode?: 'scaled' | 'uniform'): BuiltinEvent | null {
  requireValid(validateBuiltin(state, effect, resources, (...path) => {
    throw Error('Invalid effect at ' + path.join('.'))
  }))
  switch (effect.kind) {
    case 'moveCard':
    case 'draw':
      return transfer(state, effect)
    case 'shuffle': {
      const { zoneId } = effect
      const zone = state.zones[zoneId]!
      if (zone.cardIds.length < 2) return null
      zone.cardIds = shuffle(state, zone.cardIds, shuffleMode)
      return { kind: 'zoneShuffled', zoneId }
    }
    case 'setCardOwner': {
      const { cardId, ownerId } = effect
      const card = state.cards[cardId]!
      const before = card.ownerId ?? null
      if (before === ownerId) return null
      if (ownerId === null) delete card.ownerId
      else card.ownerId = ownerId
      return { kind: 'cardOwnerChanged', cardId, before, after: ownerId }
    }
    case 'changeResource': {
      const { playerId, resourceId, delta } = effect
      const value = change(state.players[playerId]!.resources, resourceId, delta)
      return value && { kind: 'resourceChanged', playerId, resourceId, ...value }
    }
    case 'changeCounter': {
      const { cardId, key, delta } = effect
      const counters = cardId === undefined ? state.counters! : state.cards[cardId]!.counters
      const value = change(counters, key, delta)
      if (!value) return null
      return { kind: 'counterChanged', key, ...value, ...(cardId === undefined ? {} : { cardId }) }
    }
    case 'moveToken': {
      const { tokenId, from, to, amount } = effect
      const pile = state.tokens![tokenId]!
      const source = from === null ? pile.supply : pile.holders[from]!
      const target = to === null ? pile.supply : pile.holders[to]!
      if (!natural(source) || source < amount || !natural(target) || !natural(target + amount))
        throw Error('Cannot transfer tokens')
      if (from === null) pile.supply -= amount
      else pile.holders[from] = source - amount
      if (to === null) pile.supply += amount
      else pile.holders[to] = target + amount
      return { kind: 'tokensMoved', tokenId, from, to, amount }
    }
    case 'rollDice': {
      const { diceId } = effect
      const dice = state.dice![diceId]!
      dice.faceIndex = rollFace(state, dice.faces.length)
      return { kind: 'diceRolled', diceId, faceIndex: dice.faceIndex }
    }
  }
}
