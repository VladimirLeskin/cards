import { generateSecretKey, getPublicKey } from 'nostr-tools/pure'
import { bytesToHex, hexToBytes } from 'nostr-tools/utils'
import { heroes, plans, reactions, tiles } from './catalog.js'
import { cell, natural, record, text } from './model.js'
import type { RoomFrame } from './room.js'
import { validPlayerCount } from './rules.js'

// Each room creates fresh, unrelated identities, never a user's account.
// The static site and the relays never receive the guest's secret.
export const newKey = () => bytesToHex(generateSecretKey())
export const guestAddress = (token: string) => getPublicKey(hexToBytes(token.slice(65)))
export function newInvite(hostKey: string) {
  return getPublicKey(hexToBytes(hostKey)) + '.' + newKey()
}
export function readInvite(hash: string) {
  return /^#join=([a-f0-9]{64}\.[a-f0-9]{64})$/.exec(hash)?.[1]
}

export function inviteUrl(base: string, token: string) {
  const url = new URL(base)
  url.hash = 'join=' + token
  return url.href
}

// The table renders strings in text and quoted attributes. Accept only the
// game's plain text protocol, including for keys such as board coordinates.
function plain(value: unknown, depth = 0): boolean {
  if (depth > 16) return false
  if (typeof value === 'string') return !/[<>"'&]/.test(value)
  if (Array.isArray(value)) return value.every(v => plain(v, depth + 1))
  if (record(value)) return Object.entries(value).every(([k, v]) =>
    k !== '__proto__' && k !== 'constructor' && k !== 'prototype' && plain(k) && plain(v, depth + 1))
  return value == null || typeof value === 'boolean' || Number.isFinite(value)
}

export function isFrame(value: unknown): value is RoomFrame {
  if (!record(value) || !record(value.status) || !natural(value.revision) || !plain(value)) return false
  const { team, me, bots, host, present, started, advanced } = value.status
  if (!Array.isArray(team) || !validPlayerCount(team.length) || new Set(team).size !== team.length ||
    !team.every(h => typeof h === 'string' && Object.hasOwn(heroes, h)) ||
    !team.includes(me) || !team.includes(host) || me === host || typeof advanced !== 'boolean' ||
    !Array.isArray(bots) || !Array.isArray(present) || !present.includes(host) || !present.includes(me) ||
    new Set(present).size !== present.length || new Set(bots).size !== bots.length ||
    !bots.every(h => team.includes(h) && !present.includes(h)) || !present.every(h => team.includes(h))) return false
  const v = value.view
  if (!started) return started === false && v === undefined
  const seat = (i: unknown) => natural(i) && i < team.length
  const tile = (id: unknown) => text(id) && Object.hasOwn(tiles, id)
  const effect = (id: unknown) => text(id) && Object.hasOwn(reactions, id)
  const n = value.notice
  return started === true && record(v) && record(v.stats) && record(v.turn) && seat(v.active) &&
    record(v.board) && Object.entries(v.board).every(([pos, p]) => cell(pos) && record(p) &&
      (p.hidden || tile(p.tile)) && (p.owner === undefined || seat(p.owner))) &&
    Array.isArray(v.moves) && v.moves.every(m => record(m) && text(m.id) && text(m.kind) && text(m.label)) &&
    Array.isArray(v.players) && v.players.length === team.length && text(v.viewerId) &&
    v.players.every((p, i) => record(p) && p.hero === team[i] && Array.isArray(p.hand) && p.hand.every(tile) &&
      (p.plan === undefined || text(p.plan) && Object.hasOwn(plans, p.plan)) &&
      (p.hero === me ? p.id === v.viewerId : !p.hand.length && (v.result || !p.plan))) &&
    Array.isArray(v.log) && v.log.every(text) && Array.isArray(v.roll) && (v.reaction === null || effect(v.reaction)) &&
    Array.isArray(v.effects) && v.effects.every(e => record(e) && effect(e.id) && seat(e.seat)) &&
    Array.isArray(v.diseases) && v.diseases.every(d => record(d) && effect(d.id) && cell(d.pos)) &&
    (v.result === null || record(v.result) && Array.isArray(v.result.winners) && v.result.winners.every(seat) &&
      Array.isArray(v.result.scores) && v.result.scores.every(s => record(s) && seat(s.seat))) &&
    (n === undefined || record(n) && Array.isArray(n.seats) && n.seats.every(seat) && Array.isArray(n.cells) && n.cells.every(cell)) &&
    (value.flights === undefined || Array.isArray(value.flights) && value.flights.every(f => record(f) &&
      text(f.from) && text(f.to) && text(f.sprite) && natural(f.duration) && natural(f.at)))
}
