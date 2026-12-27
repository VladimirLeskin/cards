import type { Action, Match, MatchView } from '@deckforge/engine'
import { commands } from './actions.js'
import { actor, def, read, same, zone, type Button, type ParkState, type S, type Table, type Visible } from './model.js'
import { clockwise, finalPrompt, prompt, result, stats, type Choice, type Phase, type Reason, type Task } from './rules.js'

function question(s: S): Task {
  const d = s.pending
  if (d?.kind === 'joint') {
    const seat = s.order.indexOf(actor(s)), seats = clockwise(read(s))
    return { kind: 'pass', seat, to: seats[(seats.indexOf(seat) + 1) % seats.length]! }
  }
  if (d) {
    const first = d.options[0]!.effects[0]!
    if (first.kind === 'answer') return first.task as Task
    throw Error('Нет описания выбора')
  }
  return { kind: s.turn.phaseId === 'move' ? 'move' : 'action' }
}

function decision(s: S, viewerId: string): MatchView['decision'] {
  const d = s.pending
  if (!d) return null
  const p = actor(s)
  if (viewerId !== p) return { status: 'waiting', playerId: p }
  const request = d.kind === 'single' ? d : d.requests.find(r => r.playerId === p)!
  return { status: 'choose', decisionId: d.id, prompt: request.prompt,
    options: request.options.map(({ id, label }) => ({ id, label })) }
}

// Never expose instance IDs, stack indexes, joint answers or the faces laid
// under a railway. Draw animations use only the recipient's own visible tiles.
function history(s: S, viewerId: string) {
  const visible: Visible[] = [], log: string[] = []
  const mine = viewerId + ':hand'
  // Recycling the deck can insert events between the draw and its placement.
  const tracks = new Map(s.history.flatMap(e => e.kind === 'trackPlaced' ? [[e.cardId, e.cell] as const] : []))
  for (const e of s.history) {
    switch (e.kind) {
      case 'cardMoved': case 'cardDrawn': {
        const { kind, fromZoneId, toZoneId } = e
        if (fromZoneId === 'discard' && toZoneId === 'deck') break
        visible.push({ kind, fromZoneId, toZoneId,
          ...(fromZoneId === 'deck' && toZoneId === mine ? { tile: def(s, e.cardId) } : {}),
          ...(fromZoneId === 'deck' && toZoneId === 'board' ? { cell: tracks.get(e.cardId)! } : {}),
        })
        break
      }
      case 'log': log.push(e.text); break
      case 'tileBuilt': visible.push({ kind: 'tileBuilt', tile: def(s, e.cardId), cell: e.cell }); break
      case 'deckRecycled': case 'diceRolled': case 'zoneShuffled': case 'resourceChanged': visible.push(e); break
      case 'finished': log.push(finalPrompt[e.reason]); visible.push(e); break
    }
  }
  return { history: visible, log }
}

export function publicTable(s: S, viewerId: string): Table {
  const b = read(s), active = s.order.indexOf(actor(s)), acting = s.order[active] === viewerId
  const task = question(s), finished = s.outcome ? result(b, s.outcome.reason as Reason) : null
  const phase: Phase = finished ? 'finished' : task.kind === 'discard' ? task.phase :
    task.kind === 'move' || task.kind === 'action' ? task.kind : 'choice'
  return {
    viewerId, turn: s.turn, outcome: s.outcome, decision: decision(s, viewerId), ...history(s, viewerId),
    active, owner: b.owner, phase, advanced: b.advanced,
    prompt: !acting ? '' : finished ? finalPrompt[finished.reason] : prompt(b, task),
    ...(acting && task.kind === 'line' ? { trackFrom: task.cell } : {}),
    ...(acting && task.kind === 'marker' ? { markerTo: task.cell } : {}),
    ...(acting && task.kind === 'wash' ? { washFrom: task.cell } : {}),
    ...(acting && task.kind === 'pass' ? { transferTo: task.to } : {}),
    ...(acting && task.kind === 'sneeze' ? { exactSteps: 3 } : {}),
    roll: b.roll, initiative: b.initiative, diseases: b.diseases, countdown: b.countdown, effects: b.effects,
    reaction: acting ? b.reaction : null, result: finished, recycled: !!s.counters.recycled, usePower: b.usePower,
    board: Object.fromEntries(Object.entries(b.board).map(([key, p]) =>
      [key, p.hidden ? { tile: 'back', hidden: true } : p])),
    left: zone(s, 'deck').length, discarded: zone(s, 'discard').length, reactionsLeft: zone(s, 'reactions').length,
    zones: { hand: b.players[s.order.indexOf(viewerId)]!.hand },
    players: b.players.map(({ hero, pos, hand, points, plan }, i) => {
      const id = s.order[i]!, mine = id === viewerId
      return { id, name: s.players[id]!.name, hero, pos, points, count: hand.length,
        hand: mine ? hand : [], ...((mine || finished) && plan ? { plan } : {}) }
    }),
    stats: stats(b, active),
  }
}

function describe(s: S, a: Action<ParkState>): Choice {
  if (a.kind !== 'choose') return commands(s).find(x => same(x.action, a))!.choice
  const d = s.pending!
  if (d.kind === 'joint') {
    const request = d.requests.find(r => r.playerId === actor(s))!
    const option = request.options.find(o => o.id === a.optionId)!
    return { kind: 'passTile', tile: def(s, option.key), label: option.label }
  }
  const effect = d.options.find(o => o.id === a.optionId)!.effects[0]!
  if (effect.kind !== 'answer') throw Error('Неизвестный ответ')
  return effect.choice
}

export function screen(m: Match<ParkState>, viewerId: string) {
  const v = m.getView(viewerId), s = m.save()
  const moves: Button[] = viewerId !== actor(s) ? [] : m.getAvailableActions(viewerId).map((action, i) => ({
    ...describe(s, action), action,
    id: action.kind === 'choose' ? action.decisionId + '-' + viewerId + '-' + i : 'm' + action.revision + '-' + i,
  }))
  return { ...v, moves }
}
