import { playerIdForSeat } from '@deckforge/engine'
import { HostedRoom, type Frame } from '@deckforge/multiplayer'
import { chooseBotMove } from './bot.js'
import { feedback } from './feedback.js'
import { startGame, type BoardMatch, type View } from './game.js'
import { record, text } from './model.js'
import { loadParty, saveParty } from './participants.js'
import { flights, spectatorFlights, type Flight } from './transitions.js'

export type Settings = { advanced: boolean }
type Animation = { notice: ReturnType<typeof feedback>; flights: Flight[] }
export type RoomFrame = Frame<View, Settings, Animation>
export type RoomStatus = RoomFrame['status']

export class Room extends HostedRoom<View, Settings, Animation> {
  private readonly match: BoardMatch
  private last?: { actor: number; notice: ReturnType<typeof feedback>; plan: Flight[] }

  constructor(team: string[], bots: ReadonlySet<string>, advanced: boolean, host: string, seed: number,
    saved?: { match: BoardMatch; started: boolean; revision: number }) {
    super({ team, host, bots, settings: { advanced }, started: saved?.started ?? false, revision: saved?.revision ?? 0 })
    this.match = saved?.match ?? startGame(team, advanced, seed)
  }

  protected botMove() {
    if (this.match.outcome) return
    const view = this.match.getView(this.match.actorId)
    if (this.bots.has(view.players[view.active]!.hero)) return { seat: view.active, id: chooseBotMove(view).id }
  }

  protected apply(seat: number, id: string) {
    if (this.match.outcome || playerIdForSeat(seat) !== this.match.actorId) return false
    const before = this.match.getView(this.match.actorId)
    const move = before.moves.find(m => m.id === id)
    if (!move || !this.match.submit(before.viewerId, move.action).ok) return false
    const after = this.match.getView(before.viewerId)
    this.last = { actor: before.active, notice: feedback(before, move, after), plan: flights(before, move, after) }
    return true
  }

  protected project(seat: number, animate: boolean) {
    const view = { ...this.match.getView(playerIdForSeat(seat)), history: [] }
    if (!animate || !this.last) return { view }
    const { actor, notice, plan } = this.last
    // Only the responder sees the reaction before it has been resolved.
    const visible = actor === seat ? plan : spectatorFlights(plan, actor).filter(f => f.sprite !== 'reaction')
    return { view, notice, flights: visible }
  }

  protected snapshot() { return saveParty(this.match, this.bots) }

  static restore(raw: unknown) {
    if (!record(raw) || !text(raw.host) || typeof raw.started !== 'boolean') throw Error('Нет данных комнаты')
    const { match, bots } = loadParty(raw.party)
    const { advanced, initialSeed, commands } = match.save()
    const team = match.getView(match.actorId).players.map(p => p.hero)
    return new Room(team, bots, advanced, raw.host, initialSeed, { match, started: raw.started, revision: commands.length })
  }
}
