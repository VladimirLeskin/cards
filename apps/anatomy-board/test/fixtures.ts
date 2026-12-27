import assert from 'node:assert/strict'
import type { Match } from '@deckforge/engine'
import { heroes, reactions, tiles } from '../src/catalog.js'
import { game } from '../src/engine.js'
import type { Board } from '../src/geometry.js'
import { actor, contents, type ParkState } from '../src/model.js'
import { screen } from '../src/view.js'

type Party = Match<ParkState>
type Move = ReturnType<typeof screen>['moves'][number]
export const view = (m: Party) => screen(m, actor(m.save()))
export const zone = (m: Party, id: string) => contents(m.save(), id)

export function start(ids: string[], advanced = false, seed = 1) {
  return game(advanced).createMatch({ seed, players: ids.map(hero => ({ name: heroes[hero]?.name ?? '', hero })) })
}

export function resume(m: Party) {
  const snapshot = JSON.parse(JSON.stringify(m.save()))
  return game(snapshot.advanced).restoreMatch(snapshot)
}

type Layout = {
  hero?: string; hand?: string[]; otherHands?: string[][]
  board?: Board; positions?: string[]; diseases?: Record<string, string>
  deck?: string[]; discard?: string[]; recycled?: boolean; events?: string[]; rng?: number
}

// Arrange a legal set of physical components before the first move. All subsequent
// choices, reactions and automatic steps run through the production Game.
export function table(layout: Layout = {}) {
  const { hero = 'rick', hand = ['pulse'], otherHands = [['oxygen', 'soda', 'bobsled']],
    board = {}, diseases = {}, discard = [] } = layout
  const rest = Object.keys(heroes).filter(id => id !== hero).slice(0, otherHands.length)
  const s = start([hero, ...rest]).save() as ParkState
  s.turn = { number: 1, playerIds: ['p1'], phaseId: 'move' }
  if (layout.rng !== undefined) s.rng = layout.rng
  if (layout.positions) s.positions = layout.positions
  if (layout.recycled) s.counters!.recycled = 1
  const instances = new Map(Object.values(s.cards).map(c => [c.definitionId, c]))
  function fill(zone: string, ids: string[]) {
    const target = s.zones[zone]!
    target.cardIds = ids.map(id => {
      const c = instances.get(id)!
      if (target.ownerId) c.ownerId = target.ownerId
      else delete c.ownerId
      return c.id
    })
  }
  const hands = [hand, ...otherHands]
  hands.forEach((ids, i) => fill(s.order[i] + ':hand', ids))
  const placed = ['entrance', ...Object.values(board).map(p => p.tile)]
  fill('board', placed)
  for (const [cell, { tile, ...options }] of Object.entries(board)) {
    s.placements[cell] = { cardId: instances.get(tile)!.id, ...options }
  }
  const used = new Set([...placed, ...hands.flat(), ...discard])
  const deck = layout.deck ?? Object.keys(tiles).filter(id => !used.has(id))
  fill('deck', deck)
  fill('discard', discard)
  fill('washed', Object.keys(tiles).filter(id => !used.has(id) && !deck.includes(id)))
  const events = layout.events ?? Object.keys(reactions).filter(id => !(id in diseases))
  fill('reactions', events)
  fill('diseases', Object.keys(diseases))
  fill('spent', Object.keys(reactions).filter(id => !(id in diseases) && !events.includes(id)))
  for (const [id, cell] of Object.entries(diseases)) s.infections[instances.get(id)!.id] = cell
  return game(false).restoreMatch(s)
}

export function choice(m: Party, kind: string, match: Partial<Move> = {}) {
  const v = view(m)
  const move = v.moves.find(a => a.kind === kind && Object.entries(match).every(([k, value]) => Reflect.get(a, k) === value))
  assert.ok(move, [kind, JSON.stringify(match), v.prompt].join(' · '))
  return move
}
export function act(m: Party, kind: string, match?: Partial<Move>) {
  const { action } = choice(m, kind, match)
  const id = actor(m.save())
  assert.deepEqual(m.submit(id, action), { ok: true }, kind)
  return view(m)
}

export function nextDraw(m: Party) {
  act(m, 'stay')
  let v = act(m, 'draw')
  while (v.phase === 'discard') v = act(m, 'discard')
  return v
}

export function openReaction(id: string, layout: Layout = {}) {
  const m = table({ ...layout, board: { ...layout.board, '1,0': { tile: 'breeze' } },
    events: [...(layout.events ?? []), id] })
  const opened = act(m, 'shift', { from: '1,0', cell: '1,1' })
  assert.equal(opened.reaction, id)
  assert.ok(opened.prompt.includes(reactions[id]!.name))
  assert.equal(m.save().pending?.kind, 'single')
  return m
}
