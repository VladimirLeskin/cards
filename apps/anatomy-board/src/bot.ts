import { reactions, tiles } from './catalog.js'
import type { View } from './game.js'
import { canPlace, controlPoints, neighbors, placementPoints, planPoints, routeBetween, tileAt, type Board } from './geometry.js'

type Move = View['moves'][number]

// Evaluate the offers in their original order. The bot sees exactly what the
// responding player could see, including their own hand and secret plan.
export function chooseBotMove(v: View): Move {
  const { active, board, players } = v
  const me = players[active]!
  const late = v.countdown !== null || v.recycled || v.left <= players.length * 2
  const leaving = late || players.every(p => p === me || p.pos === null)
  const exits = Object.keys(board).filter(c => tileAt(board, c)?.kind === 'exit')
  const score = (b: Board) => controlPoints(b, active) + (me.plan ? planPoints(b, me.plan) : 0)
  const current = score(board)

  function position(cell: string) {
    // Prefer a route to safety late in the game. Otherwise, look for a
    // promising build next to the destination and avoid losing cards.
    if (leaving && exits.length) {
      const distances = exits.map(to => routeBetween(board, cell, to, true).length).filter(Boolean)
      if (distances.length) return 50 - Math.min(...distances)
    }
    let best = 0
    for (const to of neighbors(cell)) {
      if (board[to]) continue
      for (const id of me.hand) {
        if (canPlace(board, cell, to, id)) best = Math.max(best, placementPoints(board, to, id, me.hand))
      }
    }
    return best - 2 * v.diseases.filter(d => d.pos === cell).length
  }

  function value(move: Move): number {
    const cell = move.cell!
    switch (move.kind) {
      case 'walk': case 'stay': return position(cell ?? me.pos!)
      case 'step': return v.exactSteps ? -position(cell) : position(cell)
      case 'exit': return leaving ? 100 : -1
      case 'build': {
        const tile = tiles[move.tile!]!
        const next = { ...board, [cell]: { tile: tile.id, ...(tile.control ? { owner: active } : {}) } }
        const hand = me.hand.filter(id => id !== move.focus)
        const focus = move.focus && tiles[move.focus]!.reward
        let points = placementPoints(board, cell, tile.id, hand) + score(next) - current
        if (focus) points += focus === 'points' ? 2 : 1
        if (tile.draw) points += 0.5
        if (tile.transport && me.hero === 'scout') points++
        if (tile.kind === 'exit' && leaving && neighbors(cell).includes(me.pos!)) points += 5
        return points
      }
      case 'drawExtra': return 0.75
      case 'draw': return 0.5
      case 'shoot': case 'kill': {
        const disease = reactions[move.disease!]!
        const reward = disease.points + (me.hero === 'poncho' ? 1 : 0) + disease.draw * 0.3
        return move.kind === 'kill' ? reward : reward * (1 - (5 / 6) ** v.stats.dice)
      }
      case 'discard': case 'passTile': case 'return': {
        const tile = tiles[move.tile!]!
        return -(tile.points + (tile.kind === 'exit' && leaving ? 5 : 0))
      }
      case 'push': return players.filter(p => p.pos === cell).length - (me.pos === cell ? 5 : 0)
      case 'wash': case 'marker': {
        const next = { ...board }
        if (move.kind === 'wash') delete next[cell]
        else next[cell] = { tile: board[cell]!.tile }
        return score(next) - current - (move.kind === 'wash' && me.pos === cell ? 5 : 0)
      }
      case 'accept': case 'reveal': return 1
      case 'shift': case 'diseases': return -10
      default: return 0
    }
  }

  let best: Move | undefined, highest = -Infinity
  for (const move of v.moves) {
    if (move.kind === 'power') continue // Toggling the bonus alone never advances the turn.
    const points = value(move)
    if (points > highest) { best = move; highest = points }
  }
  if (!best) throw Error('Нет доступного хода для компьютера')
  return best
}
