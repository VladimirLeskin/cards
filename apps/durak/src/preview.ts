import type { View } from './game.js'

// The guest may show a known card on the table immediately. A refill, the
// next actor and the end of the deal always come from the host.
export function projectPending(v: View, pendingId?:string): View {
  if (!pendingId) return v
  const move = v.moves.find(m=>m.id===pendingId)
  const card = move?.cardId && v.hand.find(c=>c.id===move.cardId)
  if (card) return { ...v, moves:[], hand:v.hand.filter(c=>c!==card), table:[...v.table,card] }
  if (move?.kind==='take') return { ...v, moves:[], table:[], hand:[...v.hand,...v.table] }
  if (move?.kind==='finish' && v.canFinish) return { ...v, moves:[], table:[], discardCount:v.discardCount+v.table.length }
  return { ...v, moves:[] }
}
