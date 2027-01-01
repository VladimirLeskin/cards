import { playerIdForSeat } from '@deckforge/engine'
import { HostedRoom, isRoomFrame, multiplayer, type Frame } from '@deckforge/multiplayer'
import { restoreGame, startGame, type GameMatch } from './game.js'
import { bids, docks, rounds, tokens, type Merchant, type Move, type Token, type View } from './model.js'

type Settings = Record<never, never>
export type RoomFrame = Frame<View, Settings>
const limits = { min: 2, max: tokens.length }
const token = (id: unknown): id is Token => tokens.some((t) => t === id)
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const only = (v: object, ...keys: string[]) => Object.keys(v).every((key) => keys.includes(key))
const natural = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0
const dock = (v: unknown): v is number => natural(v) && v < docks.length

export class Room extends HostedRoom<View, Settings> {
  constructor(
    private readonly match: GameMatch,
    host: Token,
    started = false,
  ) {
    const team = match.getView(playerIdForSeat(0)).players.map((p) => p.token)
    super({ team, host, settings: {}, started, revision: match.revision })
  }

  protected apply(seat: number, id: string) {
    return this.match.submit(playerIdForSeat(seat), id)
  }

  protected project(seat: number) {
    // Bid IDs and receipts stay on the bidder's channel, even during animations.
    return { view: this.match.getView(playerIdForSeat(seat)) }
  }

  protected snapshot() {
    return this.match.save()
  }

  static restore(raw: unknown) {
    if (!record(raw) || !token(raw.host) || typeof raw.started !== 'boolean')
      throw Error('Некорректная комната')
    return new Room(restoreGame(raw.party), raw.host, raw.started)
  }
}

const actions: Record<View['phase'], readonly Move['kind'][]> = {
  roll: ['roll'],
  sail: ['sail'],
  purchase: ['buy', 'auction'],
  upgrade: ['upgrade', 'skip'],
  auction: ['bid'],
  finished: [],
}

function validMove(m: unknown, phase: View['phase'], cash: number) {
  if (!record(m) || !text(m.id) || !text(m.label) || !actions[phase].some((kind) => kind === m.kind))
    return false
  if (m.kind === 'sail') return only(m, 'id', 'label', 'kind', 'dock') && dock(m.dock)
  if (m.kind === 'bid')
    return only(m, 'id', 'label', 'kind', 'bid') && bids.some((n) => n === m.bid && n <= cash)
  return only(m, 'id', 'label', 'kind')
}

function merchant(value: unknown, seat: number, team: string[]): value is Merchant {
  return (
    record(value) &&
    only(value, 'id', 'token', 'cash', 'capital', 'position') &&
    value.id === playerIdForSeat(seat) &&
    value.token === team[seat] &&
    dock(value.position) &&
    natural(value.cash) &&
    natural(value.capital) &&
    value.capital >= value.cash
  )
}

// isRoomFrame checks the common envelope, including guest identity and plain log strings.
export function isFrame(value: unknown): value is RoomFrame {
  if (!isRoomFrame(value, limits, token) || !only(value, 'status', 'view', 'revision')) return false
  const { status, view: v } = value
  const { team, me } = status
  if (!only(status, 'team', 'host', 'bots', 'me', 'present', 'started') || status.bots.length) return false
  if (!status.started) return true
  const seat = team.indexOf(me)
  if (
    !record(v) ||
    !only(
      v,
      'viewerId',
      'activeId',
      'phase',
      'round',
      'players',
      'properties',
      'dice',
      'moves',
      'log',
      'outcome',
    ) ||
    v.viewerId !== playerIdForSeat(seat) ||
    !natural(v.round) ||
    v.round < 1 ||
    v.round > rounds ||
    !text(v.phase) ||
    !Object.hasOwn(actions, v.phase) ||
    !Array.isArray(v.players) ||
    v.players.length !== team.length ||
    !v.players.every((p, i) => merchant(p, i, team))
  )
    return false

  const players: Merchant[] = v.players
  const known = (id: unknown) => players.some((p) => p.id === id)
  const phase = v.phase as View['phase']
  if (
    !known(v.activeId) ||
    !Array.isArray(v.properties) ||
    v.properties.length !== docks.length ||
    !v.properties.every(
      (p) =>
        record(p) &&
        only(p, 'ownerId', 'upgraded') &&
        typeof p.upgraded === 'boolean' &&
        (p.ownerId === null ? !p.upgraded : known(p.ownerId)),
    ) ||
    !Array.isArray(v.dice) ||
    v.dice.length !== (phase === 'roll' ? 0 : 2) ||
    !v.dice.every((n) => natural(n) && n >= 1 && n <= 6) ||
    !Array.isArray(v.moves) ||
    !v.moves.every((m) => validMove(m, phase, players[seat]!.cash)) ||
    new Set(v.moves.map((m) => m.id)).size !== v.moves.length
  )
    return false

  // Every merchant can bid, including guests who do not own this turn.
  if (phase !== 'finished')
    return v.outcome === null && (phase === 'auction' || v.moves.length > 0 === (v.viewerId === v.activeId))

  const result = v.outcome
  if (!record(result) || !text(result.reason)) return false
  if (result.kind === 'draw') return only(result, 'kind', 'reason')
  return (
    result.kind === 'victory' &&
    only(result, 'kind', 'reason', 'winnerIds') &&
    Array.isArray(result.winnerIds) &&
    result.winnerIds.length > 0 &&
    result.winnerIds.every(known) &&
    new Set(result.winnerIds).size === result.winnerIds.length
  )
}

export function roomNetwork(formatInvite: (token: string) => string) {
  const network = multiplayer<RoomFrame, Settings>({
    namespace: 'deckforge.harbor',
    heroes: tokens,
    limits,
    formatInvite,
    restore: Room.restore,
    isFrame,
    isSettings: (s: unknown): s is Settings => record(s) && Object.keys(s).length === 0,
    createRoom(team, host, bots, _, seed) {
      if (!token(host) || !team.every(token) || bots.size) throw Error('Неверный состав комнаты')
      return new Room(startGame(team, seed), host)
    },
  })
  // Reject unsupported bot seats before a lobby can be created or resumed.
  function check(host: ReturnType<typeof network.createHost>) {
    if (host.draft.seats.some((s) => s?.peer === 'bot')) throw Error('Для сетевой партии нужны живые игроки')
    return host
  }
  return {
    Online: network.Online,
    createHost: (setup: Parameters<typeof network.createHost>[0]) => check(network.createHost(setup)),
    restoreHost: () => check(network.restoreHost()),
  }
}

export type SealedBid = { round: number; player: string; dock: number; amount: number; revision: number }
type BidSession = Pick<
  InstanceType<ReturnType<typeof roomNetwork>['Online']>,
  'display' | 'closed' | 'pendingMove' | 'play'
>

// A rival can advance the room revision while our sealed bid is in flight.
// Keep the intent only until the host removes our options or closes this auction.
export function reconcileBid(
  bid: SealedBid | undefined,
  session: BidSession,
  frame: RoomFrame,
): SealedBid | undefined {
  if (!bid || session.closed) return
  const { view, revision } = frame
  if (session.pendingMove || revision < bid.revision) return bid
  if (
    revision === bid.revision ||
    view?.phase !== 'auction' ||
    view.round !== bid.round ||
    view.activeId !== bid.player ||
    view.players.find((p) => p.id === view.activeId)?.position !== bid.dock
  )
    return
  const retry = view.moves.find((m) => m.kind === 'bid' && m.bid === bid.amount)
  if (!retry) return
  if (!session.display.connected) return bid
  session.play(retry.id)
  return { ...bid, revision }
}
