import type { ActionRule, GameConfig, Plan } from '@deckforge/engine'
import { pushes } from './abilities.js'
import { hero, optionsFor, stats, type Choice } from './rules.js'
import {
  at, cell, draw, hand, natural, owner, react, read, record, same, seat, set, text,
  type Command, type ParkState, type S, type Step,
} from './model.js'

function command(s: S, c: Choice): Command {
  const revision = s.history.length
  switch (c.kind) {
    case 'walk': return { kind: 'walk', cell: c.cell!, revision }
    case 'shift': return { kind: 'shift', from: c.from!, cell: c.cell!, revision }
    case 'shoot': return { kind: 'shoot', cardId: at(s, 'diseases', c.disease!), revision }
    case 'build': return { kind: 'build', cardId: at(s, hand(s), c.tile!), cell: c.cell!, revision,
      ...(c.focus ? { focusId: at(s, hand(s), c.focus) } : {}) }
    case 'power': case 'stay': case 'diseases': case 'draw': case 'drawExtra': case 'exit':
      return { kind: c.kind, revision }
    default: throw Error('Неизвестная команда')
  }
}

// Geometry can produce many targets. Reuse the calculation across the action
// rules for this frozen position only, never across matches or revisions.
const cached = new WeakMap<S, { action: Command; choice: Choice }[]>()
export function commands(s: S) {
  const found = cached.get(s)
  if (found) return found
  const kind = s.turn.phaseId
  if (s.outcome || s.pending || (kind !== 'move' && kind !== 'action')) return []
  const list = optionsFor(read(s), { kind }).map(choice => ({ choice, action: command(s, choice) }))
  cached.set(s, list)
  return list
}

function plan(s: S, a: Command): Plan<ParkState> {
  if (a.kind === 'power') return { effects: [{ kind: 'toggle' }] }
  const b = read(s), label = commands(s).find(x => same(x.action, a))!.choice.label
  const effects: Step[] = []
  if (s.counters.rollCount) effects.push(set(s, 'rollCount', 0))
  switch (a.kind) {
    case 'stay': case 'walk': case 'diseases':
      effects.push({ kind: 'moveHero', seat: seat(s), cell: a.kind === 'walk' ? a.cell : s.positions[b.owner]!, label })
      if (a.kind === 'diseases') effects.push(...pushes(s))
      break
    case 'shift': effects.push({ kind: 'shift', from: a.from, cell: a.cell, label }, react()); break
    case 'exit': effects.push({ kind: 'moveHero', seat: b.owner, cell: null, label: hero(b).name + ' покидает парк' }); break
    case 'build': {
      const { revision, ...build } = a
      effects.push(build)
      break
    }
    case 'shoot': {
      const count = stats(b).dice
      for (let i = 0; i < count; i++) effects.push({ kind: 'rollDice', diceId: 'shot:' + i })
      effects.push({ kind: 'shoot', cardId: a.cardId, count })
      break
    }
    case 'draw': case 'drawExtra': {
      const count = a.kind === 'drawExtra' ? 3 : 2
      effects.push(...draw(count), { kind: 'announceDraw', count })
      if (count === 3) effects.push({ kind: 'ask', task: { kind: 'bottom', drawn: [] } })
      break
    }
  }
  return { turn: { ...s.turn, phaseId: s.turn.phaseId === 'move' ? 'action' : 'finish' }, effects }
}

function validCommand(v: unknown): v is Command {
  if (!record(v) || !natural(v.revision)) return false
  const size = Object.keys(v).length
  switch (v.kind) {
    case 'walk': return size === 3 && cell(v.cell)
    case 'shift': return size === 4 && cell(v.from) && cell(v.cell)
    case 'shoot': return size === 3 && text(v.cardId)
    case 'build': return cell(v.cell) && text(v.cardId) && ('focusId' in v ? size === 5 && text(v.focusId) : size === 4)
    case 'stay': case 'diseases': case 'draw': case 'drawExtra': case 'exit': case 'power': return size === 2
    default: return false
  }
}

function rule<K extends Command['kind']>(kind: K): ActionRule<ParkState, Command & { kind: K }> {
  return {
    validate: (v): v is Command & { kind: K } => validCommand(v) && v.kind === kind,
    candidates: (s, p) => owner(s) === p ? commands(s).flatMap(({ action }) =>
      action.kind === kind ? [action as Command & { kind: K }] : []) : [],
    allowed: (s, p, a) => p === owner(s) && commands(s).some(x => same(x.action, a)),
    plan: (s, _, a) => plan(s, a as Command),
  }
}

export const actions: GameConfig<ParkState>['actions'] = {
  stay: rule('stay'), walk: rule('walk'), diseases: rule('diseases'), shift: rule('shift'),
  draw: rule('draw'), drawExtra: rule('drawExtra'), exit: rule('exit'), shoot: rule('shoot'), build: rule('build'),
  power: rule('power'),
}
