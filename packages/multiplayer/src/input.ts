import type { RoomStatus } from './room.js'

export const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
export const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0
export const natural = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0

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

type Envelope = Record<string, unknown> & { status: RoomStatus & Record<string, unknown>; revision: number }

// Only a guest consumes a network frame. The adapter checks the game-specific
// settings, view and optional animation after these common invariants.
export function isRoomFrame(value: unknown, limits: { min: number; max: number },
  knownSeat: (id: string) => boolean, { allowAbsentGuests = false } = {}): value is Envelope {
  if (!record(value) || !record(value.status) || !natural(value.revision) || !plain(value)) return false
  const { team, me, bots, host, present, started, canContinue } = value.status
  if (!Array.isArray(team) || team.length < limits.min || team.length > limits.max ||
    new Set(team).size !== team.length || !team.every(id => text(id) && knownSeat(id)) ||
    !team.includes(me) || !team.includes(host) || me === host ||
    !Array.isArray(bots) || !Array.isArray(present) || !present.includes(host) || !present.includes(me) ||
    new Set(present).size !== present.length || new Set(bots).size !== bots.length ||
    !bots.every(id => team.includes(id) && !present.includes(id)) || !present.every(id => team.includes(id))) return false
  // Adapters opting in must also check which players are out in their own view.
  if (canContinue !== undefined && (!allowAbsentGuests || canContinue !== true ||
    !started || present.length + bots.length === team.length)) return false
  if (!started) return started === false && value.view === undefined && value.revision === 0
  return started === true && record(value.view) && Array.isArray(value.view.log) && value.view.log.every(text)
}
