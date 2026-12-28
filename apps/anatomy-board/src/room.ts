import { playerIdForSeat } from '@deckforge/engine'
import { chooseBotMove } from './bot.js'
import { feedback } from './feedback.js'
import { startGame, type BoardMatch, type View } from './game.js'
import { record, text } from './model.js'
import { loadParty, saveParty } from './participants.js'
import { flights, spectatorFlights, type Flight } from './transitions.js'

export type RoomStatus = {
  team: string[]; bots: string[]; host: string; me: string; present: string[]
  advanced: boolean; started: boolean
}
export type RoomFrame = {
  status: RoomStatus; revision: number; view?: View
  notice?: ReturnType<typeof feedback>; flights?: Flight[]
}

// Only the host owns a Room. The transport binds each connection to a hero
// before requesting a frame or submitting the ID of an offered move.
export class Room {
  private readonly seats: Map<string, string>
  private readonly bots: Set<string>
  private readonly present: Set<string>
  private match: BoardMatch
  private running = false
  private revision = 0
  private last?: { actor: number; notice: ReturnType<typeof feedback>; plan: Flight[] }

  constructor(team: string[], bots: ReadonlySet<string>, private readonly advanced: boolean,
    readonly host: string, seed: number) {
    if (!team.includes(host) || bots.has(host) || team.length - bots.size < 2 ||
      [...bots].some(hero => !team.includes(hero))) throw Error('Нужны ведущий и хотя бы один гость')
    this.match = startGame(team, advanced, seed)
    this.seats = new Map(team.map((hero, seat) => [hero, playerIdForSeat(seat)]))
    this.bots = new Set(bots)
    this.present = new Set([host])
  }

  get guests() { return [...this.seats.keys()].filter(h => h !== this.host && !this.bots.has(h)) }
  get ready() { return this.present.size === this.seats.size - this.bots.size }
  get started() { return this.running }
  get botTurn() {
    return this.started && this.ready && !this.match.outcome &&
      [...this.bots].some(h => this.seats.get(h) === this.match.actorId)
  }

  setPresent(hero: string, online: boolean) {
    if (!this.guests.includes(hero)) return
    if (online) this.present.add(hero)
    else this.present.delete(hero)
  }

  start() {
    if (!this.ready || this.started) return false
    this.running = true
    return true
  }

  play(hero: string, revision: number, id: string) {
    if (!this.started || !this.ready || !this.present.has(hero) || this.match.outcome ||
      revision !== this.revision || this.seats.get(hero) !== this.match.actorId) return false
    const before = this.match.getView(this.match.actorId)
    const move = before.moves.find(m => m.id === id)
    return !!move && this.submit(before, move)
  }

  playBot() {
    if (!this.botTurn) return false
    const before = this.match.getView(this.match.actorId)
    return this.submit(before, chooseBotMove(before))
  }

  private submit(before: View, move: View['moves'][number]) {
    if (!this.match.submit(before.viewerId, move.action).ok) return false
    // Joint answers may not append any events. Count accepted commands instead.
    this.revision++
    const after = this.match.getView(before.viewerId)
    this.last = { actor: before.active, notice: feedback(before, move, after), plan: flights(before, move, after) }
    return true
  }

  frame(hero: string, animate = false): RoomFrame {
    if (!this.present.has(hero)) throw Error('Участник не подключён')
    const status = {
      team: [...this.seats.keys()], bots: [...this.bots], host: this.host, me: hero,
      present: [...this.present], advanced: this.advanced, started: this.started,
    }
    const frame: RoomFrame = { status, revision: this.revision }
    if (!this.started) return frame
    const view = this.match.getView(this.seats.get(hero)!)
    frame.view = { ...view, history: [] }
    if (animate && this.last) {
      const { actor, notice, plan } = this.last
      frame.notice = notice
      // Only the responder sees the reaction before it has been resolved.
      frame.flights = status.team[actor] === hero ? plan :
        spectatorFlights(plan, actor).filter(f => f.sprite !== 'reaction')
    }
    return frame
  }

  // Only for the host's storage. Presence and animations do not survive reload.
  save() {
    return { host: this.host, started: this.started, party: saveParty(this.match, this.bots) }
  }

  static restore(raw: unknown) {
    if (!record(raw) || !text(raw.host) || typeof raw.started !== 'boolean') throw Error('Нет данных комнаты')
    const { match, bots } = loadParty(raw.party)
    const { advanced, initialSeed, commands } = match.save()
    if (!raw.started && commands.length) throw Error('В лобби уже были сделаны ходы')
    const team = match.getView(match.actorId).players.map(p => p.hero)
    const room = new Room(team, bots, advanced, raw.host, initialSeed)
    room.match = match
    room.running = raw.started
    room.revision = commands.length
    return room
  }
}
