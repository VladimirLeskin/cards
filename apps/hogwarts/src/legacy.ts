import type { Match } from '@deckforge/engine'
import { active, contents, definition, top, type S, type State } from './model.js'

// Old saves contained the pending task and the interrupted event in the same list.
// Project them for verification only. The new match always runs on Deckforge.
function tasks(s: S) {
  if (s.pending?.kind !== 'single') return []
  const p = active(s), first = s.pending.options[0]!.effects[0]!
  if (first.kind === 'discard') {
    const next = s.pending.options[0]!.effects[1]
    const count = next?.kind === 'askDiscard' ? next.count + 1 : 1
    return [{ kind: 'discard', reason: first.reason, count }, ...s.queue.map(step =>
      step.kind === 'askDiscard' ? { ...step, kind: 'discard' } : step)]
  }
  const ally = top(s, p + ':purchase')
  return ally ? [{ kind: 'place', card: definition(s, ally) }]
    : [{ kind: 'effect', card: definition(s, top(s, p + ':played')!) }]
}

export function legacySnapshot(match: Match<State>, seed: number, ids: string[]) {
  const s = match.save(), v = match.getView(active(s))
  const { difficulty, owner, location, influence, villain, damage, defeated, event, eventDiscard, market, result, log } = v
  const battle = {
    rng: s.rng, revision: ids.length, difficulty, owner, turn: s.turn.number,
    step: s.turn.phaseId === 'cleanup' ? 'action' : s.turn.phaseId, pending: tasks(s),
    players: v.players.map(({ id, name, ...player }) => ({ ...player, deck: contents(s, id + ':deck') })),
    location, influence, villain, damage, defeated, event, eventDiscard, market, result, log,
    villains: contents(s, 'villains'), events: contents(s, 'events'), stock: contents(s, 'stock'),
  }
  return {
    battle, order: s.order, cards: {}, zones: {}, queue: [], nextId: 1, rng: seed, outcome: s.outcome, pending: null,
    players: Object.fromEntries(v.players.map(({ id, name }) => [id, { id, name, resources: {} }])),
    turn: { number: s.turn.number, playerIds: s.turn.playerIds }, history: ids.map(id => ({ kind: 'played', id })),
  }
}
