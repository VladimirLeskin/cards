import { isRoomFrame, multiplayer } from '@deckforge/multiplayer'
import { heroes, plans, reactions, tiles } from './catalog.js'
import { cell, natural, record, text } from './model.js'
import { Room, type RoomFrame, type Settings } from './room.js'
import { playerCount } from './rules.js'

export function isFrame(value: unknown): value is RoomFrame {
  if (!isRoomFrame(value, playerCount, id => Object.hasOwn(heroes, id))) return false
  const { team, me, started, advanced } = value.status
  if (typeof advanced !== 'boolean') return false
  if (!started) return value.notice === undefined && value.flights === undefined
  const v = value.view
  const seat = (i: unknown) => natural(i) && i < team.length
  const tile = (id: unknown) => text(id) && Object.hasOwn(tiles, id)
  const effect = (id: unknown) => text(id) && Object.hasOwn(reactions, id)
  const n = value.notice
  return record(v) && record(v.stats) && record(v.turn) && seat(v.active) &&
    record(v.board) && Object.entries(v.board).every(([pos, p]) => cell(pos) && record(p) &&
      (p.hidden || tile(p.tile)) && (p.owner === undefined || seat(p.owner))) &&
    Array.isArray(v.moves) && v.moves.every(m => record(m) && text(m.id) && text(m.kind) && text(m.label)) &&
    Array.isArray(v.players) && v.players.length === team.length && text(v.viewerId) &&
    v.players.every((p, i) => record(p) && p.hero === team[i] && Array.isArray(p.hand) && p.hand.every(tile) &&
      (p.plan === undefined || text(p.plan) && Object.hasOwn(plans, p.plan)) &&
      (p.hero === me ? p.id === v.viewerId : !p.hand.length && (v.result || !p.plan))) &&
    Array.isArray(v.roll) && (v.reaction === null || effect(v.reaction)) &&
    Array.isArray(v.effects) && v.effects.every(e => record(e) && effect(e.id) && seat(e.seat)) &&
    Array.isArray(v.diseases) && v.diseases.every(d => record(d) && effect(d.id) && cell(d.pos)) &&
    (v.result === null || record(v.result) && Array.isArray(v.result.winners) && v.result.winners.every(seat) &&
      Array.isArray(v.result.scores) && v.result.scores.every(s => record(s) && seat(s.seat))) &&
    (n === undefined || record(n) && Array.isArray(n.seats) && n.seats.every(seat) && Array.isArray(n.cells) && n.cells.every(cell)) &&
    (value.flights === undefined || Array.isArray(value.flights) && value.flights.every(f => record(f) &&
      text(f.from) && text(f.to) && text(f.sprite) && natural(f.duration) && natural(f.at)))
}

export const { Online, createHost, restoreHost } = multiplayer<RoomFrame, Settings>({
  namespace: 'deckforge.park', restore: Room.restore, isFrame,
  heroes: Object.keys(heroes), limits: playerCount,
  isSettings: (value: unknown): value is Settings => record(value) && typeof value.advanced === 'boolean',
  createRoom: (team, host, bots, settings, seed) => new Room(team, bots, settings.advanced, host, seed),
})
export type Online = InstanceType<typeof Online>
