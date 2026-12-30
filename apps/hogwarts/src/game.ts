import { GameError, type Action, type Match } from '@deckforge/engine'
import { heroes, type HeroId } from './catalog.js'
import { legacySnapshot } from './legacy.js'
import { difficultyLevel, hero, heroOf, natural, record, text, type State } from './model.js'
import { game } from './rules.js'
import { screen } from './table.js'

export type { HeroId } from './catalog.js'
export type { Move } from './model.js'
type Entry = { playerId: string; action: Action<State> }

// Record only accepted inputs. The engine's history is a stream of facts, not a replay script.
function session(match: Match<State>, seed: number, commands: Entry[] = []) {
  return {
    get outcome() { return match.outcome },
    getAvailableActions: (p: string) => match.getAvailableActions(p),
    getView: (p: string) => screen(match, p),
    submit(playerId: string, action: Action<State>) {
      const result = match.submit(playerId, action)
      if (result.ok) commands.push({ playerId, action: structuredClone(action) })
      return result
    },
    save: () => ({ ...match.save(), initialSeed: seed, commands: structuredClone(commands) }),
  }
}
export type GameMatch = ReturnType<typeof session>
export type View = ReturnType<GameMatch['getView']>

function create(ids: readonly HeroId[], difficulty: number, seed: number) {
  return game(difficulty).createMatch({ seed, players: ids.map(hero => ({ name: heroes[hero]?.name ?? '', hero })) })
}

export function startGame(ids: readonly HeroId[], difficulty: number, seed: number) {
  return session(create(ids, difficulty, seed), seed)
}

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false
  return Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k =>
    Object.hasOwn(b, k) && same(Reflect.get(a, k), Reflect.get(b, k)))
}

function invalid(): never { throw new GameError('invalidSnapshot') }

function replay(team: HeroId[], difficulty: number, seed: number, commands: unknown[]) {
  const match = startGame(team, difficulty, seed)
  for (const entry of commands) {
    if (!record(entry) || Object.keys(entry).length !== 2 || !text(entry.playerId) ||
        !match.submit(entry.playerId, entry.action as Action<State>).ok) return invalid()
  }
  return match
}

// Personal saves omit the state derived from the deal and accepted inputs.
// Change the format when a rules update changes the outcome of replaying them.
export function saveProgress(snapshot: ReturnType<GameMatch['save']>) {
  const { difficulty, initialSeed, commands } = snapshot
  const team = snapshot.order.map(p => heroOf(snapshot, p))
  return { format: 1 as const, team, difficulty, initialSeed, commands }
}

export function restoreProgress(raw: unknown): GameMatch {
  if (!record(raw) || !('format' in raw)) return restoreGame(raw)
  const { format, team, difficulty, initialSeed, commands } = raw
  if (format !== 1 || Object.keys(raw).length !== 5 || !Array.isArray(team) || !team.every(hero) ||
      !difficultyLevel(difficulty) || !natural(initialSeed) || !Array.isArray(commands)) return invalid()
  try {
    return replay(team, difficulty, initialSeed, commands)
  } catch (cause) {
    throw new GameError('invalidSnapshot', [], { cause })
  }
}

function migrate(raw: Record<string, unknown>) {
  const { battle, rng, history } = raw
  if (!record(battle) || !natural(rng) || !difficultyLevel(battle.difficulty) ||
      !Array.isArray(battle.players) || !Array.isArray(history)) return invalid()
  const team = battle.players.map(p => record(p) && hero(p.hero) ? p.hero : invalid())
  const match = create(team, battle.difficulty, rng), commands: Entry[] = [], ids: string[] = []
  for (const fact of history) {
    if (!record(fact) || !text(fact.id)) return invalid()
    const index = Number(fact.id.split('-')[1])
    if (!natural(index) || fact.id !== 'm' + ids.length + '-' + index) return invalid()
    const playerId = match.save().turn.playerIds[0]!
    const action = match.getAvailableActions(playerId)[index]
    if (!action || !match.submit(playerId, action).ok) return invalid()
    commands.push({ playerId, action })
    ids.push(fact.id)
  }
  if (!same(raw, legacySnapshot(match, rng, ids))) return invalid()
  return session(match, rng, commands)
}

export function restoreGame(raw: unknown) {
  try {
    if (!record(raw)) return invalid()
    if ('battle' in raw) return migrate(raw)
    const { initialSeed, commands, ...snapshot } = raw
    if (!natural(initialSeed) || !Array.isArray(commands) || !difficultyLevel(snapshot.difficulty)) return invalid()
    const restored = game(snapshot.difficulty).restoreMatch(snapshot)
    const s = restored.save()
    const verified = replay(s.order.map(p => heroOf(s, p)), s.difficulty, initialSeed, commands).save()
    if (!same(raw, verified)) return invalid()
    return session(restored, initialSeed, verified.commands)
  } catch (cause) {
    throw new GameError('invalidSnapshot', [], { cause })
  }
}
