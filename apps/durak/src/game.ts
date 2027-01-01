import { GameError, playerIdForSeat, type Outcome } from '@deckforge/engine'
import { games, maxPlayers, type Card, type Command, type DeckSize, type Phase, type Suit } from './rules.js'

export { maxPlayers }
export type { Card, DeckSize, Face, Suit } from './rules.js'
export { chooseBotMove } from './bot.js'

export type Move = { id: string; kind: Command['kind']; cardId?: string }
export type View = {
  viewerId: string
  actorId: string | null
  attackerId: string
  defenderId: string
  canFinish: boolean
  players: readonly { id: string; count: number; out: boolean }[]
  size: DeckSize
  phase: Phase
  turn: number
  trump: Suit
  hand: readonly Card[]
  opponentCount: number
  table: readonly Card[]
  deckCount: number
  bottom: Card | null
  discardCount: number
  moves: readonly Move[]
  outcome: Outcome | null
  log: string[]
}

type Entry = { playerId: string; moveId: string }
export type GameMatch = ReturnType<typeof startGame>

function validCount(size: DeckSize, value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 2 && value <= maxPlayers(size)
}

export function startGame(size: DeckSize, seed: number, playerCount = 2) {
  if ((size !== 36 && size !== 52) || !validCount(size, playerCount)) throw new GameError('invalidOptions')
  const players = Array.from({ length: playerCount }, (_, i) => ({ name: 'Игрок ' + (i + 1) }))
  const seats = players.map((_, i) => playerIdForSeat(i))
  const match = games[size].createMatch({ seed, players })
  const commands: Entry[] = []

  function options(playerId: string) {
    return match.getAvailableActions(playerId).map(action => {
      if (action.kind === 'choose') throw new GameError('ruleError')
      const id = 'm' + commands.length + '-' + action.kind + ('cardId' in action ? '-' + action.cardId : '')
      return { id, action }
    })
  }
  return {
    get revision() { return commands.length },
    getView(playerId: string): View {
      const { actorId, turn, phase, trump, zones, history, outcome, players, canFinish } = match.getView(playerId)
      return {
        viewerId: playerId, actorId, attackerId: turn.playerIds[0]!, size, turn: turn.number, phase, trump, ...zones,
        defenderId: turn.playerIds[1]!, canFinish, players: players.map(({ id, count, out }) => ({ id, count, out })),
        moves: options(playerId).map(({ id, action }) => ({ id, ...action })), outcome,
        log: history.map(e => e.line),
      }
    },
    submit(playerId: string, moveId: string) {
      if (!seats.includes(playerId)) return false
      const choice = options(playerId).find(m => m.id === moveId)
      if (!choice || !match.submit(playerId, choice.action).ok) return false
      commands.push({ playerId, moveId })
      return true
    },
    save: () => ({ format: 1 as const, size, seed, playerCount, commands: structuredClone(commands) }),
  }
}

function invalid(): never { throw new GameError('invalidSnapshot') }

export function restoreGame(raw: unknown): GameMatch {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) ||
      !('format' in raw) || raw.format !== 1 || !('size' in raw) || (raw.size !== 36 && raw.size !== 52) ||
      !('seed' in raw) || typeof raw.seed !== 'number' || !Number.isInteger(raw.seed) || raw.seed < 0 ||
      raw.seed > 0xffffffff || !('commands' in raw) || !Array.isArray(raw.commands)) return invalid()
  // The original two-seat format had no playerCount.
  const count = 'playerCount' in raw ? raw.playerCount : 2
  if (Object.keys(raw).length !== ('playerCount' in raw ? 5 : 4) || !validCount(raw.size, count)) return invalid()
  const match = startGame(raw.size, raw.seed, count)
  for (const entry of raw.commands) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry) || Object.keys(entry).length !== 2 ||
        typeof entry.playerId !== 'string' || typeof entry.moveId !== 'string' ||
        !match.submit(entry.playerId, entry.moveId)) return invalid()
  }
  return match
}
