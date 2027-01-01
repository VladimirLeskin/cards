import { playerIdForSeat } from '@deckforge/engine'
import { HostedRoom, isRoomFrame, multiplayer, type Frame } from '@deckforge/multiplayer'
import { maxPlayers, restoreGame, startGame, type Card, type DeckSize, type GameMatch, type View } from './game.js'

export type Settings = { size: DeckSize }
export type RoomFrame = Frame<View, Settings>

export const seats = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'] as const
const limits = { min: 2, max: seats.length }
const size = (n: unknown): n is DeckSize => n === 36 || n === 52
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0
const count = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
const suit = (v: unknown) => v === 'clubs' || v === 'diamonds' || v === 'hearts' || v === 'spades'
const only = (v: object, ...keys: string[]) => Object.keys(v).every(key => keys.includes(key))

export class Room extends HostedRoom<View, Settings> {
  constructor(private readonly match: GameMatch, started = false) {
    const { players, size } = match.getView(playerIdForSeat(0))
    super({ team: seats.slice(0, players.length), host: 'first', settings: { size }, started, revision: match.revision })
  }

  protected apply(seat: number, id: string) {
    return this.match.submit(playerIdForSeat(seat), id)
  }

  protected project(seat: number) {
    return { view: this.match.getView(playerIdForSeat(seat)) }
  }

  protected snapshot() { return this.match.save() }

  protected override canContinueWithout(absent: readonly number[]) {
    const { players } = this.match.getView(playerIdForSeat(0))
    return absent.every(index => players[index]!.out)
  }

  static restore(raw: unknown) {
    if (!record(raw) || raw.host !== 'first' || typeof raw.started !== 'boolean')
      throw Error('Некорректная комната')
    return new Room(restoreGame(raw.party), raw.started)
  }
}

function isPlayer(p: unknown, index: number): p is View['players'][number] {
  return record(p) && only(p, 'id', 'count', 'out') && p.id === playerIdForSeat(index) &&
    count(p.count) && typeof p.out === 'boolean' && (!p.out || p.count === 0)
}

// Only the guest reads a frame from the network. The host never sends a
// snapshot, opponent cards or the draw pile, even when reconnecting.
export function isFrame(value: unknown): value is RoomFrame {
  if (!isRoomFrame(value, limits, id => seats.some(seat => seat === id), { allowAbsentGuests: true }) ||
    !only(value, 'status', 'view', 'revision')) return false
  const { status, view: v } = value
  const { team, me } = status
  if (!only(status, 'size', 'team', 'host', 'bots', 'me', 'present', 'started', 'canContinue') ||
    !size(status.size) || team.length > maxPlayers(status.size) || status.host !== 'first' ||
    status.bots.length || team.some((id, i) => id !== seats[i])) return false
  if (!status.started) return true

  const deckSize = status.size
  const card = (c: unknown): c is Card => record(c) && only(c, 'id', 'rank', 'suit') &&
    text(c.id) && suit(c.suit) && count(c.rank) && c.rank >= (deckSize === 36 ? 6 : 2) && c.rank <= 14
  if (!record(v) || !only(v, 'viewerId', 'actorId', 'attackerId', 'defenderId', 'canFinish', 'players', 'size', 'phase', 'turn', 'trump',
    'hand', 'opponentCount', 'table', 'deckCount', 'bottom', 'discardCount', 'moves', 'outcome', 'log') ||
    v.viewerId !== playerIdForSeat(team.indexOf(me)) || v.size !== deckSize || !suit(v.trump) || !count(v.turn) || !v.turn ||
    !Array.isArray(v.players) || v.players.length !== team.length || !v.players.every(isPlayer) ||
    typeof v.canFinish !== 'boolean' || (v.canFinish && v.phase !== 'throwIn') ||
    (v.phase !== 'lead' && v.phase !== 'throwIn' && v.phase !== 'defend') ||
    !Array.isArray(v.hand) || !v.hand.every(card) || !count(v.opponentCount) ||
    !Array.isArray(v.table) || v.table.length > 12 || !v.table.every(card) ||
    !count(v.discardCount) || v.discardCount % 2 !== 0 || !count(v.deckCount) || v.deckCount > deckSize - 6 * team.length ||
    (v.deckCount ? !card(v.bottom) || v.bottom.suit !== v.trump : v.bottom !== null) ||
    v.hand.length + v.opponentCount + v.table.length + v.deckCount + v.discardCount !== deckSize ||
    !Array.isArray(v.moves)) return false

  const players = v.players
  const absent = players.filter((_, i) => !status.present.includes(team[i]!))
  if (!!status.canContinue !== (absent.length > 0 && absent.every(p => p.out))) return false
  const attacker = players.find(p => p.id === v.attackerId)
  const defender = players.find(p => p.id === v.defenderId)
  if (players[team.indexOf(me)]!.count !== v.hand.length ||
    players.reduce((total, p) => total + p.count, 0) !== v.hand.length + v.opponentCount ||
    (v.deckCount && players.some(p => p.out)) || !attacker || !defender || attacker === defender) return false
  const visible = [...v.hand, ...v.table]
  if (card(v.bottom)) visible.push(v.bottom)
  if (new Set(visible.map(c => c.id)).size !== visible.length ||
    new Set(visible.map(c => c.suit + c.rank)).size !== visible.length) return false
  const result = v.outcome
  if (result !== null) {
    if (!record(result) || !text(result.reason) || v.actorId !== null || v.moves.length || v.table.length ||
      v.deckCount || v.canFinish || players.some(p => p.out !== (p.count === 0))) return false
    const winners = players.filter(p => !p.count).map(p => p.id)
    if (result.kind === 'draw')
      return only(result, 'kind', 'reason') && winners.length === players.length
    return result.kind === 'victory' && only(result, 'kind', 'reason', 'winnerIds') &&
      winners.length === players.length - 1 && Array.isArray(result.winnerIds) &&
      result.winnerIds.length === winners.length && result.winnerIds.every((id, i) => id === winners[i])
  }

  if (attacker.out || defender.out || !players.some(p => p.id === v.actorId && !p.out) ||
    (v.phase === 'lead' && v.actorId !== v.attackerId) ||
    (v.phase === 'defend') !== (v.actorId === v.defenderId) ||
    v.phase !== (!v.table.length ? 'lead' : v.table.length % 2 ? 'defend' : 'throwIn') ||
    (v.moves.length > 0) !== (v.actorId === v.viewerId)) return false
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
    namespace: 'deckforge.durak', heroes: seats, fixedSeats: true, limits, formatInvite, isFrame, restore: Room.restore,
    isSettings: (v, playerCount): v is Settings =>
      record(v) && only(v, 'size') && size(v.size) && playerCount <= maxPlayers(v.size),
    createRoom(team, host, bots, settings, seed) {
      if (host !== 'first' || team.some((id, i) => id !== seats[i]) || bots.size)
        throw Error('Некорректные места за столом')
      return new Room(startGame(settings.size, seed, team.length))
    },
  })
}
