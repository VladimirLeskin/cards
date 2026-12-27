import { boardGame, type BoardMatch, type View } from './game.js'
import { record } from './model.js'

// Who operates a seat is a setting of this device, outside the rules and command log.
export function saveParty(match: BoardMatch, bots: ReadonlySet<string>) {
  return { ...match.save(), bots: [...bots] }
}

export function loadParty(data: unknown) {
  if (!record(data) || typeof data.advanced !== 'boolean') throw Error('Нет данных партии')
  const { bots = [], ...snapshot } = data
  const match = boardGame(data.advanced).restoreMatch(snapshot)
  const team = match.getView(match.actorId).players.map(p => p.hero)
  if (!Array.isArray(bots) || bots.length >= team.length || new Set(bots).size !== bots.length ||
    !bots.every(hero => team.includes(hero))) throw Error('Некорректный состав участников')
  return { match, bots: new Set<string>(bots) }
}

export function computerTurn(view: View, bots: ReadonlySet<string>) {
  return !view.result && bots.has(view.players[view.active]!.hero)
}

export function handoff(view: View, bots: ReadonlySet<string>) {
  return !view.result && !computerTurn(view, bots) && view.players.length - bots.size > 1
}

// Never pass the computer's private choices, draw history or card faces to the UI.
// The strategy gets the responder's own view separately, just before submission.
export function spectator(view: View): View {
  return {
    ...view, moves: [], prompt: '', decision: null, history: [], log: [], zones: { hand: [] },
    players: view.players.map(({ plan, ...p }) => ({ ...p, hand: [] })),
  }
}
