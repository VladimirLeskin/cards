import { natural, record, text } from './input.js'

export type Lobby<S extends object> = {
  settings: S
  host: string
  slots: (string | null)[]
  bots: string[]
  present: string[]
  me: string | null
  ready: boolean
}

export type Setup<S extends object> = {
  team: readonly string[]
  host: string
  bots?: ReadonlySet<string>
  settings: S
  seed: number
}

export type Rules<S extends object> = {
  /** Seat the host first, followed by human guests in order, without a character picker. */
  fixedSeats?: boolean
  heroes: readonly string[]
  limits: { min: number; max: number }
  isSettings: (value: unknown, playerCount: number) => value is S
}

// Only the host knows which authenticated sender owns a seat. Never include
// these bindings or the seed in the projections sent to the lobby.
type Place = { hero: string; peer: string }
export type Seats<S extends object> = {
  settings: S; seed: number; seats: (Place | null)[]
}
const peerId = (id: unknown) => text(id) && /^[a-f0-9]{64}$/.test(id)
const unique = (list: unknown[]) => new Set(list).size === list.length
const fits = (size: number, limits: Rules<object>['limits']) => size >= limits.min && size <= limits.max

export function isLobby<S extends object>(value: unknown, rules: Rules<S>): value is Lobby<S> {
  if (!record(value)) return false
  const { host, bots, slots, present, me, ready } = value
  if (!Array.isArray(slots) || !fits(slots.length, rules.limits) ||
    !rules.isSettings(value.settings, slots.length) || !text(host) ||
    !Array.isArray(bots) || !Array.isArray(present)) return false
  const filled = slots.filter(hero => hero !== null)
  if (rules.fixedSeats && (slots[0] !== host || bots.length ||
    slots.some((id, i) => id !== null && id !== rules.heroes[i]))) return false
  return unique(filled) && filled.every(hero => text(hero) && rules.heroes.includes(hero)) &&
    unique([...bots, ...present]) && [...bots, ...present].every(hero => filled.includes(hero)) &&
    present.includes(host) && slots.length - bots.length >= 2 &&
    (me === null || (me !== host && present.includes(me))) &&
    ready === (present.length + bots.length === slots.length)
}

export function prepare<S extends object>(setup: Setup<S>, rules: Rules<S>): Seats<S> {
  const { team, host, settings, seed, bots = new Set() } = setup
  if (rules.fixedSeats && team.some((id, i) => id !== rules.heroes[i])) throw Error('Неверный порядок мест')
  if (!unique([...team]) || !team.every(hero => rules.heroes.includes(hero)) ||
      [...bots].some(hero => !team.includes(hero)) || !team.includes(host) || bots.has(host))
    throw Error('Некорректный состав комнаты')
  return readSeats({
    settings, seed,
    seats: team.map(hero => hero === host ? { hero, peer: 'host' } : bots.has(hero) ? { hero, peer: 'bot' } : null),
  }, rules)
}

export function readSeats<S extends object>(value: unknown, rules: Rules<S>): Seats<S> {
  if (record(value) && natural(value.seed) && Array.isArray(value.seats)
    && fits(value.seats.length, rules.limits) && rules.isSettings(value.settings, value.seats.length)) {
    const seats = value.seats
    const used = seats.filter(s => s !== null)
    if (used.every(s => record(s) && text(s.hero) && rules.heroes.includes(s.hero) &&
      (s.peer === 'bot' || s.peer === 'host' || peerId(s.peer))) &&
      (!rules.fixedSeats || (seats[0]?.peer === 'host' &&
        seats.every((seat, i) => !seat || (seat.peer !== 'bot' && seat.hero === rules.heroes[i])))) &&
      unique(used.map(s => s.hero)) && unique(used.filter(s => s.peer !== 'bot').map(s => s.peer)) &&
      used.some(s => s.peer === 'host') && seats.length - used.filter(s => s.peer === 'bot').length >= 2)
      return { seats, seed: value.seed, settings: value.settings }
  }
  throw Error('Некорректные места в комнате')
}

export function occupant(data: Seats<object>, peer: string) {
  return data.seats.find(s => s?.peer === peer)?.hero
}

// Resolve competing requests synchronously on the host. A failed change must
// never free the hero the player had already claimed.
export function choose(data: Seats<object>, peer: string, hero: string | null) {
  if (!peerId(peer)) return false
  const current = data.seats.findIndex(s => s?.peer === peer)
  if (hero === null) {
    if (current < 0) return false
    data.seats[current] = null
    return true
  }
  const index = current < 0 ? data.seats.indexOf(null) : current
  if (index < 0 || data.seats.some(s => s?.hero === hero)) return false
  data.seats[index] = { hero, peer }
  return true
}

export function projectLobby<S extends object>(data: Seats<S>, peer: string, connected: (id: string) => boolean): Lobby<S> {
  const slots = data.seats.map(s => s?.hero ?? null)
  const bots = data.seats.flatMap(s => s?.peer === 'bot' ? [s.hero] : [])
  const present = data.seats.flatMap(s => s && (s.peer === 'host' || (s.peer !== 'bot' && connected(s.peer))) ? [s.hero] : [])
  return {
    settings: data.settings, host: occupant(data, 'host')!, me: occupant(data, peer) ?? null, slots,
    bots, present, ready: present.length + bots.length === slots.length,
  }
}
