import type { BuiltinEffect } from '@deckforge/engine'
import { heroes, reactions, tiles } from './catalog.js'
import { connected, entrance, neighbors, placementPoints } from './geometry.js'
import { clockwise, here, hero, near } from './rules.js'
import {
  assign, change, def, finalTurns, finish, hand, initiative, log, move, owner, points, read, seat,
  set, top, zone, type Change, type Effect, type Event, type S,
} from './model.js'

export function begin(s: S): Change {
  const b = read(s), at = here(b), events: Event[] = []
  if (s.turn.number === 1) {
    const rolls = initiative(s)
    events.push(log('Бросок за первый ход · ' + b.players.map((p, i) => heroes[p.hero]!.name + ' ' + rolls[i]).join(', ')))
  }
  const support = s.positions.some((pos, i) => i !== b.owner && pos !== null && near(at, pos))
  events.push(log('Ход ' + b.turn + ' · ' + hero(b).name + (s.counters.bonusTurn ? ' · дополнительный' : '')))
  return { changes: [set(s, 'support', Number(support)), set(s, 'usePower', 1)], fields: { shifted: [] }, events }
}

export function close(s: S): Change {
  const b = read(s), linked = new Set(connected(b.board)), events: Event[] = [], changes: BuiltinEffect[] = []
  const positions = s.positions.map((pos, i) => {
    if (pos === null || linked.has(pos)) return pos
    events.push(log(hero(b, i).name + ' возвращается на вход'))
    return entrance(b.board)
  })
  const end = (reason: 'tiles' | 'heart' | 'escaped') =>
    ({ changes, fields: { positions }, events: [...events, finish(reason)] })
  const left = clockwise(b), inside = positions[b.owner] !== null
  if (!left.length) return end('escaped')
  if (s.counters.recycled && left.length === 1 && inside) {
    for (const id of zone(s, 'deck')) changes.push(move(id, 'deck', 'discard'))
    return end('tiles')
  }
  for (const id of zone(s, 'effects')) {
    const card = s.cards[id]!
    if (card.ownerId === owner(s) && (!inside || card.counters.turn !== b.turn))
      changes.push(move(id, 'effects', 'spent'), assign(id, null))
  }
  if (s.counters.heartTurn) {
    const turns = finalTurns(s)
    if (!inside) turns[b.owner] = 0
    else if (s.counters.heartTurn !== b.turn && !s.counters.bonusTurn) turns[b.owner]!--
    changes.push(set(s, 'left:' + owner(s), turns[b.owner]!))
    if (turns.every(n => !n)) return end('heart')
  }
  const bonus = !!s.counters.extra && inside
  changes.push(set(s, 'bonusTurn', Number(bonus)), set(s, 'extra', bonus ? s.counters.extra! - 1 : 0))
  return { changes, events, fields: { positions } }
}

// One transfer per step. The discard is recycled immediately, even in the middle of a railway.
export function take(s: S, cell?: string): Change {
  const cardId = top(s, 'deck')
  if (!cardId) return { changes: [], events: [finish('tiles')] }
  const changes: BuiltinEffect[] = [{ kind: 'draw', fromZoneId: 'deck', toZoneId: cell ? 'board' : hand(s) }]
  const events: Event[] = []
  if (cell) events.push({ kind: 'trackPlaced', cardId, cell })
  else changes.push(assign(cardId, owner(s)))
  if (zone(s, 'deck').length === 1) {
    if (!s.counters.recycled) {
      for (const id of zone(s, 'discard')) changes.push(move(id, 'discard', 'deck'))
      changes.push({ kind: 'shuffle', zoneId: 'deck' }, change('recycled', 1))
      events.push({ kind: 'deckRecycled' }, log('Сброс перемешан · новая стопка'))
    }
    if (s.counters.recycled || !top(s, 'discard')) events.push(finish('tiles'))
  }
  const fields = cell ? { placements: { ...s.placements, [cell]: { cardId, hidden: true } } } : {}
  return { changes, fields, events }
}

export function build(s: S, e: Extract<Effect, { kind: 'build' }>): Change {
  const { cardId, cell, focusId } = e, tile = tiles[def(s, cardId)]!, b = read(s), h = hero(b)
  const changes = [move(cardId, hand(s), 'board'), assign(cardId, null)]
  if (focusId) changes.push(move(focusId, hand(s), 'discard'), assign(focusId, null))
  let gain = placementPoints(b.board, cell, tile.id)
  if (b.usePower && h.id === 'scout' && tile.kind === 'transport') gain++
  if (b.usePower && h.id === 'rick' && neighbors(cell).some(c =>
    s.placements[c] && s.shifted.includes(s.placements[c]!.cardId))) gain++
  if (focusId && tiles[def(s, focusId)]!.reward === 'points') gain += 2
  changes.push(points(s, gain))
  return {
    changes, fields: { placements: { ...s.placements, [cell]: { cardId } } },
    events: [log(h.name + ' строит «' + tile.name + '»' + (focusId ? ' с фокус-группой' : '') + ' · +' + gain + ' ПО'),
      { kind: 'tileBuilt', cardId, cell, ...(focusId ? { focusId } : {}) }],
  }
}

export function shift(s: S, from: string, cell: string, label?: string): Change {
  const square = s.placements[from]!, placements = { ...s.placements, [cell]: square }
  delete placements[from]
  const moveWithTile = (c: string | null) => c === from ? cell : c
  const positions = s.positions.map(moveWithTile)
  const infections = Object.fromEntries(Object.entries(s.infections).map(([id, c]) => [id, moveWithTile(c)!]))
  const events: Event[] = [], changes: BuiltinEffect[] = []
  if (!square.hidden && def(s, square.cardId) === 'pirates' && square.owner !== undefined) {
    const id = s.order[square.owner]!
    changes.push(points(s, -1, id))
    events.push(log(s.players[id]!.name + ' теряет 1 ПО за перемещение горки'))
  }
  if (label) events.push(log(label))
  return { changes, fields: { placements, positions, infections, shifted: [...s.shifted, square.cardId] }, events }
}

export function kill(s: S, cardId: string): Change {
  const card = reactions[def(s, cardId)]!, b = read(s), h = hero(b)
  const gain = card.points + Number(b.usePower && h.id === 'poncho')
  const infections = { ...s.infections }
  delete infections[cardId]
  return {
    changes: [move(cardId, 'diseases', 'spent'), points(s, gain)], fields: { infections },
    events: [log(h.name + ' побеждает болезнь «' + card.name + '» · +' + gain + ' ПО'), { kind: 'defeated', cardId }],
  }
}

export function perform(s: S, success: boolean): Change {
  const cardId = top(s, 'reaction')!, card = reactions[def(s, cardId)]!
  const resolved: Event = { kind: 'resolved', cardId }
  if (card.kind === 'disease') return {
    changes: [move(cardId, 'reaction', 'diseases')],
    fields: { infections: { ...s.infections, [cardId]: s.positions[seat(s)]! } },
    events: [log('Болезнь на поле · ' + card.name), resolved],
  }
  const lasts = ['slow', 'luck', 'blur'].includes(card.effect)
  const changes = [move(cardId, 'reaction', lasts ? 'effects' : 'spent')]
  if (!success) changes.push(points(s, -1))
  if (lasts) changes.push(assign(cardId, owner(s)), { kind: 'changeCounter', cardId, key: 'turn', delta: s.turn.number })
  const events = [log('Реакция · ' + card.name + (success ? '' : ' · −1 ПО'))]
  if (card.kind === 'heart') events.push(log('Первый инфаркт · осталось два полных круга'))
  return { changes, events: [...events, resolved] }
}
