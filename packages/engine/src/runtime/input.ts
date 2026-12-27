import type { GameConfig, Path, Rules } from '../types/config.js'
import type { Action, Choose, PlayerInput, State, Tagged } from '../types/state.js'
import { builtinEventKinds, builtinKinds, validateBuiltin, validateBuiltinEvent } from './effects.js'
import { checked, copyData, freeze, has, InvalidData, natural, only, record, requireValid, text } from './data.js'

type Code = 'invalidConfig' | 'invalidOptions' | 'invalidSnapshot' | 'invalidPlayer' | 'ruleError'

export class GameError extends Error {
  constructor(readonly code: Code, readonly path: Path = [], options?: ErrorOptions) {
    super(path.length ? code + ' at ' + path.join('.') : code, options)
    this.name = 'GameError'
  }
}

export function guard<T>(code: Code, fn: () => T): T {
  try {
    return fn()
  } catch (cause) {
    if (cause instanceof GameError && cause.code === code) throw cause
    throw new GameError(code, cause instanceof InvalidData ? cause.path : [], { cause })
  }
}

export function playerIdForSeat(index: number): string {
  if (!natural(index) || !natural(index + 1)) throw new GameError('invalidOptions', ['players'])
  return 'p' + (index + 1)
}

// Keep this list exhaustive even for optional engine fields absent from a given match.
const reservedFields: Record<keyof State & string, true> = {
  players: true, order: true, cards: true, zones: true, turn: true, pending: true, queue: true,
  outcome: true, rng: true, nextId: true, history: true, counters: true, tokens: true, dice: true,
}

export function validateField(rules: Rules, key: string, value: unknown, path: Path) {
  const checks = rules.mutableFields
  requireValid(checks && has(checks, key), path)
  checked(path, issue => checks[key]!(freeze(value), issue))
}

export function configure<S extends State>(config: GameConfig<S>): Rules {
  // A single, private dispatch table erases the game's type parameter. Entries
  // are checked here and every dynamic value is validated before dispatch.
  const rules = freeze(copyData(config, [], true)) as unknown as Rules
  requireValid(record(rules))
  requireValid(text(rules.name), ['name'])
  const count = rules.playerCount
  requireValid(record(count) && natural(count.min, 1) && natural(count.max, count.min), ['playerCount'])
  requireValid(rules.shuffleMode === undefined || rules.shuffleMode === 'scaled' || rules.shuffleMode === 'uniform', ['shuffleMode'])
  requireValid(rules.maxAutoSteps === undefined || natural(rules.maxAutoSteps, 1), ['maxAutoSteps'])
  for (const key of ['setup', 'advance', 'outcome', 'view', 'validateState'] as const) {
    requireValid(typeof rules[key] === 'function', [key])
  }
  for (const key of ['validateSeat', 'orderAbilities'] as const) {
    requireValid(!(key in rules) || typeof rules[key] === 'function', [key])
  }
  if ('mutableFields' in rules) {
    const checks = rules.mutableFields
    requireValid(record(checks) && Object.keys(checks).length > 0, ['mutableFields'])
    for (const [key, check] of Object.entries(checks)) {
      requireValid(text(key) && !(key in reservedFields) && key !== 'prototype'
        && typeof check === 'function', ['mutableFields', key])
    }
  }
  for (const key of ['cards', 'resources', 'phases'] as const) {
    requireValid(record(rules[key]), [key])
    for (const [id, entry] of Object.entries(rules[key])) {
      requireValid(text(id) && record(entry) && entry.id === id && text(entry.name), [key, id])
    }
  }
  requireValid(record(rules.actions), ['actions'])
  for (const [key, methods, reserved] of [
    ['actions', ['validate', 'candidates', 'allowed', 'plan'], new Set(['choose'])],
    ['effectHandlers', ['validate', 'resolve'], builtinKinds],
    ['events', ['validate', 'view'], builtinEventKinds],
  ] as const) {
    const table = rules[key]
    if (table === undefined) continue
    requireValid(record(table), [key])
    for (const [kind, entry] of Object.entries(table)) {
      requireValid(text(kind) && !reserved.has(kind) && record(entry), [key, kind])
      for (const method of methods) requireValid(typeof entry[method] === 'function', [key, kind, method])
      if ('complete' in entry) requireValid(typeof entry.complete === 'function', [key, kind, 'complete'])
    }
  }
  for (const [id, card] of Object.entries(rules.cards)) {
    const base = ['cards', id]
    requireValid(typeof card.text === 'string' && Array.isArray(card.tags) && card.tags.every(text), base)
    requireValid(record(card.data) && Array.isArray(card.abilities), base)
    copyData(card.data, [...base, 'data'])
    const ids = new Set<string>()
    for (const [i, a] of card.abilities.entries()) {
      const path = [...base, 'abilities', i]
      requireValid(record(a) && text(a.id) && !ids.has(a.id), [...path, 'id'])
      ids.add(a.id)
      requireValid(!('condition' in a) || typeof a.condition === 'function', path)
      if (a.scope === 'eventCard') {
        requireValid(a.kind === 'triggered', path)
      } else {
        requireValid(record(a.scope) && Array.isArray(a.scope.zoneKinds)
          && a.scope.zoneKinds.length > 0 && a.scope.zoneKinds.every(text), [...path, 'scope'])
      }
      if (a.kind === 'triggered') {
        requireValid(text(a.on) && (builtinEventKinds.has(a.on) || has(rules.events, a.on)), [...path, 'on'])
        if (a.scope === 'eventCard') {
          requireValid(!['zoneShuffled', 'resourceChanged', 'tokensMoved', 'diceRolled'].includes(a.on), path)
        }
      }
      if (a.kind === 'passive') requireValid(typeof a.modify === 'function', path)
      else {
        requireValid(a.kind === 'activated' || a.kind === 'triggered', path)
        if (typeof a.effects === 'function') continue
        requireValid(Array.isArray(a.effects), [...path, 'effects'])
        for (const [j, effect] of a.effects.entries()) {
          const at = [...path, 'effects', j]
          copyData(effect, at)
          requireValid(record(effect) && text(effect.kind), at)
          if (builtinKinds.has(effect.kind)) {
            checked(at, issue => validateBuiltin(undefined, effect, rules.resources, issue))
          } else validateCustom(rules, effect as Tagged, at, 'effectHandlers')
        }
      }
    }
  }
  return rules
}

export function optionsFor(rules: Rules, input: { seed: number; players: readonly PlayerInput[] }) {
  const options = freeze(copyData(input))
  requireValid(record(options) && only(options, 'seed', 'players'))
  requireValid(natural(options.seed) && options.seed <= 0xffffffff, ['seed'])
  requireValid(Array.isArray(options.players) && options.players.length >= rules.playerCount.min
    && options.players.length <= rules.playerCount.max, ['players'])
  const seats = options.players.map((seat: PlayerInput, index) => {
    const path = ['players', index]
    requireValid(record(seat) && text(seat.name), [...path, 'name'])
    requireValid(!('id' in seat), [...path, 'id'])
    if (rules.validateSeat) checked(path, issue => rules.validateSeat!(seat, issue))
    else requireValid(only(seat, 'name'), path)
    return { id: playerIdForSeat(index), name: seat.name, input: seat }
  })
  return { seed: options.seed, seats: freeze(seats) }
}

export function isChoose(value: Tagged): value is Choose {
  return value.kind === 'choose' && only(value, 'kind', 'decisionId', 'optionId')
    && 'decisionId' in value && text(value.decisionId) && 'optionId' in value && text(value.optionId)
}

export function validAction(rules: Rules, value: unknown): value is Tagged {
  if (!record(value) || !text(value.kind) || 'playerId' in value) return false
  if (value.kind === 'choose') return isChoose(value as Tagged)
  return has(rules.actions, value.kind) && rules.actions[value.kind]!.validate(value, () => false) === true
}

export function isAction<S extends State>(config: GameConfig<S>, value: unknown): value is Action<S> {
  try {
    return validAction(config as unknown as Rules, freeze(copyData(value)))
  } catch {
    return false
  }
}

function validateCustom(rules: Rules, value: Tagged, path: Path, key: 'events' | 'effectHandlers') {
  const table = rules[key]
  requireValid(table && text(value.kind) && Object.hasOwn(table, value.kind), [...path, 'kind'])
  const entry = table[value.kind]!
  checked(path, issue => entry.validate(freeze(value), issue))
}

export function validateStep(rules: Rules, s: State, value: Tagged, path: Path) {
  requireValid(record(value) && text(value.kind), path)
  if (builtinKinds.has(value.kind)) checked(path, issue => validateBuiltin(s, value, rules.resources, issue))
  else validateCustom(rules, value, path, 'effectHandlers')
}

export function validateFact(rules: Rules, s: State, value: Tagged, path: Path) {
  requireValid(record(value) && text(value.kind), path)
  if (builtinEventKinds.has(value.kind)) checked(path, issue => validateBuiltinEvent(s, value, rules.resources, issue))
  else validateCustom(rules, value, path, 'events')
}
