import { actor, contents, def, finalTurns, read, same, type S } from './model.js'
import { clockwise, type BoardState } from './rules.js'
import { publicTable } from './view.js'

// Old saves removed each offered square immediately, then delivered them in
// reverse order after the last choice. Only modify the disposable projection.
function exchange(s: S, board: BoardState) {
  const seats = clockwise(board)
  const recipient = (seat: number) => seats[(seats.indexOf(seat) + 1) % seats.length]!
  const first = seats.indexOf(s.order.indexOf(actor(s)))
  const passes = seats.slice(first).map(seat => ({ kind: 'pass', seat, to: recipient(seat) }))
  const deliveries = []
  if (s.pending?.kind === 'joint') {
    for (const request of s.pending.requests) {
      if (request.answerId === null) continue
      const seat = s.order.indexOf(request.playerId)
      const tile = def(s, request.options.find(o => o.id === request.answerId)!.key)
      const hand = board.players[seat]!.hand
      hand.splice(hand.indexOf(tile), 1)
      deliveries.unshift({ kind: 'deliver', tile, to: recipient(seat) })
    }
  }
  return [...passes, ...deliveries]
}

function tasks(s: S, board: BoardState) {
  if (s.outcome) return []
  const queue: object[] = []
  const answer = s.pending?.kind === 'single' ? s.pending.options[0]!.effects[0] : undefined
  const task = answer?.kind === 'answer' ? answer.task : undefined
  if (s.pending?.kind === 'joint' || task?.kind === 'pass') queue.push(...exchange(s, board))
  else if (task) queue.push(task)
  for (let i = 0; i < s.queue.length; i++) {
    const e = s.queue[i]!
    if (e.kind === 'ask') queue.push(e.task)
    if (e.kind === 'draw' && e.fromZoneId === 'reactions') queue.push({ kind: 'react' })
    if (e.kind === 'take') {
      // The square can draw one card, followed by two from its focus group.
      const start = i
      while (s.queue[i + 1]?.kind === 'take') i++
      const count = i - start + 1
      if (count > 2) queue.push({ kind: 'gain', count: count - 2 })
      queue.push({ kind: 'gain', count: Math.min(count, 2) })
    }
  }
  if (s.turn.phaseId === 'move') queue.push({ kind: 'move' })
  if (s.turn.phaseId !== 'finish') queue.push({ kind: 'action' })
  queue.push({ kind: 'finish' })
  return queue
}

// Verify the entire old snapshot against the replayed match, including hidden
// zones. Nothing from the supplied position becomes live game state.
export function verifyLegacy(raw: Record<string, unknown>, s: S, ids: string[]): boolean {
  const board = read(s), playerId = actor(s)
  const { active, phase, prompt, log, result, recycled } = publicTable(s, playerId)
  const queue = tasks(s, board)
  const park = {
    ...board, active, phase, prompt, log, result, recycled, queue, rng: s.rng, revision: ids.length,
    deck: contents(s, 'deck'), discard: contents(s, 'discard'), washed: contents(s, 'washed'),
    reactions: contents(s, 'reactions'), heartTurn: s.counters.heartTurn ?? 0, finalTurns: finalTurns(s),
    extra: s.counters.extra ?? 0, bonusTurn: !!s.counters.bonusTurn,
  }
  return same(raw, {
    park, order: s.order, turn: { number: s.turn.number, playerIds: [playerId] },
    players: Object.fromEntries(s.order.map(id => [id, { id, name: s.players[id]!.name, resources: {} }])),
    cards: {}, zones: {}, queue: [], nextId: 1, rng: raw.rng, outcome: s.outcome, pending: null,
    history: ids.map(id => ({ kind: 'played', id })),
  })
}
