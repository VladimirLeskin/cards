// Проект контракта Deckforge. Только tsc --noEmit, без реализации движка.
export {}

type PlayerId = string
type CardId = string
type ZoneId = string
type Tagged = { kind: string }
type ReadData<T> = T extends object ? { readonly [K in keyof T]: ReadData<T[K]> } : T
type Catalog<T> = Readonly<Record<string, T>>
type Named = { readonly id: string; readonly name: string }
type Player = Named & { teamId?: string; resources: Record<string, number> }
type CardInstance = { id: CardId; definitionId: string; ownerId?: PlayerId; counters: Record<string, number> }
type Zone = { id: ZoneId; kind: string; ownerId?: PlayerId; cardIds: CardId[] }
type Turn = { number: number; playerIds: PlayerId[]; phaseId?: string }
type TokenPile = { supply: number; holders: Record<PlayerId, number> }
type Dice = { id: string; faces: readonly (string | number)[]; faceIndex: number | null }
type Outcome = { reason: string } & (
  | { kind: 'victory'; winnerIds: readonly [PlayerId, ...PlayerId[]] }
  | { kind: 'defeat' | 'draw' }
)

// Предложенные контракты восьми операций и их фактов описаны в ../builtin-effects.md.
type Move = { fromZoneId: ZoneId; toZoneId: ZoneId }
type BuiltinEffect =
  | { kind: 'moveCard'; cardId: CardId; position: 'top' | 'bottom' | number } & Move
  | { kind: 'draw' } & Move
  | { kind: 'shuffle'; zoneId: ZoneId }
  | { kind: 'setCardOwner'; cardId: CardId; ownerId: PlayerId | null }
  | { kind: 'changeResource'; playerId: PlayerId; resourceId: string; delta: number }
  | { kind: 'changeCounter'; key: string; delta: number; cardId?: CardId }
  | { kind: 'moveToken'; tokenId: string; from: PlayerId | null; to: PlayerId | null; amount: number }
  | { kind: 'rollDice'; diceId: string }
type Transfer = Move & { cardId: CardId; fromIndex: number; toIndex: number }
type BuiltinEvent = Readonly<
  | { kind: 'cardMoved' } & Transfer
  | { kind: 'cardDrawn' } & Transfer
  | { kind: 'zoneShuffled'; zoneId: ZoneId }
  | { kind: 'cardOwnerChanged'; cardId: CardId; before: PlayerId | null; after: PlayerId | null }
  | { kind: 'resourceChanged'; playerId: PlayerId; resourceId: string; before: number; after: number }
  | { kind: 'counterChanged'; key: string; cardId?: CardId; before: number; after: number }
  | { kind: 'tokensMoved'; tokenId: string; from: PlayerId | null; to: PlayerId | null; amount: number }
  | { kind: 'diceRolled'; diceId: string; faceIndex: number }
>

type Choose = { kind: 'choose'; decisionId: string; optionId: string }
type Effect<E extends Tagged> = BuiltinEffect | E
type Single<E extends Tagged> = {
  kind: 'single'; playerId: PlayerId; prompt: string
  options: { id: string; label: string; effects: Effect<E>[] }[]
}
type JointRequest = {
  playerId: PlayerId; prompt: string
  options: { id: string; label: string; key: string }[]
}
type Joint = { kind: 'joint'; requests: JointRequest[] }
type Decision<E extends Tagged> = { id: string } & (
  | Single<E>
  | { kind: 'joint'; source: E; requests: (JointRequest & { answerId: string | null })[] }
)

// Связь между типами приложения. У символа нет значения в исполняемом коде.
type PlayerInput = { name: string }
type MatchView = {
  viewerId: PlayerId; players: readonly Named[]; turn: ReadData<Turn>
  zones: object; outcome: ReadData<Outcome> | null; history: readonly object[]
  decision: null | { status: 'waiting'; playerId?: PlayerId }
    | { status: 'choose'; decisionId: string; prompt: string; options: readonly { id: string; label: string }[] }
}
type GameTypes = {
  action: Tagged; event: Tagged; cardData: object; seat?: PlayerInput; view: MatchView; query?: Tagged
}
type Defaults = { action: never; event: never; cardData: object; view: MatchView }
declare const types: unique symbol
interface MatchState<E extends Tagged = never, T extends GameTypes = Defaults> {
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
// Общий предел для параметра S допускает все игры, включая игры без расширений.
type State = MatchState<Tagged, GameTypes>
type Api<S extends State> = NonNullable<S[typeof types]>['api']
type SeatInput<S extends State> = Api<S> extends { seat: infer I extends PlayerInput } ? I : PlayerInput
type ExtraEffect<S extends State> = NonNullable<S[typeof types]>['effect']
type Step<S extends State> = S['queue'][number]
type Fact<S extends State> = S['history'][number]
type Position<S extends State> = ReadData<Omit<S, typeof types>>
type Snapshot<S extends State> = Position<S>
type Action<S extends State> = ReadData<Api<S>['action'] | Choose>
type Plan<S extends State> = { turn?: ReadData<Turn>; effects: readonly Step<S>[] }
type Initial<S extends State> =
  Omit<S, typeof types | 'rng' | 'nextId' | 'history' | 'outcome' | 'pending' | 'queue'> &
  { queue?: readonly Step<S>[] }
type SetupContext<S extends State> = {
  readonly seed: number
  readonly seats: readonly { readonly id: PlayerId; readonly name: string; readonly input: ReadData<SeatInput<S>> }[]
  nextCardId(): CardId
  shuffle<T>(items: readonly T[]): T[]
}
type CreateOptions<S extends State> = { seed: number; players: readonly SeatInput<S>[] }
type SubmitResult = { ok: true } | { ok: false; code: 'invalidAction' | 'matchFinished' | 'ruleError' }
type Path = readonly (string | number)[]
declare class GameError extends Error {
  constructor(code: GameError['code'], path?: Path)
  readonly code: 'invalidConfig' | 'invalidOptions' | 'invalidSnapshot' | 'invalidPlayer' | 'ruleError'
  readonly path?: Path
}
declare function playerIdForSeat(index: number): PlayerId
declare function isAction<S extends State>(config: GameConfig<S>, value: unknown): value is Action<S>
declare class Game<S extends State = MatchState> {
  constructor(config: GameConfig<S>)
  readonly name: string
  readonly playerCount: Readonly<{ min: number; max: number }>
  readonly cards: Catalog<CardDefinition<S>>
  readonly resources: Catalog<Named>
  readonly phases: Catalog<Named>
  createMatch(options: CreateOptions<S>): Match<S>
  restoreMatch(snapshot: unknown): Match<S>
}
declare class Match<S extends State = MatchState> {
  private constructor()
  private readonly game: Game<S>
  private state: S
  getView(playerId: PlayerId): ReadData<Api<S>['view']>
  getAvailableActions(playerId: PlayerId): readonly Action<S>[]
  submit(playerId: PlayerId, action: Action<S>): SubmitResult
  save(): Snapshot<S>
  get outcome(): ReadData<Outcome> | null
}

// Параметр K выбирает конкретный вариант, в том числе из { kind: 'play' | 'strike'; ... }.
type At<U extends Tagged, K extends U['kind']> = U & { kind: K }
type Issue = (...path: (string | number)[]) => false
type Check<T, Input = unknown> = (value: Input, issue: Issue) => value is Input & T
// Перед проверкой игры движок уже проверил базовые поля. Расширения пока неизвестны.
type Inspect<S extends State> = ReadData<Omit<MatchState<ExtraEffect<S>, Api<S>>, typeof types>>
  & { readonly [K in Exclude<keyof S, keyof State>]?: unknown }
type Ctx<S extends State> = {
  readonly state: Position<S>
  readonly cards: Catalog<CardDefinition<S>>
  readonly resources: Catalog<Named>
  readonly phases: Catalog<Named>
}
// Предложение из ../abilities.md. Положение источника вычисляется по зонам.
type AbilityRef = { readonly cardId: CardId; readonly abilityId: string }
type ZoneScope = { readonly zoneKinds: readonly [string, ...string[]] }
type AbilityContext<S extends State> = Ctx<S> & {
  readonly source: ReadData<CardInstance>
  readonly sourceZone: ReadData<Zone>
}
type Activation<S extends State> = AbilityContext<S> & {
  readonly actorId: PlayerId
  readonly action: ReadData<Api<S>['action']>
}
type Reaction<S extends State, K extends Fact<S>['kind']> =
  AbilityContext<S> & { readonly event: ReadData<At<Fact<S>, K>> }
type Query<S extends State> = Api<S> extends { query: infer Q extends Tagged } ? ReadData<Q> : never
type Calculation<S extends State> = AbilityContext<S> & { readonly query: Query<S> }
type Ordering<S extends State> =
  | { readonly kind: 'triggered'; readonly event: ReadData<Fact<S>> }
  | { readonly kind: 'passive'; readonly query: Query<S> }
type OrderAbilities<S extends State> =
  (s: Position<S>, cause: Ordering<S>, refs: readonly AbilityRef[]) => readonly AbilityRef[]
type AbilityBody<S extends State, C> = {
  readonly condition?: (ctx: C) => boolean
  readonly effects: ReadData<Step<S>[]> | ((ctx: C) => readonly Step<S>[])
}
type Triggered<S extends State> = {
  [K in Fact<S>['kind']]: {
    readonly kind: 'triggered'
    readonly on: K
    readonly scope: ZoneScope | (At<Fact<S>, K> extends { cardId?: CardId } ? 'eventCard' : never)
  } & AbilityBody<S, Reaction<S, K>>
}[Fact<S>['kind']]
type Passive<S extends State> = [Query<S>] extends [never] ? never : {
  readonly kind: 'passive'
  readonly scope: ZoneScope
  readonly condition?: (ctx: Calculation<S>) => boolean
  readonly modify: (ctx: Calculation<S>, value: number) => number
}
type Ability<S extends State> = { readonly id: string } & (
  | { readonly kind: 'activated'; readonly scope: ZoneScope } & AbilityBody<S, Activation<S>>
  | Triggered<S>
  | Passive<S>
)
type CardDefinition<S extends State> = Named & {
  readonly text: string
  readonly tags: readonly string[]
  readonly data: ReadData<Api<S>['cardData']>
  readonly abilities: readonly Ability<S>[]
}

type ActionRule<S extends State, A extends Tagged> = {
  validate: Check<A>
  candidates: (s: Position<S>, p: PlayerId) => readonly A[]
  allowed: (s: Position<S>, p: PlayerId, a: ReadData<A>) => boolean
  plan: (s: Position<S>, p: PlayerId, a: ReadData<A>) => Plan<S>
}
type Actions<S extends State, A extends Tagged = Api<S>['action']> =
  [A] extends [never] ? Record<string, never> : { [K in A['kind']]: ActionRule<S, At<A, K>> }

// В этих играх у расширений нет полей, разрешённых для записи через fields.
type Changes<S extends State> = {
  changes: readonly BuiltinEffect[]
  events?: readonly Api<S>['event'][]
  fields?: never
  decision?: never
}
type Ask<D> = { decision: D; changes?: never; events?: never; fields?: never }
type Answers = readonly { readonly playerId: PlayerId; readonly key: string }[]
type Handler<S extends State, E extends Tagged> = { validate: Check<E> } & (
  | { resolve: (ctx: Ctx<S>, e: ReadData<E>) => Changes<S> | Ask<Single<ExtraEffect<S>>>
      complete?: never }
  | { resolve: (ctx: Ctx<S>, e: ReadData<E>) => Changes<S> | Ask<Single<ExtraEffect<S>> | Joint>
      complete: (ctx: Ctx<S>, e: ReadData<E>, answers: Answers) => Changes<S> }
)
type Handlers<S extends State, E extends Tagged = ExtraEffect<S>> =
  { [K in E['kind']]: Handler<S, At<E, K>> }
type Events<S extends State, F extends Tagged = Api<S>['event']> = {
  [K in F['kind']]: {
    validate: Check<At<F, K>>
    view: (fact: ReadData<At<F, K>>, viewer: PlayerId) => Api<S>['view']['history'][number] | null
  }
}

// Каждая таблица покрывает все объявленные виды. Встроенные имена заняты.
type ValidKinds<U extends Tagged, Reserved extends string> =
  string extends U['kind'] ? never : [Extract<U['kind'], Reserved>] extends [never] ? unknown : never
type GameConfig<S extends State = MatchState> = {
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
  maxAutoSteps?: number
} & (Api<S> extends { seat: PlayerInput } ? { validateSeat: Check<SeatInput<S>> } : { validateSeat?: never })
  & ([ExtraEffect<S>] extends [never] ? { effectHandlers?: never } : { effectHandlers: Handlers<S> })
  & ([Api<S>['event']] extends [never] ? { events?: never } : { events: Events<S> })
  & ValidKinds<Api<S>['action'], 'choose'>
  & ValidKinds<ExtraEffect<S>, BuiltinEffect['kind']>
  & ValidKinds<Api<S>['event'], BuiltinEvent['kind']>

// Проверка двух конфигураций. declare обозначает существующие правила из игровых примеров.
// Для представлений оставлены общие поля и данные, которые читает проверочный код.
type Suit = 'clubs' | 'diamonds' | 'hearts' | 'spades'
type Face = { suit: Suit; rank: number }
type DurakAction = { kind: 'attack' | 'defend'; cardId: CardId } | { kind: 'take' | 'finish' }
type DurakMessage =
  | { kind: 'beaten' } | { kind: 'taken'; to: ZoneId }
  | { kind: 'played'; from: ZoneId } & Face
  | { kind: 'drawn'; to: ZoneId } & (Face | { suit?: never; rank?: never })
type DurakView = Omit<MatchView, 'history'> & {
  trumpSuit: Suit; actingPlayerId: PlayerId | null; decision: null; history: readonly DurakMessage[]
}
type DurakTypes = {
  action: DurakAction; event: never; cardData: Face; view: DurakView
}
interface DurakMatchState extends MatchState<never, DurakTypes> {
  readonly trumpSuit: Suit
}

type Rules<S extends State> = Pick<GameConfig<S>,
  'cards' | 'setup' | 'advance' | 'outcome' | 'view' | 'validateState'>
declare const durakRules: Omit<Rules<DurakMatchState>, 'validateState'>
declare function checkDeal(s: Inspect<DurakMatchState>, trump: Suit, issue: Issue): boolean
declare const durakActions: Actions<DurakMatchState>
const durakConfig: GameConfig<DurakMatchState> = {
  name: 'Подкидной дурак', playerCount: { min: 2, max: 2 },
  ...durakRules,
  validateState(s, issue): s is Position<DurakMatchState> {
    const suit = s.trumpSuit
    if (suit !== 'clubs' && suit !== 'diamonds' && suit !== 'hearts' && suit !== 'spades')
      return issue('trumpSuit')
    return checkDeal(s, suit, issue)
  },
  resources: {},
  phases: {
    lead: { id: 'lead', name: 'Заход' },
    defend: { id: 'defend', name: 'Защита' },
    throwIn: { id: 'throwIn', name: 'Подкидывание' },
  },
  actions: {
    attack: durakActions.attack, defend: durakActions.defend,
    take: durakActions.take, finish: durakActions.finish,
  },
}
const durak = new Game(durakConfig)

type Hero = 'rick' | 'morty' | 'summer' | 'beth'
type ParkEffect =
  | { kind: 'buyCard'; buyerId: PlayerId; cardId: CardId }
  | { kind: 'play' | 'strike'; playerId: PlayerId; cardId: CardId }
  | { kind: 'dissect' | 'takeOne' | 'grantSample' | 'spend' | 'tidy'; playerId: PlayerId }
  | { kind: 'resolveEvent' | 'enemyHit'; index: number }
  | { kind: 'spawn' | 'reveal' | 'coreHit' }
type ParkAction =
  | { kind: 'playCard' | 'buy' | 'attack'; cardId: CardId }
  | { kind: 'heal'; targetId: PlayerId }
  | { kind: 'useHero' | 'useGun' | 'spendSample' | 'endTurn' }
type ParkEvent =
  | { kind: 'cardPlayed' | 'enemyDefeated'; playerId: PlayerId; cardId: CardId }
  | { kind: 'cardPurchased'; buyerId: PlayerId; cardId: CardId }
  | { kind: 'sectorClosed'; cardId: CardId; result: 'done' | 'lost' }
  | { kind: 'sectorOpened'; cardId: CardId }
type ParkCardData = { cost?: number; health?: number; attack?: number; stays?: boolean }
type Offer = { id: CardId; definitionId: string; damage: number }
type ParkMessage =
  | { kind: 'cardPurchased'; buyerId: PlayerId; cardId: CardId }
  | { kind: 'cardPlayed' | 'enemyDefeated'; playerId: PlayerId; cardId: CardId }
  | { kind: 'sectorClosed'; cardId: CardId; result: 'done' | 'lost' }
  | { kind: 'sectorOpened'; cardId: CardId }
  | { kind: 'hurt'; playerId: PlayerId; amount: number }
type ParkView = Omit<MatchView, 'history'> & {
  round: number; zones: { market: readonly (Offer | null)[] }; history: readonly ParkMessage[]
}
type ParkTypes = {
  action: ParkAction; event: ParkEvent; seat: { name: string; heroId?: Hero }
  cardData: ParkCardData; view: ParkView
}
interface ParkState extends MatchState<ParkEffect, ParkTypes> {
  readonly heroByPlayer: Readonly<Record<PlayerId, Hero>>
  counters: { heroUsed: number; gunUsed: number }
  tokens: { sample: TokenPile }
}

declare const parkRules: Omit<Rules<ParkState>, 'setup'>
declare function dealPark(ctx: Pick<SetupContext<ParkState>, 'nextCardId' | 'shuffle'> & {
  seats: { id: PlayerId; name: string; heroId?: Hero }[]
}): Initial<ParkState>
declare const otherActions: Omit<Actions<ParkState>, 'buy'>
declare const otherHandlers: Omit<Handlers<ParkState>, 'buyCard'>
declare const otherEvents: Omit<Events<ParkState>, 'cardPurchased'>
function isParkSeat(value: unknown, issue: Issue): value is ParkTypes['seat'] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return issue()
  if (!Object.hasOwn(value, 'name') || !('name' in value) || typeof value.name !== 'string' || !value.name.trim()) return issue('name')
  for (const key of Object.keys(value)) if (key !== 'name' && key !== 'heroId') return issue(key)
  if (!('heroId' in value)) return true
  const hero = value.heroId
  return hero === 'rick' || hero === 'morty' || hero === 'summer' || hero === 'beth' || issue('heroId')
}
declare const isBuyCard: Check<At<ParkEffect, 'buyCard'>>
declare const isPurchased: Check<At<ParkEvent, 'cardPurchased'>>
declare function marketCards(s: Position<ParkState>): CardId[]
declare function allowed(s: Position<ParkState>, p: PlayerId, a: ParkAction): boolean
declare function buyCard(s: Position<ParkState>, p: PlayerId, c: CardId): Changes<ParkState>

const parkConfig: GameConfig<ParkState> = {
  name: 'Анатомический парк', playerCount: { min: 1, max: 4 },
  ...parkRules,
  resources: {
    health: { id: 'health', name: 'Здоровье' }, attack: { id: 'attack', name: 'Атака' },
    samples: { id: 'samples', name: 'Образцы' }, heal: { id: 'heal', name: 'Сыворотка' },
  },
  phases: {
    threat: { id: 'threat', name: 'Угрозы' }, action: { id: 'action', name: 'Действия' },
    cleanup: { id: 'cleanup', name: 'Уборка' },
  },
  validateSeat: isParkSeat,
  setup: ctx => dealPark({
    ...ctx,
    seats: ctx.seats.map(({ id, name, input }) =>
      input.heroId === undefined ? { id, name } : { id, name, heroId: input.heroId }),
  }),
  actions: {
    ...otherActions,
    buy: {
      validate(value, issue): value is { kind: 'buy'; cardId: CardId } {
        if (!value || typeof value !== 'object' || Array.isArray(value)) return issue()
        if (!Object.hasOwn(value, 'kind') || !('kind' in value) || value.kind !== 'buy') return issue('kind')
        if (!Object.hasOwn(value, 'cardId') || !('cardId' in value) || typeof value.cardId !== 'string')
          return issue('cardId')
        return Object.keys(value).length === 2 || issue()
      },
      candidates: s => marketCards(s).map(cardId => ({ kind: 'buy', cardId })),
      allowed,
      plan: (_s, p, a) => ({ effects: [{ kind: 'buyCard', buyerId: p, cardId: a.cardId }] }),
    },
  },
  effectHandlers: {
    ...otherHandlers,
    buyCard: {
      validate: isBuyCard,
      resolve: (ctx, e) => buyCard(ctx.state, e.buyerId, e.cardId),
    },
  },
  events: {
    ...otherEvents,
    cardPurchased: {
      validate: isPurchased,
      view: e => ({ kind: e.kind, buyerId: e.buyerId, cardId: e.cardId }),
    },
  },
}
const park = new Game(parkConfig)
// Вместо создания экземпляра напрямую приложение может передать тот же объект в super.
class ParkGame extends Game<ParkState> {
  constructor() { super(parkConfig) }
}

declare function onPlay(s: Position<ParkState>, p: PlayerId, c: CardId): Step<ParkState>[]
const whenPlayed: Ability<ParkState> = {
  id: 'whenPlayed', kind: 'triggered', on: 'cardPlayed', scope: 'eventCard',
  effects: ({ state, source, event }) => onPlay(state, event.playerId, source.id),
}

function checkCalls(rawSnapshot: unknown, rawAction: unknown) {
  const p = playerIdForSeat(0)
  const d = durak.createMatch({ seed: 42, players: [{ name: 'Саша' }, { name: 'Саша' }] })
  const suit: Suit = d.getView(p).trumpSuit
  const face: Face | undefined = durak.cards['hearts-6']?.data
  const attack = d.getAvailableActions(p)[0]
  if (attack) d.submit(p, attack)

  const m = park.createMatch({ seed: 115, players: [{ name: 'Аня', heroId: 'rick' }, { name: 'Боря' }] })
  const offer: ReadData<Offer> | null | undefined = m.getView(p).zones.market[0]
  const action = m.getAvailableActions(p)[0]
  if (action) m.submit(p, action)
  if (action?.kind === 'buy') {
    const card: CardId = action.cardId
  }
  if (isAction(parkConfig, rawAction)) m.submit(p, rawAction)
  const decision = m.getView(p).decision
  if (decision?.status === 'choose' && decision.options[0]) {
    m.submit(p, { kind: 'choose', decisionId: decision.decisionId, optionId: decision.options[0].id })
  }
  const saved = m.save()
  const restored = park.restoreMatch(saved)
  const copy: Match<ParkState> = park.restoreMatch(rawSnapshot)
  const hero: Hero | undefined = restored.save().heroByPlayer[p]
  for (const e of saved.history) {
    if (e.kind === 'cardPurchased') {
      const buyer: PlayerId = e.buyerId
    }
  }
}

// Проверки, которые обязаны вызвать ошибку компиляции.
function checkErrors(m: Match<ParkState>, d: Match<DurakMatchState>, p: PlayerId, input: unknown) {
  // @ts-expect-error У покупки обязательна карта.
  m.submit(p, { kind: 'buy' })
  // @ts-expect-error Покупателя задаёт доверенное приложение отдельным аргументом.
  m.submit(p, { kind: 'buy', cardId: 'c1', playerId: p })
  // @ts-expect-error Команды покупки в «Дураке» нет.
  d.submit(p, { kind: 'buy', cardId: 'c1' })
  // @ts-expect-error До проверки неизвестное значение не является командой.
  m.submit(p, input)
  // @ts-expect-error Для ответа нужен идентификатор вопроса.
  m.submit(p, { kind: 'choose', optionId: 'o1' })
  // @ts-expect-error У «Парка» нет козыря.
  m.getView(p).trumpSuit
  // @ts-expect-error Генератор не входит в представление.
  d.getView(p).rng
  // @ts-expect-error Снимок закрыт от записи на любой глубине.
  m.save().turn.playerIds.push(p)
  // @ts-expect-error В «Дураке» настройка героя отсутствует.
  durak.createMatch({ seed: 1, players: [{ name: 'А', heroId: 'beth' }, { name: 'Б' }] })
  // @ts-expect-error Такого героя нет.
  park.createMatch({ seed: 1, players: [{ name: 'А', heroId: 'unknown' }] })
  // @ts-expect-error Без обработчика покупки таблица неполна.
  const handlers: Handlers<ParkState> = otherHandlers
  // @ts-expect-error В событиях покупки обязателен buyerId.
  const badEvent: Changes<ParkState> = { changes: [], events: [{ kind: 'cardPurchased', cardId: 'c1' }] }
  // @ts-expect-error Внутри changes доступны только встроенные изменения.
  const nested: Changes<ParkState> = { changes: [{ kind: 'spawn' }] }
  // @ts-expect-error Изменение и вопрос взаимоисключающие.
  const mixed: ReturnType<Handlers<ParkState>['buyCard']['resolve']> = { changes: [], decision: { kind: 'joint', requests: [] } }
  // @ts-expect-error Совместный вопрос требует complete.
  const joint: Handlers<ParkState>['buyCard'] = { validate: isBuyCard, resolve: () => ({ decision: { kind: 'joint', requests: [] } }) }
  const { validateSeat, ...withoutSeatCheck } = parkConfig
  // @ts-expect-error Настройкам героя нужна проверка при выполнении.
  const unguarded: GameConfig<ParkState> = withoutSeatCheck
  // @ts-expect-error Таблица событий должна содержать cardPurchased.
  const noPurchase: GameConfig<ParkState> = { ...parkConfig, events: otherEvents }
  // @ts-expect-error Недопустимая операция не может попасть в начальную очередь.
  const step: Step<DurakMatchState> = { kind: 'spawn' }
  // @ts-expect-error У карты «Дурака» обязательна масть.
  const badFace: CardDefinition<DurakMatchState>['data'] = { rank: 6 }
  // @ts-expect-error Факт для публичного журнала покупки должен содержать buyerId.
  const redact: Events<ParkState>['cardPurchased']['view'] = e => ({ kind: e.kind, cardId: e.cardId })
  // @ts-expect-error Событие розыгрыша содержит playerId, а не buyerId.
  const wrongActor = (ctx: Reaction<ParkState, 'cardPlayed'>) => ctx.event.buyerId
  // @ts-expect-error Нельзя переопределять choose.
  const conflict: GameConfig<MatchState<never, Omit<DurakTypes, 'action'> & { action: DurakAction | Choose }>> = durakConfig
}

// Отдельный пример механик для проверки типов. Правила двух контрольных партий прежние.
type ShopTypes = {
  action: ({ kind: 'activateAbility' } & AbilityRef) | { kind: 'buy'; cardId: CardId }
  event: { kind: 'cardPurchased'; buyerId: PlayerId; cardId: CardId }
  query: { kind: 'price'; buyerId: PlayerId; cardId: CardId } | { kind: 'energyLimit'; playerId: PlayerId }
  cardData: { cost?: number }
  view: MatchView
}
type ShopState = MatchState<{ kind: 'spendChargeAndDraw'; cardId: CardId; playerId: PlayerId }, ShopTypes>

const wand: Ability<ShopState> = {
  id: 'spendCharge', kind: 'activated', scope: { zoneKinds: ['play'] },
  condition: ({ source, state, actorId }) =>
    source.ownerId === actorId && (source.counters.charges ?? 0) > 0 &&
    (state.zones.deck?.cardIds.length ?? 0) > 0,
  effects: ({ source, actorId }) => [
    { kind: 'spendChargeAndDraw', cardId: source.id, playerId: actorId },
  ],
}

const commission: Ability<ShopState> = {
  id: 'commission', kind: 'triggered', on: 'cardPurchased', scope: { zoneKinds: ['play'] },
  condition: ({ source, event }) => source.ownerId !== undefined && source.ownerId !== event.buyerId,
  effects: ({ source }) => source.ownerId === undefined ? [] : [
    { kind: 'changeResource', playerId: source.ownerId, resourceId: 'coins', delta: 1 },
  ],
}

const discount: Ability<ShopState> = {
  id: 'discount', kind: 'passive', scope: { zoneKinds: ['play'] },
  condition: ({ source, query }) => query.kind === 'price' && query.buyerId === source.ownerId,
  modify: (_ctx, price) => Math.max(0, price - 1),
}

function checkAbilityErrors() {
  // @ts-expect-error У события перемешивания нет карты-источника.
  const noCard: Ability<ShopState> = { id: 'a', kind: 'triggered', on: 'zoneShuffled', scope: 'eventCard', effects: [] }
  // @ts-expect-error Для активации указываются зоны.
  const badActivation: Ability<ShopState> = { id: 'a', kind: 'activated', scope: 'eventCard', effects: [] }
  // @ts-expect-error Пустой список зон недопустим.
  const empty: ZoneScope = { zoneKinds: [] }
  // @ts-expect-error В реакции на покупку действующее лицо задано полем event.buyerId.
  const lastPlayer = (ctx: Reaction<ShopState, 'cardPurchased'>) => ctx.actorId
  // @ts-expect-error Пассивный модификатор возвращает число.
  const wrongResult: Passive<ShopState>['modify'] = () => [{ kind: 'draw' }]
  // @ts-expect-error Очередь доступна правилу только для чтения.
  const write = (ctx: Activation<ShopState>) => ctx.state.queue.pop()
}
