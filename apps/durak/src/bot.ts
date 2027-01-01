import type { Card, Move, View } from './game.js'

// Use only the same information as the human at this seat. Prefer matching
// ranks when attacking, and hold back trumps while the stock is still deep.
export function chooseBotMove(view: View): Move {
  const cost = (c: Card) => {
    const pair = view.phase === 'lead' && view.hand.some(k => k.rank === c.rank && k.id !== c.id)
    return c.rank + (c.suit === view.trump ? 16 : 0) - (pair ? 2 : 0)
  }
  const playable = view.moves.flatMap(move => {
    const card = view.hand.find(c => c.id === move.cardId)
    return card ? [{ card, move }] : []
  }).sort((a, b) => cost(a.card) - cost(b.card))
  const best = playable[0]
  const pass = view.moves.find(m => m.kind === 'finish' || m.kind === 'take')
  if (!best) {
    if (!pass) throw Error('Сейчас нет доступных действий')
    return pass
  }
  if (pass?.kind === 'finish' && best.card.suit === view.trump && view.deckCount > 6) return pass
  return best.move
}
