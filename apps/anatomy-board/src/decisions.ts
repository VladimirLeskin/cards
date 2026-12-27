import type { BuiltinEffect, GameConfig } from '@deckforge/engine'
import { tiles } from './catalog.js'
import { markers, routes, tileAt } from './geometry.js'
import { clockwise, here, hero, optionsFor, prompt, type Choice, type Task } from './rules.js'
import {
  ask, assign, at, contents, def, draw, hand, log, move, owner, points, read, seat, set, zone,
  type Change, type ParkState, type S, type Step,
} from './model.js'
import { kill, perform, shift, take } from './operations.js'

function marker(s: S, target: string, from?: string): Change {
  const placements = { ...s.placements, [target]: { ...s.placements[target]!, owner: seat(s) } }
  if (from) {
    const { owner: _, ...square } = placements[from]!
    placements[from] = square
  }
  return { changes: [], fields: { placements } }
}

// Consequences following an answer live in the saved decision, ahead of the
// interrupted action. Each new question sees the hand and board after that answer.
function continuation(s: S, t: Task, c: Choice): Step[] {
  switch (t.kind) {
    case 'discard': return t.count > 1 ? [ask({ ...t, count: t.count - 1 })] : []
    case 'line': return routes(read(s).board, t.cell, t.length).find(path => path[0] === c.cell)!
      .map(cell => ({ kind: 'take', cell }))
    case 'focus': return c.kind === 'accept' ? [ask({ kind: 'marker', cell: s.positions[seat(s)]! })] : draw(1)
    case 'snacks': {
      const remaining = t.remaining.filter(id => id !== c.tile)
      return c.tile && remaining.length ? [ask({ kind: 'snacks', remaining })] : []
    }
    case 'hepatitis': return c.kind === 'power' ? [ask(t)] : []
    default: return []
  }
}

export function question(s: S, task: Task) {
  const board = read(s)
  if (task.kind === 'marker' && (markers(board.board, board.owner).length < 5 ||
    board.board[task.cell]!.owner === board.owner)) return marker(s, task.cell)
  if (task.kind === 'focus' && !tileAt(board.board, here(board))?.control) return take(s)
  if (task.kind === 'bottom') task = { kind: 'bottom', drawn: contents(s, hand(s)).slice(-3) }
  const who = 'seat' in task ? s.order[task.seat]! : owner(s)
  const options = optionsFor(board, task)
  if (!options.length || (options.length === 1 && options[0]!.kind === 'power')) return { changes: [] }
  const current = task
  return { decision: {
    kind: 'single' as const, playerId: who, prompt: prompt(board, task),
    options: options.map((choice, i) => ({
      id: choice.tile ? at(s, who + ':hand', choice.tile) : choice.kind + '-' + i, label: choice.label,
      effects: [{ kind: 'answer' as const, task: current, choice }, ...continuation(s, current, choice)],
    })),
  } }
}

function transfer(s: S, from: string, to: string, id: string): BuiltinEffect[] {
  return [move(id, from + ':hand', to + ':hand'), assign(id, to)]
}

export function answer(s: S, t: Task, c: Choice): Change {
  const { tile, cell, disease } = c
  if (c.kind === 'power') return { changes: [set(s, 'usePower', Number(!s.counters.usePower))] }
  if (c.kind === 'skip') return { changes: [] }
  switch (t.kind) {
    case 'imitate': return perform(s, c.kind === 'accept')
    case 'discard': case 'bottom': {
      const id = at(s, hand(s), tile!)
      const events = t.kind === 'discard' && t.phase === 'start'
        ? [log(s.players[owner(s)]!.name + ' сбрасывает «' + tiles[tile!]!.name + '» из-за болезни')] : []
      return { changes: [assign(id, null), t.kind === 'bottom' ? move(id, hand(s), 'deck', 'bottom')
        : move(id, hand(s), 'discard')], events }
    }
    case 'pass': {
      const from = s.order[t.seat]!
      return { changes: transfer(s, from, s.order[t.to]!, at(s, from + ':hand', tile!)) }
    }
    case 'marker': return marker(s, t.cell, cell)
    case 'wash': {
      const placements = { ...s.placements }, id = placements[cell!]!.cardId
      const name = tileAt(read(s).board, cell!)!.name
      delete placements[cell!]
      const infections = { ...s.infections }, changes = [move(id, 'board', 'washed')]
      for (const [bug, pos] of Object.entries(infections)) if (pos === cell) {
        changes.push(move(bug, 'diseases', 'spent'))
        delete infections[bug]
      }
      return { changes, fields: { placements, infections }, events: [log('Дамба смывает квадрат «' + name + '»')] }
    }
    case 'bloom': case 'sneeze': case 'gas': {
      const positions = [...s.positions]
      positions['target' in t ? t.target : seat(s)] = cell!
      return { changes: [], fields: { positions } }
    }
    case 'snacks': return {
      changes: [points(s, 1)], events: [log(hero(read(s)).name + ' показывает «' + tiles[tile!]!.name + '» · +1 ПО')],
    }
    case 'push': return { changes: [], fields: { infections: { ...s.infections, [at(s, 'diseases', disease!)]: cell! } } }
    case 'slide': return shift(s, c.from!, cell!)
    case 'hepatitis': return kill(s, at(s, 'diseases', disease!))
    case 'line': case 'focus': return { changes: [] } // continuation owns these effects
    default: throw Error('Неверный вид выбора')
  }
}

function transfers(s: S) {
  const seats = clockwise(read(s))
  if (seats.length < 2) return []
  return seats.map((seat, i) => ({ kind: 'pass' as const, seat, to: seats[(i + 1) % seats.length]! }))
    .filter(t => zone(s, s.order[t.seat] + ':hand').length)
}

// Each participant selects from the original hand. An empty hand still receives
// a square from its right-hand neighbour, but needs no decision of its own.
export const exchange: GameConfig<ParkState>['effectHandlers']['exchange'] = {
  validate: (v): v is { kind: 'exchange' } => !!v && typeof v === 'object' && Object.keys(v).length === 1 &&
    'kind' in v && v.kind === 'exchange',
  resolve({ state: s }) {
    const tasks = transfers(s)
    if (!tasks.length) return { changes: [] }
    if (tasks.length === 1) return question(s, tasks[0]!)
    const b = read(s)
    return { decision: { kind: 'joint', requests: tasks.map(t => {
      const playerId = s.order[t.seat]!
      return { playerId, prompt: prompt(b, t), options: zone(s, playerId + ':hand').map(key =>
        ({ id: key, key, label: tiles[def(s, key)]!.name })) }
    }) } }
  },
  complete({ state: s }, _, answers) {
    const tasks = transfers(s)
    return { changes: answers.flatMap(({ playerId, key }) => {
      const task = tasks.find(t => s.order[t.seat] === playerId)!
      return transfer(s, playerId, s.order[task.to]!, key)
    }) }
  },
}
