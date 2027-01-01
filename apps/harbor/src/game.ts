import { GameError, playerIdForSeat, type Action } from '@deckforge/engine'
import { bids, docks, names, rounds, tokens, type Move, type Token, type View } from './model.js'
import { harbor, offerId, type Harbor } from './rules.js'

type Command = { playerId: string; moveId: string }
export type GameMatch = ReturnType<typeof startGame>
const labels = {
  roll: 'Бросить кубики', buy: 'Купить', auction: 'Открыть торги',
  upgrade: 'Улучшить', skip: 'Пропустить',
}

function describe(action: Action<Harbor>, prefix: string): Move {
  if (action.kind === 'choose') {
    const bid = bids.find(n => action.optionId === offerId(n))
    if (bid === undefined) throw new GameError('ruleError')
    return { kind: 'bid', id: prefix + 'bid-' + bid, bid, label: bid ? 'Ставка ' + bid : 'Пас' }
  }
  if (action.kind === 'sail') {
    return { kind: 'sail', id: prefix + 'sail-' + action.dock, dock: action.dock, label: docks[action.dock]!.name }
  }
  return { kind: action.kind, id: prefix + action.kind, label: labels[action.kind] }
}

function validTeam(team: unknown): team is Token[] {
  return Array.isArray(team) && team.length >= 2 && team.length <= tokens.length &&
    new Set(team).size === team.length && team.every(t => tokens.includes(t))
}

export function startGame(input: readonly Token[], seed: number) {
  if (!validTeam(input)) throw new GameError('invalidOptions')
  const team = [...input], ids = team.map((_, i) => playerIdForSeat(i))
  const match = harbor.createMatch({ seed, players: team.map(token => ({ name: names[token] })) })
  const commands: Command[] = []

  function options(playerId: string) {
    const prefix = 'm' + commands.length + '-' + playerId + '-'
    return match.getAvailableActions(playerId).map(action => ({ action, move: describe(action, prefix) }))
  }
  return {
    get revision() { return commands.length },
    getView(playerId: string): View {
      const v = match.getView(playerId)
      return {
        viewerId: playerId, activeId: v.turn.playerIds[0]!, phase: v.phase, round: v.round,
        players: v.players.map(({ id, cash, capital, position }, i) => ({ id, token: team[i]!, cash, capital, position })),
        properties: v.zones.properties, dice: v.dice, moves: options(playerId).map(o => o.move),
        log: v.history.map(e => e.line), outcome: v.outcome,
      }
    },
    submit(playerId: string, moveId: string) {
      if (!ids.includes(playerId)) return false
      const choice = options(playerId).find(o => o.move.id === moveId)
      if (!choice || !match.submit(playerId, choice.action).ok) return false
      commands.push({ playerId, moveId })
      return true
    },
    save: () => ({ format: 1 as const, seed, team: [...team], commands: structuredClone(commands) }),
  }
}

const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
export function restoreGame(raw: unknown): GameMatch {
  if (!record(raw) || Object.keys(raw).length !== 4 || raw.format !== 1 || !validTeam(raw.team) ||
      typeof raw.seed !== 'number' || !Number.isInteger(raw.seed) || raw.seed < 0 || raw.seed > 0xffffffff ||
      !Array.isArray(raw.commands) || raw.commands.length > rounds * raw.team.length * (3 + raw.team.length))
    throw new GameError('invalidSnapshot')
  const game = startGame(raw.team, raw.seed)
  for (const command of raw.commands) {
    if (!record(command) || Object.keys(command).length !== 2 || typeof command.playerId !== 'string' ||
      typeof command.moveId !== 'string' || !game.submit(command.playerId, command.moveId)) throw new GameError('invalidSnapshot')
  }
  return game
}

export function chooseBotMove(v: View): Move {
  if (!v.moves.length) throw new Error('Нет доступных действий')
  const me = v.players.find(p => p.id === v.viewerId)!
  const dock = v.players.find(p => p.id === v.activeId)!.position
  const owned = (i: number) => v.properties.filter((p, index) =>
    p.ownerId === me.id && docks[index]!.sector === docks[i]!.sector).length
  if (v.phase === 'auction') {
    // Bid for cash flow and a complete sector. Only the bidder's own options are visible.
    const limit = docks[dock]!.price - 1 + owned(dock) * 2
    return v.moves.filter(m => m.bid! <= limit).at(-1)!
  }
  if (v.phase === 'sail') {
    const score = (i: number) => {
      const p = v.properties[i]!, d = docks[i]!
      if (!p.ownerId) return d.income + d.rent + 3 * owned(i)
      if (p.ownerId === me.id) return d.income + (p.upgraded ? 0 : 3)
      return d.income - d.rent - (p.upgraded ? 3 : 0)
    }
    return v.moves.reduce((a, b) => score(a.dock!) >= score(b.dock!) ? a : b)
  }
  return v.moves.find(m => m.kind === 'buy' || m.kind === 'upgrade') ?? v.moves[0]!
}
