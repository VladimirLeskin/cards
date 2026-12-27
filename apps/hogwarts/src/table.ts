import type { Action, Match, MatchView } from '@deckforge/engine'
import { cards, locations, villains } from './catalog.js'
import {
  active, contents, counter, definition, heroOf, market, resource, site, top, zone,
  type Move, type Phase, type S, type State, type Table,
} from './model.js'

function decisionFor(s: S, viewerId: string): MatchView['decision'] {
  const d = s.pending
  if (d?.kind !== 'single') return null
  if (d.playerId !== viewerId) return { status: 'waiting', playerId: d.playerId }
  return { status: 'choose', decisionId: d.id, prompt: d.prompt,
    options: d.options.map(({ id, label }) => ({ id, label })) }
}

function phase(s: S): Phase {
  if (s.outcome) return 'finished'
  if (s.pending?.kind === 'single') {
    return s.pending.options[0]!.effects[0]?.kind === 'discard' ? 'discard' : 'choice'
  }
  if (s.turn.phaseId === 'dark' || s.turn.phaseId === 'villain') return s.turn.phaseId
  return 'action'
}

function prompt(s: S) {
  if (s.outcome) return s.outcome.kind === 'victory' ? 'Все злодеи побеждены!' : 'Злодеи захватили обе локации.'
  if (s.pending?.kind === 'single') return s.pending.prompt
  if (s.turn.phaseId === 'dark') return 'Откройте событие тёмных искусств.'
  if (s.turn.phaseId === 'villain') return villains[definition(s, top(s, 'villain')!)]!.text
  return 'Разыгрывайте карты, атакуйте злодея и покупайте карты за печати.'
}

// The team sees all hands. Keep the order of every draw pile private, including
// the intermediate card transfers used to recycle it.
function publicHistory(s: S) {
  const history: Table['history'] = []
  for (const e of s.history) {
    if (e.kind === 'cardMoved' || e.kind === 'cardDrawn') {
      if (e.fromZoneId === 'eventDiscard' || s.zones[e.fromZoneId]!.kind === 'discard') continue
      const { kind, cardId, fromZoneId, toZoneId } = e
      history.push({ kind, cardId, fromZoneId, toZoneId })
    } else history.push(e)
  }
  return history
}

export function table(s: S, viewerId: string): Table {
  const owner = s.order.indexOf(active(s)), villain = top(s, 'villain')
  const eventDiscard = contents(s, 'eventDiscard'), history = publicHistory(s)
  const zones: Table['zones'] = {}
  for (const z of Object.values(s.zones)) {
    if (!['deck', 'stock', 'events', 'villains', 'locations'].includes(z.kind)) zones[z.id] = z.cardIds
  }
  return {
    viewerId, turn: s.turn, outcome: s.outcome, zones, history, decision: decisionFor(s, viewerId),
    difficulty: s.difficulty, active: owner, owner, phase: phase(s), prompt: prompt(s),
    location: locations.indexOf(site(s)), influence: counter(s, top(s, 'location')!, 'influence'),
    villain: villain ? definition(s, villain) : null, damage: villain ? counter(s, villain, 'damage') : 0,
    defeated: contents(s, 'defeated'), eventDiscard, event: s.turn.phaseId === 'dark' ? null : eventDiscard.at(-1) ?? null,
    market: market.map(z => contents(s, z)[0] ?? null), result: s.outcome?.kind === 'draw' ? null : s.outcome?.kind ?? null,
    log: history.flatMap(e => e.kind === 'log' ? [e.text] : []),
    eventsLeft: zone(s, 'events').length, marketLeft: zone(s, 'stock').length, villainsLeft: zone(s, 'villains').length,
    players: s.order.map(id => ({
      id, hero: heroOf(s, id), name: s.players[id]!.name, health: resource(s, id, 'health'),
      attack: resource(s, id, 'attack'), seals: resource(s, id, 'seals'), deck: zone(s, id + ':deck').length,
      hand: contents(s, id + ':hand'), played: contents(s, id + ':played'), discard: contents(s, id + ':discard'),
    })),
  }
}

type Screen = ReturnType<Match<State>['getView']>
function describe(v: Screen, a: Action<State>): Omit<Move, 'action' | 'id'> {
  const p = v.players[v.active]!
  switch (a.kind) {
    case 'revealDarkArts': return { kind: 'dark', label: 'Открыть событие' }
    case 'resolveVillain': return { kind: 'villain',
      label: v.villain === 'quirrell' ? 'Применить способность' : 'К действиям волшебника' }
    case 'attack': return { kind: 'attack', label: 'Атаковать · 1' }
    case 'endTurn': return { kind: 'end', label: 'Завершить ход' }
    case 'playCard': {
      const index = v.zones[p.id + ':hand']!.indexOf(a.cardId), card = p.hand[index]!
      return { kind: 'play', card, index, label: cards[card]!.name }
    }
    case 'buyCard': {
      const index = market.findIndex(slot => v.zones[slot]![0] === a.cardId), card = v.market[index]!
      return { kind: 'buy', index, card, label: 'Купить · ' + cards[card]!.name }
    }
    case 'choose': {
      if (v.decision?.status !== 'choose') throw Error('Нет доступного выбора')
      const index = v.decision.options.findIndex(o => o.id === a.optionId)
      const label = v.decision.options[index]!.label
      return v.phase === 'discard' ? { kind: 'discard', index, card: p.hand[index]!, label }
        : { kind: 'choice', index, label }
    }
  }
}

export function screen(match: Match<State>, viewerId: string) {
  const v = match.getView(viewerId)
  const moves: Move[] = match.getAvailableActions(viewerId).map(action => {
    const id = action.kind === 'choose' ? action.decisionId + '-' + action.optionId :
      action.kind + '-' + action.revision + ('cardId' in action ? '-' + action.cardId : '')
    return { ...describe(v, action), id, action }
  })
  return { ...v, moves }
}
