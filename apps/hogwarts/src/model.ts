import type { Action, BuiltinEffect, BuiltinEvent, MatchState, MatchView, Position } from '@deckforge/engine'
import { heroes, locations, type HeroId } from './catalog.js'

export type Seat = { name: string; hero: HeroId }
export type Command =
  | { kind: 'revealDarkArts'; revision: number }
  | { kind: 'resolveVillain'; revision: number }
  | { kind: 'playCard'; revision: number; cardId: string }
  | { kind: 'attack'; revision: number; cardId: string }
  | { kind: 'buyCard'; revision: number; cardId: string }
  | { kind: 'endTurn'; revision: number }

export type Reason = 'stun' | 'flipendo'
export type Event =
  | { kind: 'log'; text: string }
  | { kind: 'forcedDiscarded'; cardId: string; reason: Reason }
  | { kind: 'villainActivated'; cardId: string }
  | { kind: 'villainDefeated'; cardId: string }
export type Effect =
  | { kind: 'note'; text: string }
  | { kind: 'reveal' }
  | { kind: 'activate'; cardId: string }
  | { kind: 'hurt'; amount: number; source: string }
  | { kind: 'influence' }
  | { kind: 'askDiscard'; reason: Reason; count: number }
  | { kind: 'discard'; reason: Reason; cardId: string }
  | { kind: 'drawOne'; playerId: string }
  | { kind: 'askReward'; cardId: string }
  | { kind: 'purchase'; cardId: string }
  | { kind: 'placeAlly'; cardId: string }
  | { kind: 'strike'; cardId: string }
  | { kind: 'cleanup' }
export type Step = Effect | BuiltinEffect
export type Phase = 'dark' | 'villain' | 'action' | 'discard' | 'choice' | 'finished'
type Transfer = Extract<BuiltinEvent, { kind: 'cardDrawn' | 'cardMoved' }>
type VisibleEvent = Event | Exclude<BuiltinEvent, Transfer> | Omit<Transfer, 'fromIndex' | 'toIndex'>
export type Table = Omit<MatchView, 'players' | 'zones' | 'history'> & {
  difficulty: number; owner: number; active: number; phase: Phase; prompt: string
  location: number; influence: number; villain: string | null; damage: number
  defeated: string[]; event: string | null; eventDiscard: string[]; market: (string | null)[]
  eventsLeft: number; villainsLeft: number; marketLeft: number
  result: 'victory' | 'defeat' | null; log: string[]
  history: VisibleEvent[]; zones: Record<string, readonly string[]>
  players: {
    id: string; name: string; hero: HeroId; health: number; attack: number; seals: number
    deck: number; hand: string[]; played: string[]; discard: string[]
  }[]
}
export type State = MatchState<Effect, {
  action: Command; event: Event; seat: Seat; view: Table
  cardData: { cost?: number; health?: number; limit?: number }
  query: { kind: 'damage'; playerId: string }
}> & { readonly difficulty: number }
export type S = Position<State>
export type Move = {
  id: string; action: Action<State>; label: string; card?: string; index?: number
  kind: 'dark' | 'villain' | 'play' | 'buy' | 'attack' | 'end' | 'choice' | 'discard'
}

export const market = Array.from({ length: 6 }, (_, i) => 'market:' + i)
export const personal = ['hand', 'deck', 'discard', 'played', 'purchase', 'hero'] as const
export const active = (s: S) => s.turn.playerIds[0]!
export const zone = (s: S, id: string) => s.zones[id]!.cardIds
export const top = (s: S, id: string) => zone(s, id).at(-1)
export const definition = (s: S, cardId: string) => s.cards[cardId]!.definitionId
export const contents = (s: S, id: string) => zone(s, id).map(cardId => definition(s, cardId))
export const resource = (s: S, id: string, key: 'health' | 'seals' | 'attack') => s.players[id]!.resources[key]!
export const counter = (s: S, id: string, key: 'damage' | 'influence') => s.cards[id]!.counters[key] ?? 0
export const site = (s: S) => locations.find(l => l.id === definition(s, top(s, 'location')!))!
export const full = (s: S) => counter(s, top(s, 'location')!, 'influence') >= site(s).limit
export const heroOf = (s: S, p: string) => definition(s, top(s, p + ':hero')!) as HeroId

export const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
export const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0
export const hero = (id: unknown): id is HeroId => text(id) && Object.hasOwn(heroes, id)
export const natural = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
export const difficultyLevel = (v: unknown): v is number => natural(v) && v <= 3
export const reason = (v: unknown): v is Reason => v === 'stun' || v === 'flipendo'

// Reject additional data, including amounts or destinations sent with a player command.
export function check<const K extends string, T extends Record<string, unknown> = Record<never, never>>(
  kind: K, fields?: { [P in keyof T]: (v: unknown) => v is T[P] },
) {
  const keys = Object.keys(fields ?? {})
  return (v: unknown): v is { kind: K } & T => record(v) && v.kind === kind &&
    Object.keys(v).length === keys.length + 1 && keys.every(k => Object.hasOwn(v, k) && fields![k]!(v[k]))
}

export const move = (cardId: string, fromZoneId: string, toZoneId: string): BuiltinEffect =>
  ({ kind: 'moveCard', cardId, fromZoneId, toZoneId, position: 'top' })
export const change = (playerId: string, resourceId: 'health' | 'seals' | 'attack', delta: number): BuiltinEffect =>
  ({ kind: 'changeResource', playerId, resourceId, delta })
export const heal = (s: S, playerId: string, amount: number) => {
  const health = resource(s, playerId, 'health')
  return change(playerId, 'health', health ? Math.min(amount, 10 - health) : 0)
}
export const drawOne = (playerId: string): Effect => ({ kind: 'drawOne', playerId })
export const note = (text: string): Effect => ({ kind: 'note', text })
export const log = (text: string): Event => ({ kind: 'log', text })
