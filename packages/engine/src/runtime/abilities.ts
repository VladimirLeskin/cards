import type { AbilityRef, Ctx } from '../types/cards.js'
import type { Rules } from '../types/config.js'
import type { Fact, State, Step } from '../types/state.js'
import { copyData, freeze, only, record, requireValid } from './data.js'

type Reaction = { ref: AbilityRef; run(): readonly Step<State>[] }

function compare(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0
}

function ordered(rules: Rules, ctx: Ctx<State>, event: Fact<State>, matches: Reaction[]) {
  if (matches.length < 2) return matches
  matches.sort(({ ref: a }, { ref: b }) =>
    compare(a.cardId, b.cardId) || compare(a.abilityId, b.abilityId))
  if (!rules.orderAbilities) return matches
  const refs = freeze(matches.map(m => m.ref))
  const result = rules.orderAbilities(ctx.state, { kind: 'triggered', event }, refs)
  requireValid(Array.isArray(result) && result.length === refs.length)
  const key = (ref: AbilityRef) => JSON.stringify([ref.cardId, ref.abilityId])
  const remaining = new Map(matches.map(m => [key(m.ref), m]))
  return result.map((ref: AbilityRef) => {
    requireValid(record(ref) && only(ref, 'cardId', 'abilityId'))
    const match = remaining.get(key(ref))
    requireValid(match)
    remaining.delete(key(ref))
    return match
  })
}

// All facts of the operation are already visible. No consequence runs
// before every observer has seen this same post-operation position.
export function reactions(rules: Rules, ctx: Ctx<State>, facts: readonly Fact<State>[], spend: () => void) {
  const effects: Step<State>[] = []
  for (const event of facts) {
    const matches: Reaction[] = []
    for (const sourceZone of Object.values(ctx.state.zones)) {
      for (const cardId of sourceZone.cardIds) {
        const source = ctx.state.cards[cardId]!
        for (const a of ctx.cards[source.definitionId]!.abilities) {
          if (a.kind !== 'triggered' || a.on !== event.kind) continue
          if (typeof a.scope === 'string'
            ? !('cardId' in event) || cardId !== event.cardId
            : !a.scope.zoneKinds.includes(sourceZone.kind)) continue
          const input = freeze({ ...ctx, source, sourceZone, event })
          if (a.condition) {
            const active = a.condition(input)
            requireValid(typeof active === 'boolean')
            if (!active) continue
          }
          matches.push({
            ref: { cardId, abilityId: a.id },
            run: () => typeof a.effects === 'function' ? a.effects(input) : a.effects,
          })
        }
      }
    }
    for (const match of ordered(rules, ctx, event, matches)) {
      spend()
      const result = match.run()
      requireValid(Array.isArray(result))
      for (const step of result) effects.push(copyData(step))
    }
  }
  return effects
}
