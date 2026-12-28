import { routeBetween } from './geometry.js'
import { reactions } from './catalog.js'
import { affectedSeats, visibleChanges } from './feedback.js'
import type { View } from './game.js'

type Move = Omit<View['moves'][number], 'action'>
export type Anchor = 'deck' | 'discard' | 'reactions' | 'reaction' | 'map' | 'cards' | 'warning'
  | `back:${number}`
  | `${'cell' | 'bug' | 'marker' | 'tile' | 'piece'}:${string}` | `${'seat' | 'score'}:${number}`
type Sprite = 'square' | 'back' | 'station' | 'shift' | 'wash' | 'hero' | 'bug' | 'hit' | 'marker'
  | 'reaction' | 'effect' | 'points' | 'shot' | 'reveal'
export type Flight = {
  from: Anchor; to: Anchor; sprite: Sprite; id: string; at: number; duration: number
  via?: Anchor[]; reveal?: boolean
}

const cell = (pos: string): Anchor => `cell:${pos}`
const square = (id: string): Anchor => `tile:${id}`
const seat = (i: number): Anchor => `seat:${i}`

// Use the same hand-to-table animation before and after the host's decision.
export function placeTile(id: string, pos: string, focus?: string): Flight[] {
  const plan: Flight[] = [{ sprite: 'square', id, from: square(id), to: cell(pos), at: 0, duration: 480, reveal: true }]
  if (focus) plan.push({ sprite: 'square', id: focus, from: square(focus), to: 'discard', at: 170, duration: 470 })
  return plan
}

export function putAway(id: string, to: 'deck' | 'discard'): Flight {
  return { sprite: 'square', id, from: square(id), to, at: 0, duration: 510 }
}

// Computer hands have no clickable card anchors. Only building or explicitly
// revealing a square makes its face public.
export function spectatorFlights(plan: Flight[], actor: number): Flight[] {
  const publicAnchor = (key: Anchor) => key.startsWith('tile:') ? seat(actor) : key
  return plan.map(f => {
    const from = publicAnchor(f.from), to = publicAnchor(f.to)
    if (f.sprite === 'square' && !to.startsWith('cell:'))
      return { ...f, from, to, sprite: 'back', id: '', reveal: false }
    return { ...f, from, to }
  })
}

// The two views belong to the same person even if this command ends their turn.
// Never inspect the snapshot to learn the identity of a face-down card.
export function flights(a: View, m: Move, b: View): Flight[] {
  const out: Flight[] = []
  const changes = visibleChanges(a, b)
  const actor = a.active, player = a.players[actor]!, hero = player.hero
  const here: Anchor = player.pos ? cell(player.pos) : seat(actor)
  let origin = m.cell ? cell(m.cell) : here
  let impact = 0
  function fly(sprite: Sprite, id: string, from: Anchor, to: Anchor, at: number, duration: number,
    reveal = false, via: Anchor[] = []) {
    out.push({ sprite, id, from, to, at, duration, reveal, via })
  }
  function path(from: string, to: string, transport = false, exact?: number) {
    return routeBetween(a.board, from, to, transport, exact).slice(1, -1).map(cell)
  }
  if (changes.built) {
    origin = cell(changes.built.cell)
    out.push(...placeTile(changes.built.tile, changes.built.cell, changes.destination === 'discard' ? m.focus : undefined))
    impact = 410
  } else if (m.kind === 'discard' || m.kind === 'return') {
    const to = changes.destination
    if (to) out.push(putAway(m.tile!, to))
  } else if (m.kind === 'passTile' && a.transferTo !== undefined) {
    fly('back', '', square(m.tile!), seat(a.transferTo), 0, 520)
  } else if (m.kind === 'reveal') {
    origin = square(m.tile!)
    fly('reveal', m.tile!, origin, origin, 0, 500, true)
    impact = 240
  } else if (m.kind === 'shift' || m.kind === 'slide') {
    fly('shift', '', cell(m.from!), origin, 0, 450, true)
    impact = 370
  } else if (m.kind === 'wash') {
    fly('wash', '', origin, origin, 0, 400)
    impact = 240
  } else if (m.kind === 'shoot') {
    const via = path(player.pos!, m.cell!)
    fly('shot', '', `piece:${hero}`, `bug:${m.disease!}`, 80, 320, false, via)
    impact = 400
  } else if (m.kind === 'power') origin = seat(actor)

  if (a.reaction && !b.reaction) {
    origin = 'reaction'
    const card = reactions[a.reaction]!
    if (card.kind !== 'disease') {
      const targets: Anchor[] = card.kind === 'heart' ? ['warning'] :
        card.effect === 'flee' ? a.diseases.map(d => `bug:${d.id}` as const) :
        ['diarrhea', 'loose'].includes(card.effect) ? ['map'] :
        affectedSeats(a, card.id).map(seat)
      for (const to of targets) fly('effect', a.reaction, 'reaction', to, 0, 400)
      impact = 320
    }
  }
  for (const [i, p] of b.players.entries()) {
    const old = a.players[i]!
    if (p.pos !== old.pos && old.pos !== null) {
      const carried = m.from === old.pos && (m.kind === 'shift' || m.kind === 'slide')
      if (!carried || p.pos !== m.cell) {
        const via = p.pos && (m.kind === 'walk' || m.kind === 'step') ?
          path(old.pos, p.pos, m.kind === 'walk', a.exactSteps) : []
        const target: Anchor = p.pos ? `piece:${p.hero}` : seat(i)
        fly('hero', p.hero, carried ? origin : `piece:${p.hero}`, target, carried ? impact : 0,
          Math.min(800, 370 + via.length * 100), !!p.pos, via)
      }
    }
    const change = changes.points.get(p.id) ?? 0
    if (change) fly('points', (change > 0 ? '+' : '') + change, origin, `score:${i}`, impact, 520)
  }
  for (const d of b.diseases) {
    const old = a.diseases.find(prev => prev.id === d.id)
    if (!old) fly('bug', d.id, 'reaction', `bug:${d.id}`, 0, 460, true)
    else if (old.pos !== d.pos && old.pos !== m.from) {
      fly('bug', d.id, `bug:${d.id}`, `bug:${d.id}`, 0, 420, true, path(old.pos, d.pos))
    }
  }
  if (m.kind !== 'wash') for (const d of a.diseases) {
    if (!b.diseases.some(next => d.id === next.id))
      fly('hit', d.id, `bug:${d.id}`, cell(d.pos), impact, 310)
  }
  for (const [key, placed] of Object.entries(b.board)) {
    if (placed.owner === undefined || a.board[key]?.owner === placed.owner ||
      (m.from && key === m.cell)) continue
    const source: Anchor = m.kind === 'marker' ? `marker:${m.cell!}` : seat(placed.owner)
    fly('marker', b.players[placed.owner]!.hero, source, `marker:${key}`, impact, 430, true)
  }

  // Draws and face-down track segments share one stack. If it runs out,
  // finish drawing its last tile before moving the discard pile across.
  let at = impact
  for (const step of changes.stack) {
    if (step.kind === 'recycle') {
      at = Math.max(at + 340, m.focus ? 640 : 0)
      fly('back', '', 'discard', 'deck', at, 320)
      at += 320
      continue
    }
    if (step.kind === 'track') fly('station', '', 'deck', cell(step.cell), at, 400, true)
    else fly('square', step.tile, 'deck', square(step.tile), at, 440, true)
    at += 100
  }
  if (changes.reaction && b.reaction)
    fly('reaction', b.reaction, 'reactions', 'reaction', at, 460, true)
  return out
}
