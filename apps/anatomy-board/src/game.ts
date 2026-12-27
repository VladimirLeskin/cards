import { Game, GameError, playerIdForSeat, type MatchState, type MatchView, type Outcome, type Position } from '@deckforge/engine'
import { heroes } from './catalog.js'
import { available, createBoard, play, stats, type BoardState, type Move } from './rules.js'
import type { Board } from './geometry.js'

type Command = { kind: 'move'; id: string }
type Fact = { kind: 'played'; id: string }
type Seat = { name: string; hero: string }
type PublicPlayer = {
  id: string; name: string; hero: string; pos: string | null; points: number; count: number
  hand: string[]; plan?: string
}
type Table = Omit<MatchView, 'players'> & Pick<BoardState, 'advanced' | 'active' | 'owner' | 'phase' | 'prompt' | 'roll' |
  'initiative' | 'reaction' | 'diseases' | 'countdown' | 'effects' | 'result' | 'recycled' | 'log' | 'usePower'> & {
  board: Board; players: PublicPlayer[]; moves: Move[]; stats: ReturnType<typeof stats>
  left: number; discarded: number; reactionsLeft: number; transferTo?: number; exactSteps?: number
  trackFrom?: string; markerTo?: string; washFrom?: string
}
export type ParkState = MatchState<Command, {
  action: Command; event: Fact; cardData: object; seat: Seat; view: Table; mutable: 'park'
}> & { park: BoardState }
type S = Position<ParkState>
type Park = S['park']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
function message(value: unknown, kind: string) {
  return isRecord(value) && value.kind === kind && typeof value.id === 'string'
    && value.id.length > 0 && Object.keys(value).length === 2
}
const command = (value: unknown): value is Command => message(value, 'move')

// Match freezes the position. The reducer only writes to its own deep copy.
const choices = new WeakMap<Park, Map<string, Move>>()
function moves(park: Park) {
  let index = choices.get(park)
  if (!index) {
    index = new Map(available(park as BoardState).map(move => [move.id, move]))
    choices.set(park, index)
  }
  return index
}
function transition(park: Park, id: string) {
  const move = moves(park).get(id)
  if (!move) throw new Error('Недоступный ход')
  return play(park as BoardState, move)
}

function result(park: Park): Outcome | null {
  if (!park.result) return null
  const [first, ...others] = park.result.winners.map(playerIdForSeat)
  if (!first) return { kind: 'draw', reason: park.result.reason }
  return { kind: 'victory', reason: park.result.reason, winnerIds: [first, ...others] }
}

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false
  return Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k =>
    Object.hasOwn(b, k) && same(Reflect.get(a, k), Reflect.get(b, k)))
}

// Validate a save by replaying the commands, including pending choices and random rolls.
// Only a live match can retain a previous frozen history entry by identity across submits.
function replayValidator(advanced: boolean) {
  let previous: { fact: object; position: BoardState } | undefined
  return (s: S) => {
    const park = s.park
    if (park.advanced !== advanced || s.pending || s.queue.length || s.order.length !== park.players.length
      || s.order.length !== Object.keys(s.players).length || s.nextId !== 1
      || s.order.some((id, i) => id !== playerIdForSeat(i) || s.players[id]?.name !== heroes[park.players[i]!.hero]?.name)
      || !same(s.turn, { number: park.turn, playerIds: [playerIdForSeat(park.active)] })
      || !same(s.outcome, result(park)) || Object.keys(s.cards).length || Object.keys(s.zones).length) return false
    const history = s.history
    const cached = previous && previous.fact === history.at(-2) ? previous.position : undefined
    let expected = cached ?? createBoard(s.rng, park.players.map(p => p.hero), advanced)
    for (let i = cached ? history.length - 1 : 0; i < history.length; i++) {
      const fact = history[i]!
      if (fact.kind !== 'played') return false
      expected = transition(expected, fact.id)
    }
    if (!same(expected, park)) return false
    const fact = history.at(-1)
    if (fact) previous = { fact, position: expected }
    return true
  }
}

function isPark(v: unknown): v is BoardState {
  return isRecord(v) && Array.isArray(v.players) && v.players.length >= 2 && v.players.length <= 4
    && v.players.every(p => isRecord(p) && typeof p.hero === 'string' && Object.hasOwn(heroes, p.hero))
    && new Set(v.players.map(p => p.hero)).size === v.players.length && isRecord(v.board)
    && typeof v.active === 'number' && Number.isInteger(v.active) && !!v.players[v.active]
    && typeof v.turn === 'number' && Number.isSafeInteger(v.turn) && v.turn > 0
}

export function boardGame(advanced: boolean) {
  const verify = replayValidator(advanced)
  return new Game<ParkState>({
    name: 'Анатомический парк', playerCount: { min: 2, max: 4 },
    resources: {}, cards: {}, phases: {}, mutableFields: { park: isPark },
    validateSeat: (v): v is Seat => isRecord(v) && typeof v.hero === 'string' && Object.hasOwn(heroes, v.hero)
      && v.name === heroes[v.hero]!.name && Object.keys(v).length === 2,
    setup({ seats, seed }) {
      const ids = seats.map(s => s.input.hero)
      if (new Set(ids).size !== ids.length) throw new GameError('invalidOptions', ['players'])
      const park = createBoard(seed, ids, advanced)
      return {
        park, players: Object.fromEntries(seats.map(({ id, name }) => [id, { id, name, resources: {} }])),
        order: seats.map(s => s.id), cards: {}, zones: {},
        turn: { number: park.turn, playerIds: [playerIdForSeat(park.active)] },
      }
    },
    actions: { move: {
      validate: command,
      candidates: (s, p) => p === s.order[s.park.active] ? Array.from(moves(s.park).keys(), id => ({ kind: 'move', id })) : [],
      allowed: (s, p, a) => p === s.order[s.park.active] && moves(s.park).has(a.id),
      plan: (_, __, a) => ({ effects: [a] }),
    } },
    effectHandlers: { move: {
      validate: command,
      resolve: ({ state }, action) => ({
        changes: [], fields: { park: transition(state.park, action.id) },
        events: [{ kind: 'played', id: action.id }],
      }),
    } },
    events: { played: { validate: (v): v is Fact => message(v, 'played'), view: () => null } },
    advance(s) {
      const who = playerIdForSeat(s.park.active)
      if (who === s.turn.playerIds[0] && s.turn.number === s.park.turn) return null
      return { effects: [], turn: { playerIds: [who], number: Math.min(s.turn.number + 1, s.park.turn) } }
    },
    outcome: s => s.turn.number === s.park.turn && s.turn.playerIds[0] === s.order[s.park.active] ? result(s.park) : null,
    validateState: (s, issue): s is S => isPark(s.park) && verify(s as S) || issue('park'),
    view(s, viewerId) {
      const { active, owner, advanced, phase, prompt, roll, initiative, reaction, diseases, countdown,
        effects, result, recycled, log, usePower, deck, discard, reactions, board } = s.park
      const acting = s.order[active] === viewerId
      const task = s.park.queue[0]
      return {
        viewerId, turn: s.turn, outcome: s.outcome, history: [], decision: null, zones: {},
        active, owner, advanced, phase, prompt: acting ? prompt : '', roll, initiative, diseases, countdown, effects,
        ...(acting && task?.kind === 'line' ? { trackFrom: task.cell } : {}),
        ...(acting && task?.kind === 'marker' ? { markerTo: task.cell } : {}),
        ...(acting && task?.kind === 'wash' ? { washFrom: task.cell } : {}),
        ...(acting && task?.kind === 'pass' ? { transferTo: task.to } : {}),
        ...(acting && task?.kind === 'sneeze' ? { exactSteps: 3 } : {}),
        reaction: acting ? reaction : null, result, recycled, log, usePower,
        board: Object.fromEntries(Object.entries(board).map(([key, p]) =>
          [key, p.hidden ? { tile: 'back', hidden: true } : p])),
        left: deck.length, discarded: discard.length, reactionsLeft: reactions.length,
        players: s.park.players.map(({ hero, pos, hand, points, plan }, i) => {
          const id = s.order[i]!, mine = id === viewerId
          return { id, name: heroes[hero]!.name, hero, pos, points, count: hand.length,
            hand: mine ? hand : [], ...((mine || result) && plan ? { plan } : {}) }
        }),
        moves: acting && !result ? [...moves(s.park).values()] : [],
        stats: stats(s.park as BoardState, active),
      }
    },
  })
}
export function startGame(ids: string[], advanced: boolean, seed: number) {
  return boardGame(advanced).createMatch({ seed, players: ids.map(hero => ({ name: heroes[hero]?.name ?? '', hero })) })
}
export type BoardMatch = ReturnType<typeof startGame>
export type View = ReturnType<BoardMatch['getView']>
