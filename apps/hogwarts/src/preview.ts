import { cards } from './catalog.js'
import type { View } from './game.js'

// Draws, rewards and the next decision are known only after the host accepts.
// Only project a card already visible at the selected position.
export function preview(v: View, id: string) {
  const move = v.moves.find(m => m.id === id)
  if (!move) return
  const label = move.kind === 'play' ? 'Разыгрываем «' + move.label + '»' : move.label
  const pending = label + ' · Ждём подтверждения…'
  const { card, index, kind } = move
  const p = v.players[v.active]!
  if (!card || index === undefined || !['play', 'discard', 'buy'].includes(kind)) return { view: v, pending }
  const buying = kind === 'buy'
  if ((buying ? v.market : p.hand)[index] !== card) return
  const sorting = buying && cards[card]!.kind === 'ally' && p.played.includes('hat')
  const target = sorting ? '.command' : kind === 'play' ? '[data-ui=played]' : '[data-ui=discard]'
  const players = [...v.players]
  players[v.active] = {
    ...p, hand: buying ? p.hand : p.hand.filter((_, i) => i !== index),
    played: kind === 'play' ? [...p.played, card] : p.played,
    discard: sorting || kind === 'play' ? p.discard : [...p.discard, card],
  }
  const market = buying ? v.market.map((c, i) => i === index ? null : c) : v.market
  return { view: { ...v, players, market, moves: [] }, pending, target }
}
