import { playerIdForSeat } from '@deckforge/engine'
import { HostedRoom, type Frame } from '@deckforge/multiplayer'
import { restoreGame, startGame, type GameMatch, type HeroId, type Move, type View } from './game.js'
import { hero, record } from './model.js'

export type Settings = { difficulty: number }
type Animation = { move: Move }
export type RoomFrame = Frame<View, Settings, Animation>

export class Room extends HostedRoom<View, Settings, Animation> {
  private readonly match: GameMatch
  private lastAction?: { move: Move; offset: number }

  constructor(team: HeroId[], difficulty: number, host: HeroId, seed: number,
    saved?: { match: GameMatch; started: boolean; revision: number }) {
    super({ team, host, settings: { difficulty }, started: saved?.started ?? false, revision: saved?.revision ?? 0 })
    this.match = saved?.match ?? startGame(team, difficulty, seed)
  }

  protected apply(seat: number, id: string) {
    const before = this.match.getView(playerIdForSeat(seat))
    const move = before.moves.find(m => m.id === id)
    if (!move || !this.match.submit(before.viewerId, move.action).ok) return false
    this.lastAction = { move, offset: before.history.length }
    return true
  }

  protected project(seat: number, animate: boolean) {
    const view = this.match.getView(playerIdForSeat(seat))
    // The party shares hands and public events. Only this seat gets its available decisions.
    // Keep the text log for reconnects, and send just the current animation's public events.
    if (!animate || !this.lastAction) return { view: { ...view, history: [] } }
    const { move, offset } = this.lastAction
    return { view: { ...view, history: view.history.slice(offset) }, move }
  }

  protected snapshot() { return this.match.save() }

  static restore(raw: unknown) {
    if (!record(raw) || !hero(raw.host) || typeof raw.started !== 'boolean') throw Error('Нет данных комнаты')
    const match = restoreGame(raw.party)
    const { difficulty, initialSeed, commands } = match.save()
    const team = match.getView(playerIdForSeat(0)).players.map(p => p.hero)
    return new Room(team, difficulty, raw.host, initialSeed, { match, started: raw.started, revision: commands.length })
  }
}
