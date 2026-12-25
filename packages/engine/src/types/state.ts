export type PlayerId = string
export type CardId = string
export type ZoneId = string
export type Tagged = { kind: string }
export type ReadData<T> = T extends object ? { readonly [K in keyof T]: ReadData<T[K]> } : T
export type Catalog<T> = Readonly<Record<string, T>>
export type Named = { readonly id: string; readonly name: string }
export type Player = Named & { teamId?: string; resources: Record<string, number> }
export type CardInstance = { id: CardId; definitionId: string; ownerId?: PlayerId; counters: Record<string, number> }
export type Zone = { id: ZoneId; kind: string; ownerId?: PlayerId; cardIds: CardId[] }
export type Turn = { number: number; playerIds: PlayerId[]; phaseId?: string }
export type TokenPile = { supply: number; holders: Record<PlayerId, number> }
export type Dice = { id: string; faces: readonly (string | number)[]; faceIndex: number | null }
export type Outcome = { reason: string } & (
  | { kind: 'victory'; winnerIds: readonly [PlayerId, ...PlayerId[]] }
  | { kind: 'defeat' | 'draw' }
)
export type Move = { fromZoneId: ZoneId; toZoneId: ZoneId }
export type BuiltinEffect =
  | { kind: 'moveCard'; cardId: CardId; position: 'top' | 'bottom' | number } & Move
  | { kind: 'draw' } & Move
  | { kind: 'shuffle'; zoneId: ZoneId }
  | { kind: 'setCardOwner'; cardId: CardId; ownerId: PlayerId | null }
  | { kind: 'changeResource'; playerId: PlayerId; resourceId: string; delta: number }
  | { kind: 'changeCounter'; key: string; delta: number; cardId?: CardId }
  | { kind: 'moveToken'; tokenId: string; from: PlayerId | null; to: PlayerId | null; amount: number }
  | { kind: 'rollDice'; diceId: string }
export type Transfer = Move & { cardId: CardId; fromIndex: number; toIndex: number }
export type BuiltinEvent = Readonly<
  | { kind: 'cardMoved' } & Transfer
  | { kind: 'cardDrawn' } & Transfer
  | { kind: 'zoneShuffled'; zoneId: ZoneId }
  | { kind: 'cardOwnerChanged'; cardId: CardId; before: PlayerId | null; after: PlayerId | null }
  | { kind: 'resourceChanged'; playerId: PlayerId; resourceId: string; before: number; after: number }
  | { kind: 'counterChanged'; key: string; cardId?: CardId; before: number; after: number }
  | { kind: 'tokensMoved'; tokenId: string; from: PlayerId | null; to: PlayerId | null; amount: number }
  | { kind: 'diceRolled'; diceId: string; faceIndex: number }
>
export type Choose = { kind: 'choose'; decisionId: string; optionId: string }
export type Effect<E extends Tagged> = BuiltinEffect | E
export type Single<E extends Tagged> = {
  kind: 'single'; playerId: PlayerId; prompt: string
  options: { id: string; label: string; effects: Effect<E>[] }[]
}
export type JointRequest = {
  playerId: PlayerId; prompt: string
  options: { id: string; label: string; key: string }[]
}
export type Joint = { kind: 'joint'; requests: JointRequest[] }
export type Decision<E extends Tagged> = { id: string } & (
  | Single<E>
  | { kind: 'joint'; source: E; requests: (JointRequest & { answerId: string | null })[] }
)
export type PlayerInput = { name: string }
export type MatchView = {
  viewerId: PlayerId; players: readonly Named[]; turn: ReadData<Turn>
  zones: object; outcome: ReadData<Outcome> | null; history: readonly object[]
  decision: null | { status: 'waiting'; playerId?: PlayerId }
    | { status: 'choose'; decisionId: string; prompt: string; options: readonly { id: string; label: string }[] }
}
export type GameTypes = {
  action: Tagged; event: Tagged; cardData: object; seat?: PlayerInput; view: MatchView; query?: Tagged
  mutable?: string
}
export type Defaults = { action: never; event: never; cardData: object; view: MatchView }
declare const types: unique symbol
export interface MatchState<E extends Tagged = never, T extends GameTypes = Defaults> {
  readonly [types]?: { api: T; effect: E }
  players: Record<PlayerId, Player>
  order: PlayerId[]
  cards: Record<CardId, CardInstance>
  zones: Record<ZoneId, Zone>
  turn: Turn
  pending: Decision<E> | null
  queue: Effect<E>[]
  outcome: Outcome | null
  rng: number
  nextId: number
  history: (BuiltinEvent | T['event'])[]
  counters?: Record<string, number>
  tokens?: Record<string, TokenPile>
  dice?: Record<string, Dice>
}
export type State = MatchState<Tagged, GameTypes>
export type Api<S extends State> = NonNullable<S[typeof types]>['api']
export type SeatInput<S extends State> = Api<S> extends { seat: infer I extends PlayerInput } ? I : PlayerInput
export type ExtraEffect<S extends State> = NonNullable<S[typeof types]>['effect']
export type Step<S extends State> = S['queue'][number]
export type Fact<S extends State> = S['history'][number]
export type Position<S extends State> = ReadData<Omit<S, typeof types>>
export type Snapshot<S extends State> = Position<S>
export type Action<S extends State> = ReadData<Api<S>['action'] | Choose>
export type Initial<S extends State> =
  Omit<S, typeof types | 'rng' | 'nextId' | 'history' | 'outcome' | 'pending' | 'queue'> &
  { queue?: readonly Step<S>[] }
export type At<U extends Tagged, K extends U['kind']> = U & { kind: K }
export type Inspect<S extends State> = ReadData<Omit<MatchState<ExtraEffect<S>, Api<S>>, typeof types>>
  & { readonly [K in Exclude<keyof S, keyof State>]?: unknown }
