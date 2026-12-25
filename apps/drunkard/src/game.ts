import {
  Game, GameError, playerIdForSeat,
  type CardDefinition, type CardId, type GameConfig, type Initial, type Issue,
  type MatchState, type MatchView, type Outcome, type Plan, type PlayerId,
  type Position, type SetupContext,
} from '@deckforge/engine'

const suits = ['clubs', 'diamonds', 'hearts', 'spades'] as const
export type Face = { rank: number; suit: typeof suits[number] }
type Reveal = { kind: 'revealTop' }
type View = Omit<MatchView, 'players' | 'zones' | 'history' | 'decision'> & {
  players: { id: PlayerId; name: string; count: number }[]
  zones: { table: Face[] }
  activePlayerId: PlayerId | null
  history: { kind: 'reveal'; playerId: PlayerId; card: Face }[]
  decision: null
}
export type DrunkardState = MatchState<never, {
  action: Reveal; event: never; cardData: Face; view: View
}>
type State = Position<DrunkardState>
type Deal = readonly [readonly Face[], readonly Face[]]
type Layout = [string[], string[]]

const first = playerIdForSeat(0)
const second = playerIdForSeat(1)
const order = [first, second]
const limit = 500
const deck = (p: PlayerId) => p + ':deck'
const pile = (s: State, p: PlayerId) => s.zones[deck(p)]!.cardIds
const face = (s: State, id: CardId) => cards[s.cards[id]!.definitionId]!.data
const definitionId = ({ suit, rank }: Face) => `${suit}-${rank}`

const cards: Record<string, CardDefinition<DrunkardState>> = {}
const symbols = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠' }
for (const suit of suits) {
  for (const [i, label] of ['6', '7', '8', '9', '10', 'В', 'Д', 'К', 'Т'].entries()) {
    const data = Object.freeze({ suit, rank: i + 6 })
    const id = definitionId(data)
    cards[id] = Object.freeze({ id, name: label + symbols[suit], data, text: '', tags: [], abilities: [] })
  }
}
Object.freeze(cards)

function layoutFor(deal: Deal): Layout {
  if (!Array.isArray(deal) || deal.length !== 2) throw new GameError('invalidConfig', ['deal'])
  const seen = new Set<string>()
  function read(hand: readonly Face[], seat: number) {
    if (!Array.isArray(hand)) throw new GameError('invalidConfig', ['deal', seat])
    return Array.from(hand, (card: Face, i) => {
      if (!card || !Number.isInteger(card.rank) || !suits.includes(card.suit)) {
        throw new GameError('invalidConfig', ['deal', seat, i])
      }
      const id = definitionId(card)
      if (!Object.hasOwn(cards, id) || seen.has(id)) throw new GameError('invalidConfig', ['deal', seat, i])
      seen.add(id)
      return id
    })
  }
  return [read(deal[0], 0), read(deal[1], 1)]
}

function setup(ctx: SetupContext<DrunkardState>, layout?: Layout): Initial<DrunkardState> {
  const players = Object.fromEntries(ctx.seats.map(({ id, name }) => [id, { id, name, resources: {} }]))
  const copies: DrunkardState['cards'] = {}
  function create(definitionId: string) {
    const id = ctx.nextCardId()
    copies[id] = { id, definitionId, counters: {} }
    return id
  }
  const shuffled = layout ? [] : ctx.shuffle(Object.keys(cards).map(create))
  const zones: DrunkardState['zones'] = { table: { id: 'table', kind: 'table', cardIds: [] } }
  for (const [i, ownerId] of order.entries()) {
    const id = deck(ownerId)
    const cardIds = layout ? layout[i]!.map(create) : shuffled.filter((_, n) => n % 2 === i)
    zones[id] = { id, ownerId, kind: 'deck', cardIds }
  }
  return { players, order: [...order], cards: copies, zones, turn: { number: 1, playerIds: [first] } }
}

function winner(s: State, table = s.zones.table!.cardIds, aSize = pile(s, first).length,
  bSize = pile(s, second).length): PlayerId | null {
  if (!table.length || table.length % 2) return null
  const a = face(s, table.at(-2)!).rank
  const b = face(s, table.at(-1)!).rank
  if (a !== b) return a > b ? first : second
  if (aSize && !bSize) return first
  if (bSize && !aSize) return second
  return null
}

function outcome(s: State): Outcome | null {
  // A draw can empty a deck before the other card is revealed or the trick is collected.
  if (s.queue.length || s.zones.table!.cardIds.length % 2 || winner(s)) return null
  const left = order.filter(p => pile(s, p).length)
  if (!left.length) return { kind: 'draw', reason: 'bothOut' }
  if (left.length === 1) return { kind: 'victory', reason: 'opponentOutOfCards', winnerIds: [left[0]!] }
  if (s.turn.number === limit && s.turn.playerIds[0] === second) return { kind: 'draw', reason: 'roundLimit' }
  return null
}

function advance(s: State): Plan<DrunkardState> | null {
  const table = s.zones.table!.cardIds
  const { number, playerIds } = s.turn
  if (table.length % 2) {
    return playerIds[0] === first ? { turn: { number, playerIds: [second] }, effects: [] } : null
  }
  if (playerIds[0] === first) return null
  const recipient = winner(s)
  if (!recipient) return { turn: { number: number + 1, playerIds: [first] }, effects: [] }
  // Keep the pairs chronological, with the winner's card first even in tied pairs.
  // Each insertion at the bottom leaves earlier cards closer to the top.
  const collected: CardId[] = []
  for (let i = 0; i < table.length; i += 2) {
    const a = table[i]!, b = table[i + 1]!
    if (recipient === first) collected.push(a, b)
    else collected.push(b, a)
  }
  return {
    effects: collected.map(cardId => ({
      kind: 'moveCard', fromZoneId: 'table', toZoneId: deck(recipient), cardId, position: 'bottom',
    })),
  }
}

function view(s: State, viewerId: PlayerId): View {
  const history: View['history'] = []
  for (const event of s.history) {
    if (event.kind !== 'cardDrawn') continue
    history.push({ kind: 'reveal', playerId: s.zones[event.fromZoneId]!.ownerId!, card: face(s, event.cardId) })
  }
  return {
    viewerId, turn: s.turn, outcome: s.outcome, decision: null,
    activePlayerId: s.outcome ? null : s.turn.playerIds[0]!,
    players: order.map(id => ({ id, name: s.players[id]!.name, count: pile(s, id).length })),
    zones: { table: s.zones.table!.cardIds.map(id => face(s, id)) }, history,
  }
}

function validPosition(s: State, issue: Issue, layout?: Layout) {
  if (s.pending || s.queue.length) return issue(s.pending ? 'pending' : 'queue')
  if (s.order.length !== 2 || s.order[0] !== first || s.order[1] !== second) return issue('order')
  const table = s.zones.table
  if (Object.keys(s.zones).length !== 3 || table?.kind !== 'table' || table.ownerId !== undefined)
    return issue('zones')
  for (const p of order) {
    const zone = s.zones[deck(p)]
    if (zone?.kind !== 'deck' || zone.ownerId !== p) return issue('zones', deck(p))
  }
  const expected = new Set(layout ? layout.flat() : Object.keys(cards))
  for (const card of Object.values(s.cards)) {
    if (!expected.delete(card.definitionId) || card.ownerId !== undefined || Object.keys(card.counters).length)
      return issue('cards', card.id)
  }
  const total = Object.values(s.zones).reduce((n, z) => n + z.cardIds.length, 0)
  if (expected.size || total !== Object.keys(s.cards).length) return issue('cards')

  // Check the log against the actual piles, without needing the seed or a stored initial deal.
  // Undoing a trick reconstructs the table in reveal order, including all tied pairs.
  const piles = new Map(order.map(p => [p, [...pile(s, p)]]))
  const shown = [...table.cardIds]
  let recipient: PlayerId | null = null
  let reveals = 0
  for (let i = s.history.length - 1; i >= 0; i--) {
    const event = s.history[i]!
    if (event.kind === 'cardMoved') {
      const p = s.zones[event.toZoneId]!.ownerId
      // For a second-seat winner, each pair left the table at indices 1 then 0.
      const index = p === second ? shown.length % 2 : 0
      if (!p || event.fromZoneId !== 'table' || event.fromIndex !== index || event.toIndex !== 0
        || (recipient ? recipient !== p : shown.length !== 0) || piles.get(p)!.shift() !== event.cardId)
        return issue('history', i)
      recipient = p
      shown.splice(index, 0, event.cardId)
      continue
    }
    if (event.kind !== 'cardDrawn') return issue('history', i)
    const p = shown.length % 2 ? first : second
    const source = piles.get(p)!
    if (event.fromZoneId !== deck(p) || event.toZoneId !== 'table'
      || event.fromIndex !== source.length || event.toIndex !== shown.length - 1
      || recipient !== winner(s, shown, piles.get(first)!.length, piles.get(second)!.length)
      || shown.pop() !== event.cardId) return issue('history', i)
    recipient = null
    source.push(event.cardId)
    reveals++
  }
  if (shown.length) return issue('zones', 'table')
  for (const [i, p] of order.entries()) {
    const initial = piles.get(p)!
    const fixed = layout?.[i]
    if (initial.length !== (fixed?.length ?? 18)
      || fixed && initial.some((id, j) => s.cards[id]!.definitionId !== fixed[j])) return issue('zones', deck(p))
  }
  const midPair = reveals % 2 === 1
  const finishedPair = !!s.outcome && reveals > 0
  const number = Math.floor(reveals / 2) + (finishedPair ? 0 : 1)
  if (number > limit || s.turn.number !== number || s.turn.playerIds.length !== 1
    || s.turn.playerIds[0] !== (midPair || finishedPair ? second : first)) return issue('turn')
  if (midPair && !pile(s, second).length) return issue('zones', deck(second))
  const result = outcome(s)
  if (!result || !s.outcome) return result === s.outcome || issue('outcome')
  if (result.kind !== s.outcome.kind || result.reason !== s.outcome.reason) return issue('outcome')
  return result.kind !== 'victory' || (s.outcome.kind === 'victory' && s.outcome.winnerIds.length === 1
    && s.outcome.winnerIds[0] === result.winnerIds[0]) || issue('outcome', 'winnerIds')
}

export const drunkardConfig: GameConfig<DrunkardState> = {
  name: 'Пьяница', playerCount: { min: 2, max: 2 }, resources: {}, phases: {}, cards,
  setup: ctx => setup(ctx),
  actions: {
    revealTop: {
      validate: (v): v is Reveal => !!v && typeof v === 'object' && 'kind' in v
        && v.kind === 'revealTop' && Object.keys(v).length === 1,
      candidates: () => [{ kind: 'revealTop' }],
      allowed: (s, p) => s.turn.playerIds[0] === p && pile(s, p).length > 0,
      plan: (_s, p) => ({ effects: [{ kind: 'draw', fromZoneId: deck(p), toZoneId: 'table' }] }),
    },
  },
  advance, outcome, view,
  validateState: (s, issue): s is State => validPosition(s, issue),
}

export function createDrunkard(deal?: Deal): Game<DrunkardState> {
  if (deal === undefined) return new Game(drunkardConfig)
  const layout = layoutFor(deal)
  return new Game<DrunkardState>({
    ...drunkardConfig, setup: ctx => setup(ctx, layout),
    validateState: (s, issue): s is State => validPosition(s, issue, layout),
  })
}
