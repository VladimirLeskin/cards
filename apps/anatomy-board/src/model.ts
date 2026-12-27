import type { Action, BuiltinEffect, BuiltinEvent, Changes, MatchView, MatchState, Position } from '@deckforge/engine'
import type { BoardState, Choice, Move, Phase, Reason, Result, Task, stats } from './rules.js'
import type { Board } from './geometry.js'

export type Seat = { name: string; hero: string }
export type Placement = { cardId: string; hidden?: boolean; owner?: number }
export type Command = { revision: number } & (
  | { kind: 'stay' | 'diseases' | 'draw' | 'drawExtra' | 'exit' | 'power' }
  | { kind: 'walk'; cell: string }
  | { kind: 'shift'; from: string; cell: string }
  | { kind: 'build'; cardId: string; cell: string; focusId?: string }
  | { kind: 'shoot'; cardId: string }
)
export type Effect =
  | { kind: 'begin' | 'close' | 'exchange' | 'toggle' | 'firstHeart' }
  | { kind: 'moveHero'; seat: number; cell: string | null; label: string }
  | { kind: 'shift'; from: string; cell: string; label: string }
  | { kind: 'build'; cardId: string; cell: string; focusId?: string }
  | { kind: 'shoot'; cardId: string; count: number }
  | { kind: 'kill'; cardId: string }
  | { kind: 'take'; cell?: string }
  | { kind: 'announceDraw'; count: number }
  | { kind: 'ask'; task: Task }
  | { kind: 'answer'; task: Task; choice: Choice }
export type Event =
  | { kind: 'log'; text: string }
  | { kind: 'tileBuilt'; cardId: string; cell: string; focusId?: string }
  | { kind: 'trackPlaced'; cardId: string; cell: string }
  | { kind: 'deckRecycled' }
  | { kind: 'shot'; cardId: string; roll: number[] }
  | { kind: 'defeated' | 'resolved'; cardId: string }
  | { kind: 'finished'; reason: Reason }
export type Visible =
  | Extract<BuiltinEvent, { kind: 'resourceChanged' | 'diceRolled' | 'zoneShuffled' }>
  | { kind: 'cardDrawn' | 'cardMoved'; fromZoneId: string; toZoneId: string; tile?: string; cell?: string }
  | { kind: 'deckRecycled' }
  | { kind: 'tileBuilt'; tile: string; cell: string }
  | { kind: 'finished'; reason: Reason }

type PlayerView = {
  id: string; name: string; hero: string; pos: string | null; points: number; count: number
  hand: string[]; plan?: string
}
export type Table = Omit<MatchView, 'players' | 'history'> &
  Pick<BoardState, 'advanced' | 'owner' | 'roll' | 'initiative' | 'reaction' | 'diseases' | 'countdown' | 'effects' | 'usePower'> & {
  active: number; phase: Phase; prompt: string; history: Visible[]; recycled: boolean; log: string[]; result: Result | null
  board: Board; players: PlayerView[]; stats: ReturnType<typeof stats>
  left: number; discarded: number; reactionsLeft: number; transferTo?: number; exactSteps?: number
  trackFrom?: string; markerTo?: string; washFrom?: string
}
export type ParkState = MatchState<Effect, {
  action: Command; event: Event; seat: Seat; view: Table; cardData: { points?: number }
  mutable: 'placements' | 'positions' | 'infections' | 'shifted'
}> & {
  readonly advanced: boolean
  placements: Record<string, Placement>
  positions: (string | null)[]
  infections: Record<string, string>
  shifted: string[]
  counters: Record<string, number>
}
export type S = Position<ParkState>
export type Step = Effect | BuiltinEffect
export type Change = Changes<ParkState>
export type Button = Move & { action: Action<ParkState> }

export const zone = (s: S, z: string) => s.zones[z]!.cardIds
export const top = (s: S, z: string) => zone(s, z).at(-1)
export const def = (s: S, id: string) => s.cards[id]!.definitionId
export const contents = (s: S, z: string) => zone(s, z).map(id => def(s, id))
export const owner = (s: S) => s.turn.playerIds[0]!
export const seat = (s: S) => s.order.indexOf(owner(s))
export const actor = (s: S) => s.pending?.kind === 'single' ? s.pending.playerId :
  s.pending?.requests.find(r => r.answerId === null)?.playerId ?? owner(s)
export const hand = (s: S) => owner(s) + ':hand'
export const at = (s: S, z: string, definition: string) => zone(s, z).find(id => def(s, id) === definition)!
export const dieValue = (s: S, id: string) => {
  const d = s.dice![id]!
  return d.faces[d.faceIndex!] as number
}
export const initiative = (s: S) => s.order.map(id => dieValue(s, 'first:' + id))
export const shot = (s: S, count: number) => Array.from({ length: count }, (_, i) => dieValue(s, 'shot:' + i))
export const finalTurns = (s: S) => s.counters.heartTurn ? s.order.map(p => s.counters['left:' + p] ?? 0) : []

// Only a derived projection for the spatial rules. Zone membership and every
// player's score always come from the current engine position.
export function read(s: S): BoardState {
  const board: Board = {}
  for (const [cell, { cardId, ...placement }] of Object.entries(s.placements)) {
    board[cell] = { tile: def(s, cardId), ...placement }
  }
  return {
    board, owner: seat(s), turn: s.turn.number, advanced: s.advanced,
    players: s.order.map((p, i) => ({
      hero: def(s, top(s, p + ':hero')!), pos: s.positions[i]!, hand: contents(s, p + ':hand'),
      points: s.players[p]!.resources.points!, ...(s.advanced ? { plan: def(s, top(s, p + ':plan')!) } : {}),
    })),
    diseases: zone(s, 'diseases').map(id => ({ id: def(s, id), pos: s.infections[id]! })),
    effects: zone(s, 'effects').map(id => ({
      id: def(s, id), seat: s.order.indexOf(s.cards[id]!.ownerId!), turn: s.cards[id]!.counters.turn!,
    })),
    reaction: contents(s, 'reaction')[0] ?? null, support: !!s.counters.support, usePower: !!s.counters.usePower,
    roll: shot(s, s.counters.rollCount!), initiative: initiative(s), shifted: s.shifted.map(id => def(s, id)),
    countdown: s.counters.heartTurn ? finalTurns(s).reduce((a, b) => a + b, 0) : null,
  }
}

export const log = (text: string): Event => ({ kind: 'log', text })
export const finish = (reason: Reason): Event => ({ kind: 'finished', reason })
export const ask = (task: Task): Effect => ({ kind: 'ask', task })
export const draw = (count: number): Step[] => Array.from({ length: count }, () => ({ kind: 'take' }))
export const react = (): BuiltinEffect => ({ kind: 'draw', fromZoneId: 'reactions', toZoneId: 'reaction' })
export const change = (key: string, delta: number): BuiltinEffect => ({ kind: 'changeCounter', key, delta })
export const set = (s: S, key: string, n: number) => change(key, n - (s.counters[key] ?? 0))
export const points = (s: S, delta: number, playerId = owner(s)): BuiltinEffect => ({
  kind: 'changeResource', resourceId: 'points', playerId,
  delta: Math.max(-s.players[playerId]!.resources.points!, delta),
})
export const move = (cardId: string, fromZoneId: string, toZoneId: string, position: 'top' | 'bottom' = 'top'): BuiltinEffect =>
  ({ kind: 'moveCard', cardId, fromZoneId, toZoneId, position })
export const assign = (cardId: string, ownerId: string | null): BuiltinEffect => ({ kind: 'setCardOwner', cardId, ownerId })
export const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
export const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0
export const natural = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
export const cell = (v: unknown): v is string => text(v) && /^-?\d+,-?\d+$/.test(v)
export const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false
  return Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k =>
    Object.hasOwn(b, k) && same(Reflect.get(a, k), Reflect.get(b, k)))
}
