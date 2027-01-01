import { GameError, playerIdForSeat, type Outcome } from '@deckforge/engine'
import { games, type Card, type Command, type DeckSize, type Phase, type Suit } from './rules.js'

export type { Card, DeckSize, Face, Suit } from './rules.js'
export { chooseBotMove } from './bot.js'

export type Move = { id: string; kind: Command['kind']; cardId?: string }
export type View = {
  viewerId: string
  actorId: string | null
  attackerId: string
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

export function startGame(size: DeckSize, seed: number) {
  if (size !== 36 && size !== 52) throw new GameError('invalidOptions')
  const match = games[size].createMatch({ seed, players: [{ name: 'Игрок 1' }, { name: 'Игрок 2' }] })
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
      const { actorId, turn, phase, trump, zones, history, outcome } = match.getView(playerId)
      return {
        viewerId: playerId, actorId, attackerId: turn.playerIds[0]!, size, turn: turn.number, phase, trump, ...zones,
        moves: options(playerId).map(({ id, action }) => ({ id, ...action })), outcome,
        log: history.map(e => e.line),
      }
    },
    submit(playerId: string, moveId: string) {
      if (playerId !== playerIdForSeat(0) && playerId !== playerIdForSeat(1)) return false
      const choice = options(playerId).find(m => m.id === moveId)
      if (!choice || !match.submit(playerId, choice.action).ok) return false
      commands.push({ playerId, moveId })
      return true
    },
    save: () => ({ format: 1 as const, size, seed, commands: structuredClone(commands) }),
  }
}

function invalid(): never { throw new GameError('invalidSnapshot') }

export function restoreGame(raw: unknown): GameMatch {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || Object.keys(raw).length !== 4 ||
      !('format' in raw) || raw.format !== 1 || !('size' in raw) || (raw.size !== 36 && raw.size !== 52) ||
      !('seed' in raw) || typeof raw.seed !== 'number' || !Number.isInteger(raw.seed) || raw.seed < 0 ||
      raw.seed > 0xffffffff || !('commands' in raw) || !Array.isArray(raw.commands)) return invalid()
  const match = startGame(raw.size, raw.seed)
  for (const entry of raw.commands) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry) || Object.keys(entry).length !== 2 ||
        typeof entry.playerId !== 'string' || typeof entry.moveId !== 'string' ||
        !match.submit(entry.playerId, entry.moveId)) return invalid()
  }
  return match
}
