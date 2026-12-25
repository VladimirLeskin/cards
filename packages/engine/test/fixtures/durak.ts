import {
  Game,
  type BuiltinEffect,
  type CardDefinition,
  type CardId,
  type GameConfig,
  type Initial,
  type MatchState,
  type MatchView,
  type Outcome,
  type Plan,
  type PlayerId,
  type Position,
  type SetupContext,
  type ZoneId,
} from '@deckforge/engine'

const suits = ['clubs', 'diamonds', 'hearts', 'spades'] as const
type Suit = typeof suits[number]
type Face = { suit: Suit; rank: number }
type VisibleCard = Face & { id: CardId }
type Message =
  | { kind: 'beaten' }
  | { kind: 'taken'; to: ZoneId }
  | ({ kind: 'played'; from: ZoneId } & Face)
  | ({ kind: 'drawn'; to: ZoneId } & (Face | { suit?: never; rank?: never }))

export type DurakView = Omit<MatchView, 'zones' | 'history'> & {
  trumpSuit: Suit
  actingPlayerId: PlayerId | null
  decision: null
  history: Message[]
  zones: {
    hands: { ownerId: PlayerId; count: number; cards?: VisibleCard[] }[]
    deck: { count: number; bottom: VisibleCard | null }
    table: VisibleCard[]
    discard: { count: number }
  }
}

export type DurakAction =
  | { kind: 'attack' | 'defend'; cardId: CardId }
  | { kind: 'take' | 'finish' }

export interface DurakMatchState extends MatchState<never, {
  action: DurakAction
  event: never
  cardData: Face
  view: DurakView
}> {
  readonly trumpSuit: Suit
}

type State = Position<DurakMatchState>
type Deal = Pick<State, 'zones' | 'cards' | 'turn' | 'order'>
const symbols = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠' }
const ranks = ['6', '7', '8', '9', '10', 'В', 'Д', 'К', 'Т']
const cards: Record<string, CardDefinition<DurakMatchState>> = {}
for (const suit of suits) {
  ranks.forEach((name, i) => {
    const rank = i + 6
    const id = `${suit}-${rank}`
    cards[id] = { id, name: name + symbols[suit], data: { suit, rank }, text: '', tags: [], abilities: [] }
  })
}

const hand = (p: PlayerId) => 'hand:' + p
const ids = (s: Deal, zone: ZoneId) => s.zones[zone]!.cardIds
const face = (s: Pick<Deal, 'cards'>, id: CardId) => cards[s.cards[id]!.definitionId]!.data
const attacker = (s: Deal) => s.turn.playerIds[0]!
const defender = (s: Deal) => s.order[0] === attacker(s) ? s.order[1]! : s.order[0]!
const actor = (s: Deal) => s.turn.phaseId === 'defend' ? defender(s) : attacker(s)

function deal(ctx: SetupContext<DurakMatchState>, topFirst?: readonly CardId[]): Initial<DurakMatchState> {
  const order = ctx.seats.map(seat => seat.id)
  const a = order[0]!, b = order[1]!
  const players = Object.fromEntries(ctx.seats.map(({ id, name }) => [id, { id, name, resources: {} }]))
  const copies: DurakMatchState['cards'] = {}
  for (const definitionId of Object.keys(cards)) {
    const id = ctx.nextCardId()
    copies[id] = { id, definitionId, counters: {} }
  }
  const deck = topFirst ? [...topFirst].reverse() : ctx.shuffle(Object.keys(copies))
  const firstHand: CardId[] = [], secondHand: CardId[] = []
  for (let i = 0; i < 6; i++) {
    firstHand.push(deck.pop()!)
    secondHand.push(deck.pop()!)
  }
  const exposed = deck.pop()!
  deck.unshift(exposed)
  const data = (id: CardId) => face({ cards: copies }, id)
  const trumpSuit = data(exposed).suit
  const lowest = (holding: CardId[]) => Math.min(...holding.map(data)
    .filter(card => card.suit === trumpSuit).map(card => card.rank))
  const x = lowest(firstHand), y = lowest(secondHand)
  const first = x < y ? a : y < x ? b : ctx.shuffle(order)[0]!
  return {
    players, order, cards: copies, trumpSuit,
    turn: { number: 1, playerIds: [first], phaseId: 'lead' },
    zones: {
      deck: { id: 'deck', kind: 'drawPile', cardIds: deck },
      [hand(a)]: { id: hand(a), kind: 'hand', ownerId: a, cardIds: firstHand },
      [hand(b)]: { id: hand(b), kind: 'hand', ownerId: b, cardIds: secondHand },
      table: { id: 'table', kind: 'play', cardIds: [] },
      discard: { id: 'discard', kind: 'discard', cardIds: [] },
    },
  }
}

function beats(cover: Face, target: Face, trump: Suit) {
  return cover.suit === target.suit ? cover.rank > target.rank : cover.suit === trump
}

function allowed(s: State, p: PlayerId, action: DurakAction) {
  if (s.outcome || s.pending || s.queue.length || p !== actor(s)) return false
  const phase = s.turn.phaseId
  if (action.kind === 'take') return phase === 'defend'
  if (action.kind === 'finish') return phase === 'throwIn'
  if (!('cardId' in action) || !ids(s, hand(p)).includes(action.cardId)) return false
  const table = ids(s, 'table')
  const card = face(s, action.cardId)
  if (action.kind === 'defend') {
    return phase === 'defend' && beats(card, face(s, table.at(-1)!), s.trumpSuit)
  }
  if (phase === 'lead') return true
  return phase === 'throwIn' && table.length < 12 && ids(s, hand(defender(s))).length > 0
    && table.some(id => face(s, id).rank === card.rank)
}

function move(cardId: CardId, fromZoneId: ZoneId, toZoneId: ZoneId): BuiltinEffect {
  return { kind: 'moveCard', cardId, fromZoneId, toZoneId, position: 'top' }
}

function plan(s: State, p: PlayerId, action: DurakAction): Plan<DurakMatchState> {
  if ('cardId' in action) return { effects: [move(action.cardId, hand(p), 'table')] }
  const table = ids(s, 'table')
  const to = action.kind === 'take' ? hand(defender(s)) : 'discard'
  const effects = table.map(id => move(id, 'table', to))
  let left = ids(s, 'deck').length
  for (const who of [attacker(s), defender(s)]) {
    const toZoneId = hand(who)
    const size = ids(s, toZoneId).length + (to === toZoneId ? table.length : 0)
    const count = Math.min(left, Math.max(0, 6 - size))
    for (let i = 0; i < count; i++) effects.push({ kind: 'draw', fromZoneId: 'deck', toZoneId })
    left -= count
  }
  return { effects }
}

function rule<K extends DurakAction['kind']>(
  kind: K,
  candidates: (s: State, p: PlayerId) => (DurakAction & { kind: K })[],
) {
  return {
    validate(value: unknown): value is DurakAction & { kind: K } {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return false
      if (!Object.hasOwn(value, 'kind') || !('kind' in value) || value.kind !== kind) return false
      if (kind === 'take' || kind === 'finish') return Object.keys(value).length === 1
      return Object.keys(value).length === 2 && Object.hasOwn(value, 'cardId')
        && 'cardId' in value && typeof value.cardId === 'string'
    },
    candidates, allowed, plan,
  }
}

function advance(s: State): Plan<DurakMatchState> | null {
  const { number, phaseId } = s.turn
  const count = ids(s, 'table').length
  if (count === 0) {
    if (phaseId === 'lead') return null
    const next = phaseId === 'defend' ? attacker(s) : defender(s)
    return { turn: { number: number + 1, playerIds: [next], phaseId: 'lead' }, effects: [] }
  }
  const nextPhase = count % 2 === 1 ? 'defend' : 'throwIn'
  return phaseId === nextPhase ? null : { turn: { ...s.turn, phaseId: nextPhase }, effects: [] }
}

function outcome(s: State): Outcome | null {
  if (s.queue.length || s.pending || ids(s, 'deck').length || ids(s, 'table').length) return null
  const empty = s.order.filter(p => !ids(s, hand(p)).length)
  if (empty.length === 2) return { kind: 'draw', reason: 'bothOut' }
  if (empty.length === 1) return { kind: 'victory', winnerIds: [empty[0]!], reason: 'outOfCards' }
  return null
}

function view(s: State, viewerId: PlayerId): DurakView {
  const show = (id: CardId) => ({ id, ...face(s, id) })
  const deck = ids(s, 'deck')
  const history: Message[] = []
  let collecting = false
  for (const event of s.history) {
    if (event.kind === 'cardMoved' && event.fromZoneId === 'table') {
      if (!collecting) history.push(event.toZoneId === 'discard'
        ? { kind: 'beaten' } : { kind: 'taken', to: event.toZoneId })
      collecting = true
      continue
    }
    collecting = false
    if (event.kind === 'cardMoved' && event.toZoneId === 'table') {
      history.push({ kind: 'played', from: event.fromZoneId, ...face(s, event.cardId) })
    } else if (event.kind === 'cardDrawn') {
      const exposed = event.fromZoneId === 'deck' && event.fromIndex === 0
      history.push(exposed || event.toZoneId === hand(viewerId)
        ? { kind: 'drawn', to: event.toZoneId, ...face(s, event.cardId) }
        : { kind: 'drawn', to: event.toZoneId })
    }
  }
  return {
    viewerId, trumpSuit: s.trumpSuit, turn: s.turn, outcome: s.outcome, decision: null, history,
    actingPlayerId: s.outcome ? null : actor(s),
    players: s.order.map(id => ({ id, name: s.players[id]!.name })),
    zones: {
      hands: s.order.map(ownerId => {
        const held = ids(s, hand(ownerId))
        return ownerId === viewerId
          ? { ownerId, count: held.length, cards: held.map(show) }
          : { ownerId, count: held.length }
      }),
      deck: { count: deck.length, bottom: deck.length ? show(deck[0]!) : null },
      table: ids(s, 'table').map(show),
      discard: { count: ids(s, 'discard').length },
    },
  }
}

const validateState: GameConfig<DurakMatchState>['validateState'] = (s, issue): s is State => {
  const trump = s.trumpSuit
  if (trump !== 'clubs' && trump !== 'diamonds' && trump !== 'hearts' && trump !== 'spades')
    return issue('trumpSuit')
  const [a, b] = s.order
  if (!a || !b || a === b || s.order.length !== 2 || Object.keys(s.players).length !== 2)
    return issue('order')
  if (s.turn.playerIds.length !== 1 || !s.order.includes(attacker(s))) return issue('turn', 'playerIds')
  if (s.pending || s.queue.length) return issue(s.pending ? 'pending' : 'queue')
  const expected = { deck: 'drawPile', table: 'play', discard: 'discard', [hand(a)]: 'hand', [hand(b)]: 'hand' }
  if (Object.keys(s.zones).length !== 5) return issue('zones')
  for (const [id, kind] of Object.entries(expected)) {
    const zone = s.zones[id]
    if (zone?.kind !== kind) return issue('zones', id, 'kind')
    const owner = s.order.find(p => hand(p) === id)
    if (zone.ownerId !== owner) return issue('zones', id, 'ownerId')
  }
  const copies = Object.values(s.cards)
  if (copies.length !== 36 || new Set(copies.map(c => c.definitionId)).size !== 36
    || copies.some(c => c.ownerId !== undefined)) return issue('cards')
  // The engine checks references and duplicate cards. This game also requires all 36 in zones.
  if (Object.values(s.zones).flatMap(z => z.cardIds).length !== 36) return issue('zones')
  const deck = ids(s, 'deck'), table = ids(s, 'table')
  if (deck.length > 24 || (deck.length && face(s, deck[0]!).suit !== trump))
    return issue('zones', 'deck', 'cardIds')
  if (ids(s, 'discard').length % 2) return issue('zones', 'discard', 'cardIds')
  const left = ids(s, hand(defender(s))).length
  const n = table.length
  if (n > 12 || (n % 2 && !left)) return issue('zones', 'table', 'cardIds')
  for (let i = 0; i < n; i++) {
    const card = face(s, table[i]!)
    const legal = i % 2 ? beats(card, face(s, table[i - 1]!), trump)
      : i === 0 || table.slice(0, i).some(id => face(s, id).rank === card.rank)
    if (!legal) return issue('zones', 'table', 'cardIds', i)
  }
  const phase = s.turn.phaseId
  const empty = s.order.filter(p => ids(s, hand(p)).length === 0)
  if (s.outcome) {
    if (n || deck.length || (phase !== 'defend' && phase !== 'throwIn')
      || (phase === 'defend' && !left)) return issue('turn', 'phaseId')
    if (s.outcome.kind === 'victory') {
      return (empty.length === 1 && s.outcome.reason === 'outOfCards'
        && s.outcome.winnerIds.length === 1 && s.outcome.winnerIds[0] === empty[0]) || issue('outcome')
    }
    return (empty.length === 2 && s.outcome.kind === 'draw' && s.outcome.reason === 'bothOut')
      || issue('outcome')
  }
  if (!n && empty.length) return issue('outcome')
  if (phase !== (!n ? 'lead' : n % 2 ? 'defend' : 'throwIn')) return issue('turn', 'phaseId')
  if (deck.length && (left + Math.floor(n / 2) < 6
    || ids(s, hand(attacker(s))).length + Math.ceil(n / 2) < 6)) return issue('zones')
  return true
}

export const durakConfig: GameConfig<DurakMatchState> = {
  name: 'Подкидной дурак',
  playerCount: { min: 2, max: 2 },
  cards, resources: {},
  phases: {
    lead: { id: 'lead', name: 'Заход' },
    defend: { id: 'defend', name: 'Защита' },
    throwIn: { id: 'throwIn', name: 'Подкидывание' },
  },
  setup: deal,
  actions: {
    attack: rule('attack', (s, p) => ids(s, hand(p)).map(cardId => ({ kind: 'attack', cardId }))),
    defend: rule('defend', (s, p) => ids(s, hand(p)).map(cardId => ({ kind: 'defend', cardId }))),
    take: rule('take', () => [{ kind: 'take' }]),
    finish: rule('finish', () => [{ kind: 'finish' }]),
  },
  advance, outcome, view, validateState,
}

export function createDurak(shuffledTopFirst?: readonly CardId[]) {
  if (!shuffledTopFirst) return new Game(durakConfig)
  const order = [...shuffledTopFirst]
  return new Game<DurakMatchState>({ ...durakConfig, setup: ctx => deal(ctx, order) })
}
