import { GameError, type Action, type Match } from '@deckforge/engine'
import { heroes } from './catalog.js'
import { game } from './engine.js'
import { verifyLegacy } from './legacy.js'
import { actor, contents, natural, record, same, text, type ParkState } from './model.js'
import { screen } from './view.js'

export type { ParkState } from './model.js'
type Entry = { playerId: string; action: Action<ParkState> }

function session(m: Match<ParkState>, initialSeed: number, commands: Entry[] = []) {
  let actorId = actor(m.save())
  return {
    get actorId() { return actorId },
    get outcome() { return m.outcome },
    getView: (p: string) => screen(m, p),
    getAvailableActions: (p: string) => p === actorId ? m.getAvailableActions(p) : [],
    submit(playerId: string, action: Action<ParkState>) {
      if (playerId !== actorId) return { ok: false, code: 'invalidAction' } as const
      const result = m.submit(playerId, action)
      if (result.ok) {
        commands.push({ playerId, action: structuredClone(action) })
        actorId = actor(m.save())
      }
      return result
    },
    save: () => ({ ...m.save(), initialSeed, commands: structuredClone(commands) }),
  }
}
export type BoardMatch = ReturnType<typeof session>
export type View = ReturnType<BoardMatch['getView']>

export function startGame(ids: string[], advanced: boolean, seed: number) {
  const players = ids.map(hero => ({ name: heroes[hero]?.name ?? '', hero }))
  return session(game(advanced).createMatch({ seed, players }), seed)
}

function invalid(): never { throw new GameError('invalidSnapshot') }

function migrate(raw: Record<string, unknown>, advanced: boolean) {
  const { park, rng, history } = raw
  if (!record(park) || park.advanced !== advanced || !Array.isArray(park.players) ||
      !natural(rng) || !Array.isArray(history)) return invalid()
  const names = park.players.map(p => record(p) && text(p.hero) ? p.hero : invalid())
  const match = startGame(names, advanced, rng), ids: string[] = []
  for (const fact of history) {
    if (!record(fact) || !text(fact.id)) return invalid()
    const n = Number(fact.id.split('-')[1])
    if (!natural(n) || fact.id !== 'm' + ids.length + '-' + n) return invalid()
    const action = match.getAvailableActions(match.actorId)[n]
    if (!action || !match.submit(match.actorId, action).ok) return invalid()
    ids.push(fact.id)
  }
  if (!verifyLegacy(raw, match.save(), ids)) return invalid()
  return match
}

export function boardGame(advanced: boolean) {
  const rules = game(advanced)
  return {
    createMatch(options: Parameters<typeof rules.createMatch>[0]) {
      return session(rules.createMatch(options), options.seed)
    },
    restoreMatch(raw: unknown) {
      try {
        if (!record(raw)) return invalid()
        if ('park' in raw) return migrate(raw, advanced)
        const { initialSeed, commands, ...snapshot } = raw
        if (!natural(initialSeed) || !Array.isArray(commands)) return invalid()
        const restored = rules.restoreMatch(snapshot), s = restored.save()
        const match = startGame(s.order.map(p => contents(s, p + ':hero')[0]!), advanced, initialSeed)
        for (const entry of commands) {
          if (!record(entry) || !text(entry.playerId) || !match.submit(entry.playerId, entry.action as Action<ParkState>).ok)
            return invalid()
        }
        const checked = match.save()
        if (!same(checked, raw)) return invalid()
        return session(restored, initialSeed, checked.commands)
      } catch (cause) {
        throw new GameError('invalidSnapshot', [], { cause })
      }
    },
  }
}
