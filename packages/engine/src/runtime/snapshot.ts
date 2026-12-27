import type { Path, Rules } from '../types/config.js'
import type { Decision, Outcome, ReadData, State, Tagged, Turn } from '../types/state.js'
import { checked, copyData, freeze, has, natural, numeric, only, record, requireValid, text } from './data.js'
import { validateFact, validateField, validateStep } from './input.js'

function references(s: State, ids: readonly string[], path: Path) {
  requireValid(Array.isArray(ids), path)
  const seen = new Set<string>()
  for (const [i, id] of ids.entries()) {
    requireValid(has(s.players, id) && !seen.has(id), [...path, i])
    seen.add(id)
  }
}

export function validateTurn(rules: Rules, s: State, turn: ReadData<Turn>) {
  requireValid(record(turn) && only(turn, 'number', 'playerIds', 'phaseId'), ['turn'])
  requireValid(natural(turn.number, 1), ['turn', 'number'])
  references(s, turn.playerIds, ['turn', 'playerIds'])
  if ('phaseId' in turn) requireValid(has(rules.phases, turn.phaseId), ['turn', 'phaseId'])
}

export function validateOutcome(s: State, outcome: Outcome) {
  requireValid(record(outcome) && text(outcome.reason), ['outcome', 'reason'])
  if (outcome.kind === 'victory') {
    requireValid(only(outcome, 'kind', 'reason', 'winnerIds'), ['outcome'])
    references(s, outcome.winnerIds, ['outcome', 'winnerIds'])
    requireValid(outcome.winnerIds.length, ['outcome', 'winnerIds'])
  } else {
    requireValid((outcome.kind === 'draw' || outcome.kind === 'defeat')
      && only(outcome, 'kind', 'reason'), ['outcome'])
  }
}

export function validateSteps(rules: Rules, s: State, steps: readonly Tagged[], path: Path) {
  requireValid(Array.isArray(steps), path)
  steps.forEach((value, i) => validateStep(rules, s, value, [...path, i]))
}

function validateDecision(rules: Rules, s: State, d: Decision<Tagged>) {
  requireValid(record(d) && text(d.id), ['pending', 'id'])
  if (/^d\d+$/.test(d.id)) requireValid(Number(d.id.slice(1)) < s.nextId, ['nextId'])
  if (d.kind === 'single') {
    requireValid(only(d, 'id', 'kind', 'playerId', 'prompt', 'options'), ['pending'])
    requireValid(has(s.players, d.playerId), ['pending', 'playerId'])
    requireValid(text(d.prompt), ['pending', 'prompt'])
    requireValid(Array.isArray(d.options) && d.options.length, ['pending', 'options'])
    const ids = new Set<string>()
    d.options.forEach((option, i) => {
      const path = ['pending', 'options', i]
      requireValid(record(option) && only(option, 'id', 'label', 'effects'), path)
      requireValid(text(option.id) && !ids.has(option.id), [...path, 'id'])
      ids.add(option.id)
      requireValid(text(option.label), [...path, 'label'])
      validateSteps(rules, s, option.effects, [...path, 'effects'])
    })
    return
  }
  requireValid(d.kind === 'joint' && only(d, 'id', 'kind', 'source', 'requests'), ['pending'])
  validateStep(rules, s, d.source, ['pending', 'source'])
  requireValid(has(rules.effectHandlers, d.source.kind) && rules.effectHandlers![d.source.kind]!.complete,
    ['pending', 'source'])
  requireValid(Array.isArray(d.requests) && d.requests.length >= 2, ['pending', 'requests'])
  const players = new Set<string>()
  let waiting = false
  for (const [i, request] of d.requests.entries()) {
    const path = ['pending', 'requests', i]
    requireValid(record(request) && only(request, 'playerId', 'prompt', 'options', 'answerId'), path)
    requireValid(has(s.players, request.playerId) && !players.has(request.playerId), [...path, 'playerId'])
    players.add(request.playerId)
    requireValid(text(request.prompt), [...path, 'prompt'])
    requireValid(Array.isArray(request.options) && request.options.length, [...path, 'options'])
    const ids = new Set<string>()
    for (const [j, option] of request.options.entries()) {
      requireValid(record(option) && only(option, 'id', 'key', 'label') && text(option.key)
        && text(option.label) && text(option.id) && !ids.has(option.id), [...path, 'options', j])
      ids.add(option.id)
    }
    if (request.answerId === null) waiting = true
    else requireValid(ids.has(request.answerId), [...path, 'answerId'])
  }
  requireValid(waiting, ['pending', 'requests'])
}

function amounts(values: Record<string, number>, path: Path, allowed?: object) {
  requireValid(record(values), path)
  for (const [key, value] of Object.entries(values)) {
    requireValid(text(key) && numeric(value) && (!allowed || Object.hasOwn(allowed, key)), [...path, key])
  }
}

function validateBoard(rules: Rules, s: State) {
  requireValid(record(s.players), ['players'])
  const count = Object.keys(s.players).length
  requireValid(count >= rules.playerCount.min && count <= rules.playerCount.max, ['players'])
  for (const [id, player] of Object.entries(s.players)) {
    const path = ['players', id]
    requireValid(record(player) && text(id) && player.id === id, [...path, 'id'])
    requireValid(text(player.name) && (!('teamId' in player) || text(player.teamId)), path)
    requireValid(only(player, 'id', 'name', 'teamId', 'resources'), path)
    amounts(player.resources, [...path, 'resources'], rules.resources)
  }
  references(s, s.order, ['order'])
  validateTurn(rules, s, s.turn)
  requireValid(record(s.cards), ['cards'])
  for (const [id, card] of Object.entries(s.cards)) {
    const path = ['cards', id]
    requireValid(record(card) && text(id) && card.id === id, [...path, 'id'])
    requireValid(only(card, 'id', 'definitionId', 'ownerId', 'counters'), path)
    if (/^c\d+$/.test(id)) requireValid(Number(id.slice(1)) < s.nextId, ['nextId'])
    requireValid(has(rules.cards, card.definitionId), [...path, 'definitionId'])
    if ('ownerId' in card) requireValid(has(s.players, card.ownerId), [...path, 'ownerId'])
    amounts(card.counters, [...path, 'counters'])
  }
  requireValid(record(s.zones), ['zones'])
  const seen = new Set<string>()
  for (const [id, zone] of Object.entries(s.zones)) {
    const path = ['zones', id]
    requireValid(record(zone) && text(id) && zone.id === id, [...path, 'id'])
    requireValid(only(zone, 'id', 'kind', 'ownerId', 'cardIds') && text(zone.kind), path)
    if ('ownerId' in zone) requireValid(has(s.players, zone.ownerId), [...path, 'ownerId'])
    requireValid(Array.isArray(zone.cardIds), [...path, 'cardIds'])
    for (const [i, cardId] of zone.cardIds.entries()) {
      requireValid(has(s.cards, cardId) && !seen.has(cardId), [...path, 'cardIds', i])
      seen.add(cardId)
    }
  }
  if (s.counters !== undefined) amounts(s.counters, ['counters'])
  if (s.tokens !== undefined) {
    requireValid(record(s.tokens), ['tokens'])
    for (const [id, pile] of Object.entries(s.tokens)) {
      const path = ['tokens', id]
      requireValid(text(id) && record(pile) && only(pile, 'supply', 'holders'), path)
      requireValid(natural(pile.supply), [...path, 'supply'])
      requireValid(record(pile.holders), [...path, 'holders'])
      for (const [holder, count] of Object.entries(pile.holders)) {
        requireValid(has(s.players, holder) && natural(count), [...path, 'holders', holder])
      }
    }
  }
  if (s.dice !== undefined) {
    requireValid(record(s.dice), ['dice'])
    for (const [id, dice] of Object.entries(s.dice)) {
      const path = ['dice', id]
      requireValid(record(dice) && text(id) && dice.id === id && only(dice, 'id', 'faces', 'faceIndex'), path)
      requireValid(Array.isArray(dice.faces) && dice.faces.length
        && dice.faces.every(face => typeof face === 'string' || numeric(face)), [...path, 'faces'])
      requireValid(dice.faceIndex === null || (natural(dice.faceIndex) && dice.faceIndex < dice.faces.length),
        [...path, 'faceIndex'])
    }
  }
}

// A setup queue can be active. A saved queue must be blocked by a decision.
// During play each newly appended fact has already passed validateFact.
export function validateState(rules: Rules, s: State, mode: 'setup' | 'commit' | 'restore') {
  requireValid(record(s))
  // During a transaction only apply() may replace a field, after checking the new value.
  if (mode !== 'commit' && rules.mutableFields) {
    for (const key of Object.keys(rules.mutableFields)) {
      requireValid(Object.hasOwn(s, key), [key])
      validateField(rules, key, s[key], [key])
    }
  }
  requireValid(natural(s.rng) && s.rng <= 0xffffffff, ['rng'])
  requireValid(natural(s.nextId, 1), ['nextId'])
  validateBoard(rules, s)
  requireValid(Array.isArray(s.history), ['history'])
  if (mode === 'restore') s.history.forEach((fact, i) => validateFact(rules, s, fact, ['history', i]))
  validateSteps(rules, s, s.queue, ['queue'])
  if (s.outcome !== null) {
    validateOutcome(s, s.outcome)
    requireValid(s.pending === null && s.queue.length === 0, ['outcome'])
  }
  if (s.pending !== null) validateDecision(rules, s, s.pending)
  else if (mode !== 'setup') requireValid(!s.queue.length, ['queue'])
  if (mode !== 'setup') checked([], issue => rules.validateState(s, issue))
}

export function restore(rules: Rules, snapshot: unknown): State {
  const state = freeze(copyData(snapshot)) as State
  validateState(rules, state, 'restore')
  return state
}

// Committed facts are deeply frozen. Only their container is mutable during a transaction.
export function workingCopy(s: State): State {
  return { ...structuredClone({ ...s, history: [] }), history: s.history.slice() }
}
