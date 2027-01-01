import { playerIdForSeat } from '@deckforge/engine'
import { HostedRoom, isRoomFrame, multiplayer, type Frame } from '@deckforge/multiplayer'
import { restoreGame, startGame, type Card, type DeckSize, type GameMatch, type View } from './game.js'

export type Settings = { size: DeckSize }
export type RoomFrame = Frame<View, Settings>

const seats = ['first', 'second'] as const
const limits = { min: 2, max: 2 }
const first = playerIdForSeat(0), second = playerIdForSeat(1)
const size = (n: unknown): n is DeckSize => n === 36 || n === 52
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0
const count = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
const suit = (v: unknown) => v === 'clubs' || v === 'diamonds' || v === 'hearts' || v === 'spades'
const only = (v: object, ...keys: string[]) => Object.keys(v).every(key => keys.includes(key))

export class Room extends HostedRoom<View, Settings> {
  constructor(private readonly match: GameMatch, started = false) {
    super({ team: seats, host: 'first', settings: { size: match.getView(first).size }, started, revision: match.revision })
  }

  protected apply(seat: number, id: string) {
    return this.match.submit(playerIdForSeat(seat), id)
  }

  protected project(seat: number) {
    return { view: this.match.getView(playerIdForSeat(seat)) }
  }

  protected snapshot() { return this.match.save() }

  static restore(raw: unknown) {
    if (!record(raw) || raw.host !== 'first' || typeof raw.started !== 'boolean')
      throw Error('Некорректная комната')
    return new Room(restoreGame(raw.party), raw.started)
  }
}

// Only the guest reads a frame from the network. The host never sends a
// snapshot, opponent cards or the draw pile, even when reconnecting.
export function isFrame(value: unknown): value is RoomFrame {
  if (!isRoomFrame(value, limits, id => id === 'first' || id === 'second') ||
    !only(value, 'status', 'view', 'revision')) return false
  const { status, view: v } = value
  if (!only(status, 'size', 'team', 'host', 'bots', 'me', 'present', 'started') ||
    !size(status.size) || status.host !== 'first' || status.me !== 'second' ||
    status.team[0] !== 'first' || status.team[1] !== 'second') return false
  if (!status.started) return true

  const deckSize = status.size
  const card = (c: unknown): c is Card => record(c) && only(c, 'id', 'rank', 'suit') &&
    text(c.id) && suit(c.suit) && count(c.rank) && c.rank >= (deckSize === 36 ? 6 : 2) && c.rank <= 14
  if (!record(v) || !only(v, 'viewerId', 'actorId', 'attackerId', 'size', 'phase', 'turn', 'trump',
    'hand', 'opponentCount', 'table', 'deckCount', 'bottom', 'discardCount', 'moves', 'outcome', 'log') ||
    v.viewerId !== second || v.size !== deckSize || !suit(v.trump) || !count(v.turn) || !v.turn ||
    (v.attackerId !== first && v.attackerId !== second) ||
    (v.phase !== 'lead' && v.phase !== 'throwIn' && v.phase !== 'defend') ||
    !Array.isArray(v.hand) || !v.hand.every(card) || !count(v.opponentCount) ||
    !Array.isArray(v.table) || v.table.length > 12 || !v.table.every(card) ||
    !count(v.discardCount) || v.discardCount % 2 !== 0 || !count(v.deckCount) || v.deckCount > deckSize - 12 ||
    (v.deckCount ? !card(v.bottom) || v.bottom.suit !== v.trump : v.bottom !== null) ||
    v.hand.length + v.opponentCount + v.table.length + v.deckCount + v.discardCount !== deckSize ||
    !Array.isArray(v.moves)) return false

  const visible = [...v.hand, ...v.table]
  if (card(v.bottom)) visible.push(v.bottom)
  if (new Set(visible.map(c => c.id)).size !== visible.length ||
    new Set(visible.map(c => c.suit + c.rank)).size !== visible.length) return false
  const result = v.outcome
  if (result !== null) {
    if (!record(result) || !text(result.reason) || v.actorId !== null || v.moves.length || v.table.length || v.deckCount) return false
    if (result.kind === 'draw')
      return only(result, 'kind', 'reason') && !v.hand.length && !v.opponentCount
    return result.kind === 'victory' && only(result, 'kind', 'reason', 'winnerIds') &&
      Array.isArray(result.winnerIds) && result.winnerIds.length === 1 &&
      (result.winnerIds[0] === first ? !v.opponentCount && v.hand.length > 0 :
        result.winnerIds[0] === second && !v.hand.length && v.opponentCount > 0)
  }

  const defender = v.attackerId === first ? second : first
  if (v.actorId !== (v.phase === 'defend' ? defender : v.attackerId) ||
    v.phase !== (!v.table.length ? 'lead' : v.table.length % 2 ? 'defend' : 'throwIn') ||
    (v.moves.length > 0) !== (v.actorId === second)) return false
  const held = new Set(v.hand.map(c => c.id))
  return v.moves.every(m => {
    if (!record(m) || !text(m.id)) return false
    if (m.kind === 'take' || m.kind === 'finish')
      return only(m, 'id', 'kind') && v.phase === (m.kind === 'take' ? 'defend' : 'throwIn')
    return only(m, 'id', 'kind', 'cardId') && text(m.cardId) && held.has(m.cardId) &&
      m.kind === (v.phase === 'defend' ? 'defend' : 'attack')
  })
}

export function roomNetwork(formatInvite: (token: string) => string) {
  return multiplayer<RoomFrame, Settings>({
    namespace: 'deckforge.durak', heroes: seats, limits, formatInvite, isFrame, restore: Room.restore,
    isSettings: (v): v is Settings => record(v) && only(v, 'size') && size(v.size),
    createRoom(team, host, bots, settings, seed) {
      if (host !== 'first' || team[0] !== 'first' || team[1] !== 'second' || bots.size)
        throw Error('Некорректные места за столом')
      return new Room(startGame(settings.size, seed))
    },
  })
}
