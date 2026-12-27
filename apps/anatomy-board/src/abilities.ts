import type { Ability, CardDefinition } from '@deckforge/engine'
import { heroes, plans, reactions, tiles, type Reaction, type Tile } from './catalog.js'
import { ask, change, contents, def, draw, hand, owner, points, react, read, type ParkState, type S, type Step } from './model.js'
import { clockwise } from './rules.js'

type Power = Ability<ParkState>
export const pushes = (s: S) => contents(s, 'diseases').map(disease =>
  ask({ kind: 'push', disease, distance: 1, optional: false }))

function construction(tile: Tile): Power {
  return {
    id: 'build', kind: 'triggered', on: 'tileBuilt', scope: 'eventCard',
    effects({ state: s, event }) {
      const steps: Step[] = [], cell = event.cell
      if (tile.control) steps.push(ask({ kind: 'marker', cell }))
      if (tile.transport) steps.push(ask({ kind: 'line', cell, length: tile.transport }))
      if (tile.id === 'dam') steps.push(ask({ kind: 'wash', cell }))
      if (tile.id === 'snacks') {
        const remaining = contents(s, hand(s)).filter(id => ['cafe', 'focus'].includes(tiles[id]!.kind))
        if (remaining.length) steps.push(ask({ kind: 'snacks', remaining }))
      }
      if (tile.draw) steps.push(...draw(tile.draw))
      const reward = event.focusId && tiles[def(s, event.focusId)]!.reward
      if (reward === 'draw') steps.push(...draw(2))
      if (reward === 'marker') steps.push(ask({ kind: 'focus' }))
      if (tile.reaction) steps.push(react())
      return steps
    },
  }
}

const bloom: Power = {
  id: 'bloom', kind: 'triggered', on: 'tileBuilt', scope: { zoneKinds: ['hero'] },
  condition: ({ source, state }) => source.ownerId === owner(state),
  effects: [ask({ kind: 'bloom' })],
}

const shot: Power = {
  id: 'shot', kind: 'triggered', on: 'shot', scope: 'eventCard',
  effects({ event: { cardId, roll }, source }) {
    if (roll.includes(6)) return [{ kind: 'kill', cardId }]
    const distance = roll.filter(n => n >= 3 && n <= 5).length
    return distance ? [ask({ kind: 'push', disease: source.definitionId, distance, optional: true }), react()] : [react()]
  },
}

function resolved(s: S, card: Reaction): Step[] {
  switch (card.effect) {
    case 'hepatitis': return [ask({ kind: 'hepatitis' })]
    case 'fever': case 'lose': return [points(s, -1)]
    case 'gonorrhea': return [{ kind: 'exchange' }]
    case 'draw': return draw(1)
    case 'migraine': return [change('extra', 1)]
    case 'flee': return pushes(s)
    case 'loose': case 'diarrhea': return [ask({ kind: 'slide', edge: card.effect === 'diarrhea' })]
    case 'sneeze': case 'gas': {
      const seats = clockwise(read(s)), kind = card.effect
      return seats.map((seat, i) => ask({ kind, seat, target: kind === 'gas' ? seat : seats[(i + seats.length - 1) % seats.length]! }))
    }
    default: return []
  }
}

function reaction(card: Reaction): Power[] {
  const opening: Step[] = []
  if (card.kind === 'heart') opening.push({ kind: 'firstHeart' })
  opening.push(ask({ kind: 'imitate' }))
  const powers: Power[] = [{
    id: 'open', kind: 'triggered', on: 'cardDrawn', scope: 'eventCard',
    condition: ({ event }) => event.toZoneId === 'reaction', effects: opening,
  }, {
    id: 'apply', kind: 'triggered', on: 'resolved', scope: 'eventCard',
    effects: ({ state }) => resolved(state, card),
  }]
  if (card.kind === 'disease') {
    powers.push(shot, { id: 'reward', kind: 'triggered', on: 'defeated', scope: 'eventCard', effects: draw(card.draw) })
  }
  return powers
}

export function definitions() {
  const cards: Record<string, CardDefinition<ParkState>> = {}
  function add(item: { id: string; text: string; name?: string; points?: number }, tag: string, abilities: Power[]) {
    const { id, text } = item
    cards[id] = { id, text, name: item.name ?? text, tags: [tag], abilities,
      data: item.points === undefined ? {} : { points: item.points } }
  }
  for (const t of Object.values(tiles)) add(t, t.kind, [construction(t)])
  for (const h of Object.values(heroes)) add(h, 'hero', h.id === 'bloom' ? [bloom] : [])
  for (const r of Object.values(reactions)) add(r, r.kind, reaction(r))
  for (const p of Object.values(plans)) add(p, 'plan', [])
  return cards
}
