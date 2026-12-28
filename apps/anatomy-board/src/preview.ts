import type { View } from './game.js'
import { flights, placeTile, putAway, type Flight } from './transitions.js'

export type Preview = { view: View; flights: Flight[]; backs: number; label: string }

// Project only what the player chose. No rules run here and no events are
// appended. The host still owns the hand drawn, rolls, points and next choice.
export function previewMove(before: View, id: string): Preview | undefined {
  const { active, board, players, markerTo } = before
  const me = players[active]
  const move = before.moves.find(m => m.id === id)
  if (!move || !me || me.id !== before.viewerId || before.result) return

  const { kind, tile, focus, from, cell, disease } = move
  const view: View = { ...before, moves: [], prompt: '', decision: null }
  const preview: Preview = { view, flights: [], backs: 0, label: move.label }
  const mine = (changes: Partial<typeof me>) => {
    view.players = players.map(p => p === me ? { ...p, ...changes } : p)
  }
  if (kind === 'build' || kind === 'discard' || kind === 'return') {
    if (!tile || !me.hand.includes(tile) || (focus && !me.hand.includes(focus))) return
    const hand = me.hand.filter(t => t !== tile && t !== focus)
    mine({ hand, count: hand.length })
    view.zones = { hand }
    if (kind === 'build') {
      if (!cell || board[cell]) return
      view.board = { ...board, [cell]: { tile } }
      preview.flights = placeTile(tile, cell, focus)
      if (focus) view.discarded++
    } else {
      if (kind === 'discard') view.discarded++
      else view.left++
      preview.label = (kind === 'discard' ? 'В сброс · ' : 'Под стопку · ') + move.label
      preview.flights.push(putAway(tile, kind === 'discard' ? 'discard' : 'deck'))
    }
    return preview
  }
  if (kind === 'draw' || kind === 'drawExtra') {
    // If the deck runs out, wait for the real recycle and subsequent draws.
    preview.backs = Math.min(before.left, kind === 'draw' ? 2 : 3)
    view.left -= preview.backs
    mine({ count: me.count + preview.backs })
    for (let i = 0; i < preview.backs; i++) {
      preview.flights.push({ sprite: 'back', id: '', from: 'deck', to: `back:${i}`,
        at: i * 100, duration: 440, reveal: true })
    }
    return preview
  }

  if (kind === 'walk' && cell && board[cell]) mine({ pos: cell })
  else if (kind === 'exit') mine({ pos: null })
  else if ((kind === 'shift' || kind === 'slide') && from && cell && board[from] && !board[cell]) {
    const shifted = { ...board, [cell]: board[from] }
    delete shifted[from]
    view.board = shifted
    view.players = players.map(p => p.pos === from ? { ...p, pos: cell } : p)
    view.diseases = before.diseases.map(d => d.pos === from ? { ...d, pos: cell } : d)
  } else if (kind === 'marker' && cell && board[cell] && markerTo && board[markerTo]) {
    const { owner, ...square } = board[cell]
    if (owner !== active) return
    view.board = { ...board, [cell]: square, [markerTo]: { ...board[markerTo], owner } }
  } else if (kind === 'push' && disease && cell && board[cell]) {
    view.diseases = before.diseases.map(d => d.id === disease ? { ...d, pos: cell } : d)
  } else if (kind === 'shoot') {
    view.roll = []
  } else if (kind === 'passTile') {
    // The chosen tile stays in the hand until all joint answers are in.
    preview.label = 'Передача соседу · ' + move.label
  } else if (kind === 'reveal' && tile && me.hand.includes(tile)) {
    preview.label = 'Показ квадрата · ' + move.label
  } else {
    // A step can move another player's piece. The destination alone does
    // not tell us whose, so keep the board and show the selected label.
    return preview
  }
  preview.flights = flights(before, move, view)
  return preview
}

// Called only for a receipt matching the submitted move. Consume each
// previewed flight once, keeping any new effects in their relative order.
export function remainingFlights(preview: Preview, confirmed: Flight[]): Flight[] {
  const shown = [...preview.flights]
  const remaining = confirmed.filter(f => {
    const draw = f.sprite === 'square' && f.from === 'deck' && f.to.startsWith('tile:')
    const index = shown.findIndex(p => draw ? p.sprite === 'back' && p.from === 'deck' :
      p.sprite === f.sprite && p.id === f.id && p.from === f.from && p.to === f.to)
    if (index < 0) return true
    shown.splice(index, 1)
    return false
  })
  if (!remaining.length || remaining.length === confirmed.length) return remaining
  const start = Math.min(...remaining.map(f => f.at))
  return remaining.map(f => ({ ...f, at: f.at - start }))
}
