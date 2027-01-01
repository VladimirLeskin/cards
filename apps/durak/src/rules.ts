import {
  Game, type BuiltinEffect, type CardDefinition, type GameConfig, type Initial,
  type MatchState, type MatchView, type Outcome, type Plan, type Position, type SetupContext,
} from '@deckforge/engine'

export type DeckSize = 36 | 52
const suits = ['clubs', 'diamonds', 'hearts', 'spades'] as const
const symbols = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠' }
export type Suit = typeof suits[number]
export type Face = { suit: Suit; rank: number }
export type Card = Face & { id: string }
export type Phase = 'lead' | 'defend' | 'throwIn'

export type Command =
  | { kind: 'attack' | 'defend'; cardId: string }
  | { kind: 'take' | 'finish' }

type Visible = Omit<MatchView, 'zones' | 'history'> & {
  actorId: string | null
  trump: Suit
  phase: Phase
  zones: {
    hand: Card[]
    opponentCount: number
    table: Card[]
    deckCount: number
    bottom: Card | null
    discardCount: number
  }
  history: { line: string }[]
}

interface DurakState extends MatchState<never, {
  action: Command; event: never; cardData: Face; view: Visible
}> {
  readonly trump: Suit
}
type S = Position<DurakState>
type Table = Pick<S, 'zones' | 'order' | 'turn'>
const hand = (id: string) => 'hand:' + id
const ids = (s: Table, zone: string) => s.zones[zone]!.cardIds
const other = (s: Table, player: string) => s.order[0] === player ? s.order[1]! : s.order[0]!
const attacker = (s: Table) => s.turn.playerIds[0]!
const defender = (s: Table) => other(s, attacker(s))
const actor = (s: Table) => s.turn.phaseId === 'defend' ? defender(s) : attacker(s)
const phase = (n: number): Phase => n === 0 ? 'lead' : n % 2 ? 'defend' : 'throwIn'

const catalogue: Record<string, CardDefinition<DurakState>> = {}
for (const suit of suits) {
  for (let rank = 2; rank <= 14; rank++) {
    const id = suit + '-' + rank
    const name = (['В', 'Д', 'К', 'Т'][rank - 11] ?? rank.toString()) + symbols[suit]
    catalogue[id] = { id, name, data: { suit, rank }, text: '', tags: [], abilities: [] }
  }
}

const definition = (s: Pick<S, 'cards'>, id: string) => catalogue[s.cards[id]!.definitionId]!
const face = (s: Pick<S, 'cards'>, id: string) => definition(s, id).data

function deal(ctx: SetupContext<DurakState>, definitions: string[]): Initial<DurakState> {
  const order = ctx.seats.map(p => p.id)
  const [a, b] = [order[0]!, order[1]!]
  const players = Object.fromEntries(ctx.seats.map(({ id, name }) => [id, { id, name, resources: {} }]))
  const cards: DurakState['cards'] = {}
  for (const definitionId of definitions) {
    const id = ctx.nextCardId()
    cards[id] = { id, definitionId, counters: {} }
  }
  const deck = ctx.shuffle(Object.keys(cards))
  const first: string[] = [], second: string[] = []
  for (let i = 0; i < 6; i++) {
    first.push(deck.pop()!)
    second.push(deck.pop()!)
  }
  const exposed = deck.pop()!
  deck.unshift(exposed)
  const trump = face({ cards }, exposed).suit
  const lowest = (holding: string[]) => Math.min(...holding.map(id => face({ cards }, id))
    .filter(card => card.suit === trump).map(card => card.rank))
  const x = lowest(first), y = lowest(second)
  const lead = x < y ? a : y < x ? b : ctx.shuffle(order)[0]!
  return {
    order, players, cards, trump,
    turn: { number: 1, playerIds: [lead], phaseId: 'lead' },
    zones: {
      deck: { id: 'deck', kind: 'drawPile', cardIds: deck },
      [hand(a)]: { id: hand(a), ownerId: a, kind: 'hand', cardIds: first },
      [hand(b)]: { id: hand(b), ownerId: b, kind: 'hand', cardIds: second },
      table: { id: 'table', kind: 'play', cardIds: [] },
      discard: { id: 'discard', kind: 'discard', cardIds: [] },
    },
  }
}

function beats(card: Face, target: Face, trump: Suit) {
  return card.suit === target.suit ? card.rank > target.rank : card.suit === trump
}

function allowed(s: S, p: string, action: Command) {
  if (s.outcome || s.pending || s.queue.length || p !== actor(s)) return false
  const current = s.turn.phaseId
  if (action.kind === 'take') return current === 'defend'
  if (action.kind === 'finish') return current === 'throwIn'
  if (!('cardId' in action) || !ids(s, hand(p)).includes(action.cardId)) return false
  const table = ids(s, 'table'), card = face(s, action.cardId)
  if (action.kind === 'defend') return current === 'defend' && beats(card, face(s, table.at(-1)!), s.trump)
  // Each covered pair consumed exactly one card from the defender's starting hand.
  return current === 'lead' || (current === 'throwIn' && table.length < 12 &&
    ids(s, hand(defender(s))).length > 0 && table.some(id => face(s, id).rank === card.rank))
}

const move = (cardId: string, fromZoneId: string, toZoneId: string): BuiltinEffect =>
  ({ kind: 'moveCard', cardId, fromZoneId, toZoneId, position: 'top' })

function plan(s: S, p: string, action: Command): Plan<DurakState> {
  if ('cardId' in action) return { effects: [move(action.cardId, hand(p), 'table')] }
  const table = ids(s, 'table')
  const target = action.kind === 'take' ? hand(defender(s)) : 'discard'
  const effects = table.map(id => move(id, 'table', target))
  let left = ids(s, 'deck').length
  for (const who of [attacker(s), defender(s)]) {
    const toZoneId = hand(who)
    const held = ids(s, toZoneId).length + (target === toZoneId ? table.length : 0)
    const count = Math.min(left, Math.max(0, 6 - held))
    for (let i = 0; i < count; i++) effects.push({ kind: 'draw', fromZoneId: 'deck', toZoneId })
    left -= count
  }
  return { effects }
}

function rule<K extends Command['kind']>(kind: K, candidates: (s: S, p: string) => (Command & { kind: K })[]) {
  return {
    validate(value: unknown): value is Command & { kind: K } {
      if (!value || typeof value !== 'object' || Array.isArray(value) || !('kind' in value) || value.kind !== kind)
        return false
      if (kind === 'take' || kind === 'finish') return Object.keys(value).length === 1
      return Object.keys(value).length === 2 && 'cardId' in value && typeof value.cardId === 'string'
    },
    candidates, allowed, plan,
  }
}

function advance(s: S): Plan<DurakState> | null {
  const next = phase(ids(s, 'table').length)
  if (s.turn.phaseId === next) return null
  if (next !== 'lead') return { turn: { ...s.turn, phaseId: next }, effects: [] }
  const lead = s.turn.phaseId === 'defend' ? attacker(s) : defender(s)
  return { turn: { number: s.turn.number + 1, playerIds: [lead], phaseId: 'lead' }, effects: [] }
}

function outcome(s: S): Outcome | null {
  if (s.queue.length || ids(s, 'deck').length || ids(s, 'table').length) return null
  const empty = s.order.filter(p => !ids(s, hand(p)).length)
  if (empty.length === 2) return { kind: 'draw', reason: 'bothOut' }
  return empty.length === 1 ? { kind: 'victory', reason: 'outOfCards', winnerIds: [empty[0]!] } : null
}

// One public line per command, even when a cleanup moves twelve cards and refills both hands.
function history(s: S) {
  const log: { line: string }[] = []
  let lastAttacker = '', count = 0
  for (const event of s.history) {
    if (event.kind !== 'cardMoved') continue
    if (event.toZoneId === 'table') {
      const player = s.players[s.zones[event.fromZoneId]!.ownerId!]!.name
      if (!count) lastAttacker = player
      const verb = count === 0 ? 'атакует' : count % 2 ? 'бьёт' : 'подкидывает'
      log.push({ line: player + ' ' + verb + ' · ' + definition(s, event.cardId).name })
      count++
    } else if (count && event.fromZoneId === 'table') {
      const ownerId = s.zones[event.toZoneId]!.ownerId
      log.push({ line: ownerId ? s.players[ownerId]!.name + ' забирает карты' : lastAttacker + ' объявляет «Бито»' })
      count = 0
    }
  }
  return log
}

function view(s: S, viewerId: string): Visible {
  const show = (id: string) => ({ id, ...face(s, id) })
  const deck = ids(s, 'deck'), table = ids(s, 'table')
  const order = (c: Card) => (c.suit === s.trump ? suits.length : suits.indexOf(c.suit)) * 16 + c.rank
  return {
    viewerId, actorId: s.outcome ? null : actor(s), turn: s.turn, phase: s.turn.phaseId as Phase, trump: s.trump,
    players: s.order.map(id => ({ id, name: s.players[id]!.name })),
    zones: {
      hand: ids(s, hand(viewerId)).map(show).sort((a, b) => order(a) - order(b)),
      opponentCount: ids(s, hand(other(s, viewerId))).length,
      table: table.map(show), deckCount: deck.length, bottom: deck.length ? show(deck[0]!) : null,
      discardCount: ids(s, 'discard').length,
    },
    history: history(s), decision: null, outcome: s.outcome,
  }
}

function config(size: DeckSize): GameConfig<DurakState> {
  const cards = Object.fromEntries(Object.entries(catalogue).filter(([, c]) => size === 52 || c.data.rank >= 6))
  return {
    name: 'Подкидной дурак', playerCount: { min: 2, max: 2 }, resources: {}, cards,
    phases: {
      lead: { id: 'lead', name: 'Заход' }, defend: { id: 'defend', name: 'Защита' },
      throwIn: { id: 'throwIn', name: 'Подкидывание' },
    },
    setup: ctx => deal(ctx, Object.keys(cards)),
    actions: {
      attack: rule('attack', (s, p) => ids(s, hand(p)).map(cardId => ({ kind: 'attack', cardId }))),
      defend: rule('defend', (s, p) => ids(s, hand(p)).map(cardId => ({ kind: 'defend', cardId }))),
      take: rule('take', () => [{ kind: 'take' }]),
      finish: rule('finish', () => [{ kind: 'finish' }]),
    },
    view, advance, outcome,
    validateState(s, issue): s is S {
      const trump = s.trump
      if (trump !== 'hearts' && trump !== 'diamonds' && trump !== 'clubs' && trump !== 'spades') return issue('trump')
      if (s.order.length !== 2 || s.turn.playerIds.length !== 1 || !s.order.includes(attacker(s))) return issue('turn')
      if (s.pending || s.queue.length) return issue('queue')
      const expected = { deck: 'drawPile', table: 'play', discard: 'discard',
        [hand(s.order[0]!)]: 'hand', [hand(s.order[1]!)]: 'hand' }
      if (Object.keys(s.zones).length !== 5) return issue('zones')
      for (const [id, kind] of Object.entries(expected)) {
        const zone = s.zones[id]
        if (zone?.kind !== kind || zone.ownerId !== s.order.find(p => hand(p) === id)) return issue('zones', id)
      }
      const copies = Object.values(s.cards)
      if (copies.length !== size || copies.some(c => c.ownerId !== undefined) ||
          new Set(copies.map(c => c.definitionId)).size !== size ||
          Object.values(s.zones).reduce((n, z) => n + z.cardIds.length, 0) !== size) return issue('cards')
      const table = ids(s, 'table'), deck = ids(s, 'deck')
      if (deck.length > size - 12 || deck.length && face(s, deck[0]!).suit !== trump) return issue('zones', 'deck')
      if (ids(s, 'discard').length % 2) return issue('zones', 'discard')
      const attackHand = ids(s, hand(attacker(s))).length, defendHand = ids(s, hand(defender(s))).length
      if (table.length > 12 || (table.length % 2 && !defendHand)) return issue('zones', 'table')
      if (deck.length && (attackHand + Math.ceil(table.length / 2) < 6 ||
          defendHand + Math.floor(table.length / 2) < 6)) return issue('zones')
      for (const [i, id] of table.entries()) {
        const card = face(s, id)
        if (i % 2 ? !beats(card, face(s, table[i - 1]!), trump)
          : i > 0 && !table.slice(0, i).some(prev => face(s, prev).rank === card.rank)) return issue('zones', 'table', i)
      }
      if (s.outcome) {
        if (deck.length || table.length || (s.turn.phaseId !== 'throwIn' && s.turn.phaseId !== 'defend') ||
            (s.turn.phaseId === 'defend' && !defendHand)) return issue('outcome')
        const empty = s.order.filter(id => !ids(s, hand(id)).length)
        if (s.outcome.kind === 'draw')
          return (empty.length === 2 && s.outcome.reason === 'bothOut') || issue('outcome')
        return (s.outcome.kind === 'victory' && s.outcome.reason === 'outOfCards' && empty.length === 1 &&
          s.outcome.winnerIds.length === 1 && s.outcome.winnerIds[0] === empty[0]) || issue('outcome')
      }
      if (!table.length && (!attackHand || !defendHand)) return issue('outcome')
      return s.turn.phaseId === phase(table.length) || issue('turn', 'phaseId')
    },
  }
}

export const games = { 36: new Game(config(36)), 52: new Game(config(52)) }
