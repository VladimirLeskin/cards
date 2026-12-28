import { playerIdForSeat } from '@deckforge/engine'
import { isRoomFrame, multiplayer } from '@deckforge/multiplayer'
import { cards, darkArts, heroes, locations, villains } from './catalog.js'
import { difficultyLevel, hero, market, natural, record, text } from './model.js'
import { Room, type RoomFrame, type Settings } from './room.js'
import { playerCount } from './rules.js'

const card = (id: unknown) => text(id) && Object.hasOwn(cards, id)
const villain = (id: unknown) => text(id) && Object.hasOwn(villains, id)
const event = (id: unknown) => text(id) && Object.hasOwn(darkArts, id)
const pile = (v: unknown) => Array.isArray(v) && v.every(card)

function move(m: unknown) {
  if (!record(m) || !text(m.id) || !text(m.label) || !record(m.action)) return false
  const a = m.action
  switch (m.kind) {
    case 'dark': return a.kind === 'revealDarkArts' && natural(a.revision)
    case 'villain': return a.kind === 'resolveVillain' && natural(a.revision)
    case 'end': return a.kind === 'endTurn' && natural(a.revision)
    case 'attack': return a.kind === 'attack' && natural(a.revision) && text(a.cardId)
    case 'play': case 'buy':
      return a.kind === (m.kind === 'play' ? 'playCard' : 'buyCard') && natural(a.revision) &&
        text(a.cardId) && natural(m.index) && card(m.card)
    case 'discard': case 'choice':
      return a.kind === 'choose' && text(a.decisionId) && text(a.optionId) && natural(m.index) &&
        (m.kind === 'choice' || card(m.card))
    default: return false
  }
}

function decision(d: unknown, active: string, viewer: string) {
  if (d === null) return true
  if (!record(d)) return false
  if (active !== viewer) return d.status === 'waiting' && d.playerId === active && !('options' in d)
  return d.status === 'choose' && text(d.decisionId) && text(d.prompt) && Array.isArray(d.options) &&
    d.options.every(o => record(o) && text(o.id) && text(o.label))
}

// The guest renders catalog entries by ID. The host resolves every command
// again from its own match, independently of these display checks.
export function isFrame(value: unknown): value is RoomFrame {
  if (!isRoomFrame(value, playerCount, hero)) return false
  const { team, me, bots, started, difficulty } = value.status
  if (!difficultyLevel(difficulty) || bots.length) return false
  if (!started) return value.move === undefined
  const v = value.view
  if (!record(v) || !natural(v.active) || v.active >= team.length || v.active !== v.owner) return false
  const active = playerIdForSeat(v.active)
  return v.difficulty === difficulty && v.viewerId === playerIdForSeat(team.indexOf(me)) &&
    decision(v.decision, active, v.viewerId) &&
    record(v.zones) && Object.entries(v.zones).every(([id, ids]) => !id.endsWith(':deck') &&
      !['stock', 'events', 'villains', 'locations'].includes(id) && Array.isArray(ids) && ids.every(text)) &&
    record(v.turn) && natural(v.turn.number) && Array.isArray(v.turn.playerIds) && v.turn.playerIds[0] === active &&
    text(v.phase) && ['dark', 'villain', 'action', 'discard', 'choice', 'finished'].includes(v.phase) && text(v.prompt) &&
    Array.isArray(v.players) && v.players.length === team.length && v.players.every((p, i) =>
      record(p) && p.hero === team[i] && p.id === playerIdForSeat(i) && text(p.name) &&
      natural(p.health) && natural(p.attack) && natural(p.seals) && natural(p.deck) &&
      pile(p.hand) && pile(p.played) && pile(p.discard)) &&
    natural(v.location) && v.location < locations.length && natural(v.influence) && natural(v.damage) &&
    Array.isArray(v.defeated) && v.defeated.every(villain) && (v.villain === null ? v.defeated.length > 0 : villain(v.villain)) &&
    Array.isArray(v.eventDiscard) && v.eventDiscard.every(event) && (v.event === null || event(v.event)) &&
    Array.isArray(v.market) && v.market.length === market.length && v.market.every(id => id === null || card(id)) &&
    natural(v.marketLeft) && natural(v.eventsLeft) && natural(v.villainsLeft) &&
    (v.result === null || v.result === 'victory' || v.result === 'defeat') &&
    Array.isArray(v.moves) && v.moves.every(move) && (!v.moves.length || (!v.result && v.viewerId === active)) &&
    (value.move === undefined || move(value.move)) &&
    Array.isArray(v.history) && v.history.every(e => record(e) && text(e.kind) &&
      (e.kind !== 'resourceChanged' || text(e.resourceId) && ['health', 'seals', 'attack'].includes(e.resourceId)))
}

export function roomNetwork(formatInvite: (token: string) => string) {
  return multiplayer<RoomFrame, Settings>({
    namespace: 'deckforge.hogwarts', formatInvite, restore: Room.restore, isFrame,
    heroes: Object.keys(heroes), limits: playerCount,
    isSettings: (value: unknown): value is Settings => record(value) && difficultyLevel(value.difficulty),
    createRoom(team, host, bots, settings, seed) {
      if (!hero(host) || !team.every(hero) || bots.size) throw Error('Неверный состав команды')
      return new Room(team, settings.difficulty, host, seed)
    },
  })
}
