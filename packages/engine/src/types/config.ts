import type { PlayerId, CardId, Tagged, ReadData, Catalog, Named, Turn, Outcome, BuiltinEffect, BuiltinEvent, Single, Joint, PlayerInput, MatchState, State, Api, SeatInput, ExtraEffect, Step, Position, Initial, At, Inspect } from './state.js'
import type { Ctx, OrderAbilities, CardDefinition } from './cards.js'
export type Plan<S extends State> = { turn?: ReadData<Turn>; effects: readonly Step<S>[] }
export type SetupContext<S extends State> = {
  readonly seed: number
  readonly seats: readonly { readonly id: PlayerId; readonly name: string; readonly input: ReadData<SeatInput<S>> }[]
  nextCardId(): CardId
  shuffle<T>(items: readonly T[]): T[]
}
export type CreateOptions<S extends State> = { seed: number; players: readonly SeatInput<S>[] }
export type SubmitResult = { ok: true } | { ok: false; code: 'invalidAction' | 'matchFinished' | 'ruleError' }
export type Path = readonly (string | number)[]
export type Issue = (...path: (string | number)[]) => false
export type Check<T, Input = unknown> = (value: Input, issue: Issue) => value is Input & T
export type ActionRule<S extends State, A extends Tagged> = {
  validate: Check<A>
  candidates: (s: Position<S>, p: PlayerId) => readonly A[]
  allowed: (s: Position<S>, p: PlayerId, a: ReadData<A>) => boolean
  plan: (s: Position<S>, p: PlayerId, a: ReadData<A>) => Plan<S>
}
export type Actions<S extends State, A extends Tagged = Api<S>['action']> =
  [A] extends [never] ? Record<string, never> : { [K in A['kind']]: ActionRule<S, At<A, K>> }
type Declared<S extends State> = Api<S> extends { mutable: infer K extends string } ? K : never
type Reserved = keyof State | keyof Object | '__proto__' | 'prototype'
type Mutable<S extends State> = Extract<Declared<S>, Exclude<keyof S, Reserved>>
type FieldRules<S extends State> =
  [Declared<S>] extends [never] ? { mutableFields?: never }
    : string extends Declared<S> ? never
    : [Declared<S>] extends [Mutable<S>] ? { mutableFields: { [K in Mutable<S>]: Check<S[K]> } }
    : never
export type Changes<S extends State> = {
  changes: readonly BuiltinEffect[]
  events?: readonly Api<S>['event'][]
  fields?: [Mutable<S>] extends [never] ? never : { [K in Mutable<S>]?: S[K] }
  decision?: never
}
export type Ask<D> = { decision: D; changes?: never; events?: never; fields?: never }
export type Answers = readonly { readonly playerId: PlayerId; readonly key: string }[]
export type Handler<S extends State, E extends Tagged> = { validate: Check<E> } & (
  | { resolve: (ctx: Ctx<S>, e: ReadData<E>) => Changes<S> | Ask<Single<ExtraEffect<S>>>
      complete?: never }
  | { resolve: (ctx: Ctx<S>, e: ReadData<E>) => Changes<S> | Ask<Single<ExtraEffect<S>> | Joint>
      complete: (ctx: Ctx<S>, e: ReadData<E>, answers: Answers) => Changes<S> }
)
export type Handlers<S extends State, E extends Tagged = ExtraEffect<S>> =
  { [K in E['kind']]: Handler<S, At<E, K>> }
export type Events<S extends State, F extends Tagged = Api<S>['event']> = {
  [K in F['kind']]: {
    validate: Check<At<F, K>>
    view: (fact: ReadData<At<F, K>>, viewer: PlayerId) => Api<S>['view']['history'][number] | null
  }
}
export type ValidKinds<U extends Tagged, Reserved extends string> =
  string extends U['kind'] ? never : [Extract<U['kind'], Reserved>] extends [never] ? unknown : never
type Config<S extends State> = {
  name: string
  playerCount: { min: number; max: number }
  cards: Catalog<CardDefinition<S>>
  resources: Catalog<Named>
  phases: Catalog<Named>
  setup: (ctx: SetupContext<S>) => Initial<S>
  actions: Actions<S>
  orderAbilities?: OrderAbilities<S>
  advance: (s: Position<S>) => Plan<S> | null
  outcome: (s: Position<S>) => ReadData<Outcome> | null
  view: (s: Position<S>, viewerId: PlayerId) => ReadData<Api<S>['view']>
  validateState: Check<Position<S>, Inspect<S>>
  // The default preserves existing seeded replays. Uniform shuffles use the same
  // rejection sampling as dice, during both setup and play.
  shuffleMode?: 'scaled' | 'uniform'
  maxAutoSteps?: number
}

// At the dispatch boundary the specific game is unknown. Its validated
// discriminants select a rule before we pass it a value.
export type Rules = Config<State> & {
  mutableFields?: Catalog<Check<unknown>>
  validateSeat?: Check<PlayerInput>
  effectHandlers?: Handlers<State>
  events?: Events<State>
}

export type GameConfig<S extends State = MatchState> = Config<S>
  & FieldRules<S>
  & (Api<S> extends { seat: PlayerInput } ? { validateSeat: Check<SeatInput<S>> } : { validateSeat?: never })
  & ([ExtraEffect<S>] extends [never] ? { effectHandlers?: never } : { effectHandlers: Handlers<S> })
  & ([Api<S>['event']] extends [never] ? { events?: never } : { events: Events<S> })
  & ValidKinds<Api<S>['action'], 'choose'>
  & ValidKinds<ExtraEffect<S>, BuiltinEffect['kind']>
  & ValidKinds<Api<S>['event'], BuiltinEvent['kind']>
