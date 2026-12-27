import { Game, GameError, playerIdForSeat, type MatchState, type MatchView, type Outcome, type Position } from '@deckforge/engine'
import { heroes, type HeroId } from './catalog.js'
import { available, phase, play, prepare, prompt, type Battle, type Move } from './rules.js'

export type { HeroId, Move }
type Command = { kind: 'move'; id: string }
type Fact = { kind: 'played'; id: string }
type Seat = { name: string; hero: HeroId }
type Table = Omit<MatchView, 'players'> & Pick<Battle, 'difficulty' | 'owner' | 'location' | 'influence' |
  'villain' | 'damage' | 'defeated' | 'event' | 'eventDiscard' | 'market' | 'log' | 'result'> & {
  active: number; phase: ReturnType<typeof phase>; prompt: string; moves: Move[]
  eventsLeft: number; villainsLeft: number; marketLeft: number
  players: (Omit<Battle['players'][number], 'deck'> & { id: string; name: string; deck: number })[]
}
type State = MatchState<Command, {
  action: Command; event: Fact; cardData: object; seat: Seat; view: Table; mutable: 'battle'
}> & { battle: Battle }
type S = Position<State>

function record(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}
const message = (v: unknown, kind: string) => record(v) && v.kind === kind && typeof v.id === 'string'
  && Object.keys(v).length === 2
const command = (v: unknown): v is Command => message(v, 'move')
const hero = (id: unknown): id is HeroId => typeof id === 'string' && Object.hasOwn(heroes, id)

function isBattle(v: unknown): v is Battle {
  return record(v) && typeof v.difficulty === 'number' && [0, 1, 2, 3].includes(v.difficulty) &&
    Array.isArray(v.players) && v.players.length >= 2 && v.players.length <= 4 &&
    v.players.every(p => record(p) && hero(p.hero)) && new Set(v.players.map(p => p.hero)).size === v.players.length &&
    typeof v.owner === 'number' && Number.isInteger(v.owner) && !!v.players[v.owner] &&
    typeof v.turn === 'number' && Number.isSafeInteger(v.turn) && v.turn > 0
}

function outcome(b: S['battle']): Outcome | null {
  if (b.result === 'defeat') return { kind: 'defeat', reason: 'locations' }
  if (b.result === 'victory') return { kind: 'victory', reason: 'villains',
    winnerIds: [playerIdForSeat(0), ...b.players.slice(1).map((_, i) => playerIdForSeat(i + 1))] }
  return null
}

const choices = (b: S['battle']) => available(b as Battle)
function transition(b: S['battle'], id: string) {
  const move = choices(b).find(m => m.id === id)
  if (!move) throw Error('Недоступная команда')
  return play(b as Battle, move)
}
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false
  return Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k =>
    Object.hasOwn(b, k) && same(Reflect.get(a, k), Reflect.get(b, k)))
}

// Rebuild every loaded position from its setup and public commands. A live
// match shares frozen facts between commits, so only its latest move is new.
function validator() {
  let previous: { fact: object; battle: Battle } | undefined
  return (s: S) => {
    const b = s.battle
    if (s.pending || s.queue.length || s.history.length !== b.revision || s.nextId !== 1 ||
      s.order.length !== b.players.length || Object.keys(s.players).length !== b.players.length ||
      s.order.some((id, i) => id !== playerIdForSeat(i) ||
        !same(s.players[id], { id, name: heroes[b.players[i]!.hero].name, resources: {} })) ||
      !same(s.turn, { number: b.turn, playerIds: [playerIdForSeat(b.owner)] }) || !same(s.outcome, outcome(b)) ||
      Object.keys(s.cards).length || Object.keys(s.zones).length || s.tokens || s.counters || s.dice) return false
    const cached = previous && previous.fact === s.history.at(-2) ? previous.battle : undefined
    let expected = cached ?? prepare(b.players.map(p => p.hero), b.difficulty, s.rng)
    for (let i = expected.revision; i < s.history.length; i++) {
      const fact = s.history[i]!
      if (fact.kind !== 'played') return false
      expected = transition(expected, fact.id)
    }
    if (!same(expected, b)) return false
    const fact = s.history.at(-1)
    if (fact) previous = { fact, battle: expected }
    return true
  }
}

function game(difficulty = 0) {
  const check = validator()
  return new Game<State>({
    name: 'Битва за Хогвартс', playerCount: { min: 2, max: 4 },
    resources: {}, cards: {}, phases: {}, mutableFields: { battle: isBattle },
    validateSeat: (v): v is Seat => record(v) && hero(v.hero) && v.name === heroes[v.hero].name &&
      Object.keys(v).length === 2,
    setup({ seats, seed }) {
      const ids = seats.map(s => s.input.hero)
      if (new Set(ids).size !== ids.length) throw new GameError('invalidOptions', ['players'])
      return {
        battle: prepare(ids, difficulty, seed),
        players: Object.fromEntries(seats.map(({ id, name }) => [id, { id, name, resources: {} }])),
        order: seats.map(s => s.id), cards: {}, zones: {}, turn: { number: 1, playerIds: [seats[0]!.id] },
      }
    },
    actions: { move: {
      validate: command,
      candidates: (s, p) => p === s.order[s.battle.owner] ? choices(s.battle).map(m => ({ kind: 'move', id: m.id })) : [],
      allowed: (s, p, a) => p === s.order[s.battle.owner] && choices(s.battle).some(m => m.id === a.id),
      plan: (_, __, a) => ({ effects: [a] }),
    } },
    effectHandlers: { move: {
      validate: command,
      resolve: ({ state }, action) => ({
        changes: [], fields: { battle: transition(state.battle, action.id) },
        events: [{ kind: 'played', id: action.id }],
      }),
    } },
    events: { played: { validate: (v): v is Fact => message(v, 'played'), view: () => null } },
    advance(s) {
      if (s.battle.turn === s.turn.number) return null
      return { effects: [], turn: { number: s.battle.turn, playerIds: [playerIdForSeat(s.battle.owner)] } }
    },
    outcome: s => outcome(s.battle),
    validateState: (s, issue): s is S => isBattle(s.battle) && check(s as S) || issue('battle'),
    view(s, viewerId) {
      const b = s.battle as Battle
      const { difficulty, owner, location, influence, villain, damage, defeated, event,
        eventDiscard, market, log, result } = b
      return {
        viewerId, turn: s.turn, outcome: s.outcome, zones: {}, history: [], decision: null,
        difficulty, active: owner, owner, location, influence, villain, damage, defeated, event,
        eventDiscard, market, log, result, phase: phase(b), prompt: prompt(b),
        eventsLeft: b.events.length, marketLeft: b.stock.length, villainsLeft: b.villains.length,
        players: b.players.map((p, i) => ({ ...p, id: s.order[i]!, name: heroes[p.hero].name, deck: p.deck.length })),
        moves: viewerId === s.order[owner] ? choices(b) : [],
      }
    },
  })
}

export function startGame(ids: readonly HeroId[], difficulty: number, seed: number) {
  if (![0, 1, 2, 3].includes(difficulty)) throw new GameError('invalidOptions', ['difficulty'])
  return game(difficulty).createMatch({ seed, players: ids.map(hero => ({ name: heroes[hero]?.name ?? '', hero })) })
}
export function restoreGame(raw: unknown) {
  return game().restoreMatch(raw)
}
export type GameMatch = ReturnType<typeof startGame>
export type View = ReturnType<GameMatch['getView']>
