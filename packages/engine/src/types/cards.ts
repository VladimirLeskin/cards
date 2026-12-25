import type { PlayerId, CardId, Tagged, ReadData, Catalog, Named, CardInstance, Zone, State, Api, Step, Fact, Position, At } from './state.js'
export type Ctx<S extends State> = {
  readonly state: Position<S>
  readonly cards: Catalog<CardDefinition<S>>
  readonly resources: Catalog<Named>
  readonly phases: Catalog<Named>
}
export type AbilityRef = { readonly cardId: CardId; readonly abilityId: string }
export type ZoneScope = { readonly zoneKinds: readonly [string, ...string[]] }
export type AbilityContext<S extends State> = Ctx<S> & {
  readonly source: ReadData<CardInstance>
  readonly sourceZone: ReadData<Zone>
}
export type Activation<S extends State> = AbilityContext<S> & {
  readonly actorId: PlayerId
  readonly action: ReadData<Api<S>['action']>
}
export type Reaction<S extends State, K extends Fact<S>['kind']> =
  AbilityContext<S> & { readonly event: ReadData<At<Fact<S>, K>> }
export type Query<S extends State> = Api<S> extends { query: infer Q extends Tagged } ? ReadData<Q> : never
export type Calculation<S extends State> = AbilityContext<S> & { readonly query: Query<S> }
export type Ordering<S extends State> =
  | { readonly kind: 'triggered'; readonly event: ReadData<Fact<S>> }
  | { readonly kind: 'passive'; readonly query: Query<S> }
export type OrderAbilities<S extends State> =
  (s: Position<S>, cause: Ordering<S>, refs: readonly AbilityRef[]) => readonly AbilityRef[]
export type AbilityBody<S extends State, C> = {
  readonly condition?: (ctx: C) => boolean
  readonly effects: ReadData<Step<S>[]> | ((ctx: C) => readonly Step<S>[])
}
export type Triggered<S extends State> = {
  [K in Fact<S>['kind']]: {
    readonly kind: 'triggered'
    readonly on: K
    readonly scope: ZoneScope | (At<Fact<S>, K> extends { cardId?: CardId } ? 'eventCard' : never)
  } & AbilityBody<S, Reaction<S, K>>
}[Fact<S>['kind']]
export type Passive<S extends State> = [Query<S>] extends [never] ? never : {
  readonly kind: 'passive'
  readonly scope: ZoneScope
  readonly condition?: (ctx: Calculation<S>) => boolean
  readonly modify: (ctx: Calculation<S>, value: number) => number
}
export type Ability<S extends State> = { readonly id: string } & (
  | { readonly kind: 'activated'; readonly scope: ZoneScope } & AbilityBody<S, Activation<S>>
  | Triggered<S>
  | Passive<S>
)
export type CardDefinition<S extends State> = Named & {
  readonly text: string
  readonly tags: readonly string[]
  readonly data: ReadData<Api<S>['cardData']>
  readonly abilities: readonly Ability<S>[]
}
