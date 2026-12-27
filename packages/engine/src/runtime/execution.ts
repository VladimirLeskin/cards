import type { Ctx } from '../types/cards.js'
import type { Changes, Plan, Rules } from '../types/config.js'
import type { Choose, Fact, Joint, Single, State, Tagged } from '../types/state.js'
import { reactions } from './abilities.js'
import { copyData, freeze, has, only, record, requireValid } from './data.js'
import { applyBuiltin, builtinEventKinds, builtinKinds } from './effects.js'
import { isChoose, validateFact, validateField, validateStep } from './input.js'
import { validateOutcome, validateSteps, validateTurn, workingCopy } from './snapshot.js'

function context(rules: Rules, s: State): Ctx<State> {
  const { cards, resources, phases } = rules
  return freeze({ state: workingCopy(s), cards, resources, phases })
}

function open(s: State, source: Tagged, decision: Single<Tagged> | Joint) {
  requireValid(record(decision) && !('id' in decision))
  const id = 'd' + s.nextId++
  if (decision.kind === 'single') s.pending = { ...decision, id }
  else {
    requireValid(decision.kind === 'joint' && only(decision, 'kind', 'requests'))
    const requests = decision.requests.map(request => {
      requireValid(record(request) && !('answerId' in request))
      return { ...request, answerId: null }
    })
    s.pending = { id, kind: 'joint', source, requests }
  }
}

// One invocation owns one budget, including the initial plan, all transitions,
// nested changes and reactions. A choice ends this invocation.
export function execute(rules: Rules, s: State, command?: { playerId: string; action: Tagged }) {
  let remaining = rules.maxAutoSteps ?? 1024
  const spend = () => requireValid(remaining-- > 0)

  function install(plan: Plan<State>, automatic: boolean) {
    const next = copyData(plan)
    requireValid(record(next) && only(next, 'effects', 'turn') && s.queue.length === 0)
    validateSteps(rules, s, next.effects, ['effects'])
    if (automatic || next.turn !== undefined) spend()
    if (next.turn !== undefined) {
      validateTurn(rules, s, next.turn)
      requireValid(next.turn.number === s.turn.number || next.turn.number === s.turn.number + 1)
      s.turn = { ...next.turn, playerIds: [...next.turn.playerIds] }
    } else requireValid(next.effects.length > 0)
    s.queue = [...next.effects]
  }

  function publish(facts: Fact<State>[]) {
    if (!facts.length) return
    for (const fact of facts) s.history.push(freeze(fact))
    const effects = reactions(rules, context(rules, s), facts, spend)
    validateSteps(rules, s, effects, ['reactions'])
    s.queue = effects.concat(s.queue)
  }

  function apply(result: Omit<Changes<State>, 'fields'> & { fields?: Record<string, unknown> }) {
    requireValid(record(result) && only(result, 'changes', 'events', 'fields'))
    requireValid(Array.isArray(result.changes))
    const facts: Fact<State>[] = []
    for (const effect of result.changes) {
      spend()
      const fact = applyBuiltin(s, effect, rules.resources, rules.shuffleMode)
      if (fact) facts.push(fact)
    }
    if ('fields' in result) {
      requireValid(rules.mutableFields && record(result.fields), ['fields'])
      for (const [key, value] of Object.entries(result.fields)) {
        spend()
        validateField(rules, key, value, ['fields', key])
      }
      Object.assign(s, result.fields)
    }
    if ('events' in result) {
      requireValid(Array.isArray(result.events))
      for (const event of result.events as readonly Tagged[]) {
        requireValid(record(event) && !builtinEventKinds.has(event.kind))
        validateFact(rules, s, freeze(event), ['history', s.history.length + facts.length])
        facts.push(event)
      }
    }
    publish(facts)
  }

  function resolve(effect: Tagged) {
    if (builtinKinds.has(effect.kind)) {
      const fact = applyBuiltin(s, effect, rules.resources, rules.shuffleMode)
      if (fact) publish([fact])
      return
    }
    validateStep(rules, s, effect, ['queue', 0])
    const handler = rules.effectHandlers![effect.kind]!
    const result = copyData(handler.resolve(context(rules, s), freeze(effect)))
    if ('decision' in result) {
      requireValid(only(result, 'decision') && result.decision)
      open(s, effect, result.decision)
    } else apply(result)
  }

  function answer(id: string, action: Choose) {
    const d = s.pending!
    if (d.kind === 'single') {
      const choice = d.options.find(o => o.id === action.optionId)!
      s.pending = null
      s.queue = choice.effects.concat(s.queue)
      return
    }
    d.requests.find(r => r.playerId === id)!.answerId = action.optionId
    if (d.requests.some(r => r.answerId === null)) return
    spend()
    s.pending = null
    const answers = d.requests.map(r => ({
      playerId: r.playerId, key: r.options.find(o => o.id === r.answerId)!.key,
    }))
    const complete = rules.effectHandlers![d.source.kind]!.complete!
    apply(copyData(complete(context(rules, s), freeze(d.source), freeze(answers))))
  }

  if (command) {
    const { playerId, action } = command
    if (isChoose(action)) answer(playerId, action)
    else {
      requireValid(has(rules.actions, action.kind))
      install(rules.actions[action.kind]!.plan(freeze(workingCopy(s)), playerId, action), false)
    }
  }

  while (!s.pending && !s.outcome) {
    const position = freeze(workingCopy(s))
    const outcome = rules.outcome(position)
    if (outcome !== null) {
      const final = copyData(outcome)
      validateOutcome(s, final)
      s.outcome = final
      s.queue = []
      return
    }
    if (s.queue.length) {
      spend()
      resolve(s.queue.shift()!)
      continue
    }
    const next = rules.advance(position)
    if (next === null) return
    install(next, true)
  }
}
