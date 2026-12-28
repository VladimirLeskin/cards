import { heroes, reactions, tiles } from './catalog.js'
import {
  adjacent, canPlace, controlPoints, entrance, exactSteps, markers, neighbors,
  placements, planPoints, reachable, routes, tileAt, type Board, type Cell,
} from './geometry.js'

export const playerCount = Object.freeze({ min: 2, max: 4 })
export const validPlayerCount = (count: number) => count >= playerCount.min && count <= playerCount.max

export type Player = { hero: string; pos: Cell | null; hand: string[]; points: number; plan?: string }
export type Move = {
  id: string; kind: string; label: string
  tile?: string; focus?: string; cell?: Cell; from?: Cell; disease?: string
}
export type Score = {
  seat: number; points: number; control: number; plan: number; exit: number
  total: number; markers: number; hand: number
}
export type Reason = 'heart' | 'secondHeart' | 'tiles' | 'escaped'
export type Result = { reason: Reason; scores: Score[]; winners: number[] }
export type Phase = 'start' | 'move' | 'action' | 'choice' | 'discard' | 'finished'

export type Task =
  | { kind: 'move' | 'action' | 'imitate' | 'bloom' | 'focus' | 'hepatitis' }
  | { kind: 'snacks'; remaining: string[] }
  | { kind: 'discard'; count: number; phase: 'start' | 'discard' }
  | { kind: 'bottom'; drawn: string[] }
  | { kind: 'marker'; cell: Cell }
  | { kind: 'line'; cell: Cell; length: number }
  | { kind: 'wash'; cell: Cell }
  | { kind: 'push'; disease: string; distance: number; optional: boolean }
  | { kind: 'pass'; seat: number; to: number }
  | { kind: 'sneeze' | 'gas'; seat: number; target: number }
  | { kind: 'slide'; edge: boolean }


// A read-only-in-use projection for geometry, scoring and legal targets.
// No saved position, generator or execution queue lives in the rules.
export type BoardState = {
  owner: number; turn: number; advanced: boolean; board: Board; players: Player[]
  diseases: { id: string; pos: Cell }[]
  countdown: number | null; roll: number[]; initiative: number[]; reaction: string | null
  effects: { id: string; seat: number; turn: number }[]
  shifted: string[]; support: boolean; usePower: boolean
}
export type Choice = Omit<Move, 'id'>

export const hero = (s: BoardState, seat = s.owner) => heroes[s.players[seat]!.hero]!
const player = (s: BoardState) => s.players[s.owner]!
export const here = (s: BoardState) => player(s).pos!
const nameAt = (s: BoardState, cell: Cell) => tileAt(s.board, cell)?.name ?? cell
export const near = (a: Cell, b: Cell) => a === b || adjacent(a, b)
export const clockwise = (s: BoardState) => s.players.map((_, n) => (n + s.owner) % s.players.length)
  .filter(i => s.players[i]!.pos !== null)
const persistent = (s: BoardState) => s.countdown !== null || s.effects.length > 0 ||
  s.diseases.some(d => d.id === 'ecoli' || d.id === 'tuberculosis')

export function stats(s: BoardState, seat = s.owner) {
  const h = hero(s, seat)
  const pos = s.players[seat]!.pos
  const support = h.id === 'annie' && seat === s.owner && s.support && s.usePower
  const effects = s.effects.filter(e => e.seat === seat).map(e => reactions[e.id]!.effect)
  const count = (id: string) => effects.filter(effect => effect === id).length
  const infection = s.diseases.some(d => d.id === 'ecoli' && d.pos === pos)
  const cough = s.diseases.some(d => d.id === 'tuberculosis')
  return {
    move: Math.max(0, h.move + (support ? 2 : 0) - count('slow') - Number(infection)),
    dice: Math.min(3, h.dice + Number(support) + count('luck')),
    range: Math.max(1, h.range + Number(support) - count('blur') - Number(cough)),
  }
}

export function score(s: BoardState, reason?: Reason): Score[] {
  return s.players.map((p, seat) => {
    const escaped = p.pos === null
    const insideCounts = reason !== 'heart' && reason !== 'secondHeart'
    const plan = p.plan && (escaped || insideCounts) ? planPoints(s.board, p.plan) : 0
    const exit = !s.advanced && escaped ? 3 : 0
    const control = controlPoints(s.board, seat)
    return {
      seat, points: p.points, control, plan, exit, total: p.points + control + plan + exit,
      markers: markers(s.board, seat).length, hand: p.hand.length,
    }
  })
}

export function result(s: BoardState, reason: Reason): Result {
  const scores = score(s, reason)
  const compare = (a: Score, b: Score) => b.total - a.total || a.markers - b.markers || b.hand - a.hand
  const best = scores.slice().sort(compare)[0]!
  return { reason, scores, winners: scores.filter(a => compare(a, best) === 0).map(a => a.seat) }
}

export const finalPrompt = {
  heart: 'Два последних круга завершены', secondHeart: 'Второй инфаркт',
  tiles: 'Квадраты кончились во второй раз', escaped: 'Все вышли из парка',
}

function stride(from: Cell, to: Cell) {
  return ['вверх', 'вправо', 'вниз', 'влево'][neighbors(from).indexOf(to)]!
}

function shiftOptions(s: BoardState, task: Task): Choice[] {
  const b = s.board
  const cells = task.kind === 'move' ? [here(s), ...neighbors(here(s))] : Object.keys(b).sort()
  const choices: Choice[] = []
  for (const from of cells) {
    const tile = tileAt(b, from)
    if (!tile) continue
    if (task.kind === 'move' && (tile.kind === 'entrance' || tile.kind === 'transport')) continue
    if (task.kind === 'slide' && !task.edge && neighbors(from).filter(c => b[c]).length !== 1) continue
    for (const cell of neighbors(from)) {
      if (b[cell]) continue
      if (task.kind === 'slide' && task.edge) {
        const [x, y] = from.split(',').map(Number) as [number, number]
        const [x2, y2] = cell.split(',').map(Number) as [number, number]
        if (Object.keys(b).some(c => {
          const [i, j] = c.split(',').map(Number) as [number, number]
          return (i === x && (j - y) * (y2 - y) > 0) || (j === y && (i - x) * (x2 - x) > 0)
        })) continue
      }
      choices.push({ kind: task.kind === 'move' ? 'shift' : 'slide', from, cell,
        label: 'Сдвинуть «' + tile.name + '» ' + stride(from, cell) })
    }
  }
  return choices
}

function actionOptions(s: BoardState): Choice[] {
  const b = s.board, from = here(s), hand = player(s).hand
  const result: Choice[] = [{ kind: 'draw', label: 'Взять 2 квадрата' }]
  if (hero(s).id === 'morty') result.push({ kind: 'drawExtra', label: 'Взять 3 и вернуть 1' })
  if (tileAt(b, from)?.kind === 'exit') result.push({ kind: 'exit', label: 'Покинуть парк' })
  const within = reachable(b, from, stats(s).range)
  for (const d of s.diseases) if (within.includes(d.pos)) {
    result.push({ kind: 'shoot', cell: d.pos, disease: d.id, label: 'Стрелять · ' + reactions[d.id]!.name })
  }
  const groups = hand.filter(id => tiles[id]!.kind === 'focus')
  const blocked = persistent(s)
  for (const tile of hand) {
    if (tiles[tile]!.kind === 'focus') continue
    for (const cell of placements(b, from, tile, undefined, blocked).sort()) {
      const direction = adjacent(from, cell) ? stride(from, cell) : '· ' + cell
      const label = 'Построить «' + tiles[tile]!.name + '» ' + direction
      result.push({ kind: 'build', tile, cell, label })
      for (const focus of groups) {
        if (canPlace(b, from, cell, tile, focus, blocked))
          result.push({ kind: 'build', tile, cell, focus, label: label + ' с фокус-группой' })
      }
    }
  }
  return result
}

const skip: Choice = { kind: 'skip', label: 'Пропустить' }
const pick = (kind: string, ids: string[]): Choice[] =>
  ids.map(tile => ({ kind, tile, label: tiles[tile]!.name }))

function choices(s: BoardState, task: Task): Choice[] {
  const b = s.board
  switch (task.kind) {
    case 'move': {
      const result: Choice[] = [{ kind: 'stay', label: 'Остаться на месте' }]
      for (const cell of reachable(b, here(s), stats(s).move, true)) if (cell !== here(s))
        result.push({ kind: 'walk', cell, label: 'Перейти · ' + nameAt(s, cell) })
      if (s.diseases.some(d => neighbors(d.pos).some(c => b[c])))
        result.push({ kind: 'diseases', label: 'Переместить все болезни' })
      return result.concat(shiftOptions(s, task))
    }
    case 'action': return actionOptions(s)
    case 'discard': return pick('discard', player(s).hand)
    case 'bottom': return pick('return', task.drawn)
    case 'pass': return pick('passTile', s.players[task.seat]!.hand)
    case 'focus': return [
      { kind: 'accept', label: 'Поставить свой маркер' },
      { kind: 'decline', label: 'Взять 1 квадрат' },
    ]
    case 'snacks': return [...pick('reveal', task.remaining), { kind: 'skip', label: 'Закончить показ' }]
    case 'marker': return markers(b, s.owner).sort().map(cell =>
      ({ kind: 'marker', cell, label: 'Снять маркер · ' + nameAt(s, cell) }))
    case 'wash': return neighbors(task.cell).filter(cell => b[cell] && tileAt(b, cell)?.kind !== 'entrance')
      .map(cell => ({ kind: 'wash', cell, label: 'Смыть · ' + nameAt(s, cell) }))
    case 'line': return routes(b, task.cell, task.length).flatMap(path => path.length ? [{
      kind: 'direction', cell: path[0]!, label: 'Проложить путь ' + stride(task.cell, path[0]!) + ' · ' + path.length,
    }] : [])
    case 'bloom': return [
      ...neighbors(here(s)).filter(c => b[c]).map(cell => ({ kind: 'step', cell, label: 'Шаг · ' + nameAt(s, cell) })),
      skip,
    ]
    case 'push': {
      const d = s.diseases.find(d => d.id === task.disease)!
      const to = reachable(b, d.pos, task.distance).filter(c => c !== d.pos)
      const result: Choice[] = to.map(cell => ({ kind: 'push', disease: d.id, cell, label: 'Переместить · ' + nameAt(s, cell) }))
      if (result.length && task.optional) result.push({ kind: 'skip', label: 'Оставить болезнь на месте' })
      return result
    }
    case 'hepatitis': {
      const others = s.diseases.filter(d => d.id !== 'hepatitis' && near(here(s), d.pos))
      return others.length ? [...others.map(d => ({
        kind: 'kill', disease: d.id, cell: d.pos, label: 'Уничтожить · ' + reactions[d.id]!.name,
      })), skip] : []
    }
    case 'imitate': return reactions[s.reaction!]!.kind === 'disease'
      ? [{ kind: 'accept', label: 'Выполнить эффект' }]
      : [{ kind: 'accept', label: 'Получилось изобразить' }, { kind: 'decline', label: 'Не получилось · −1 ПО' }]
    case 'slide': return shiftOptions(s, task)
    case 'sneeze': case 'gas': {
      const pos = s.players[task.target]!.pos!
      const start = entrance(b)
      const distance = (cell: Cell) => {
        const [x, y] = cell.split(',').map(Number)
        const [startX, startY] = start.split(',').map(Number)
        return Math.abs(x! - startX!) + Math.abs(y! - startY!)
      }
      const cells = task.kind === 'sneeze' ? exactSteps(b, pos, 3) :
        neighbors(pos).filter(c => b[c] && distance(c) > distance(pos))
      return cells.map(cell => ({ kind: 'step', cell, label: hero(s, task.target).name + ' → ' + nameAt(s, cell) }))
    }
    default: return []
  }
}

export function prompt(s: BoardState, task: Task): string {
  switch (task.kind) {
    case 'move': return 'Переместите героя, болезни или квадрат'
    case 'action': return 'Выберите одно действие'
    case 'discard': return (task.phase === 'start' ? 'Болезни на вашей клетке. ' : 'Лимит руки — 5. ') + 'Сбросьте ещё ' + task.count
    case 'wash': return 'Дамба сфинктера · выберите соседний квадрат, который смоет потоком'
    case 'line': return 'Выберите направление пути'
    case 'bottom': return 'Верните один из взятых квадратов под стопку'
    case 'push': return 'Переместите болезнь «' + reactions[task.disease]!.name + '»' +
      (task.optional ? ' на расстояние до ' + task.distance : ' на 1 клетку')
    case 'sneeze': return 'Чихание · передвиньте героя «' + hero(s, task.target).name + '» ровно на 3 клетки'
    case 'gas': return 'Метеоризм · отойдите на шаг дальше от входа'
    case 'slide': return task.edge ? 'Сдвиньте крайний квадрат наружу' : 'Сдвиньте квадрат с одним соседом'
    case 'bloom': return 'Способность Блума · можно сделать один шаг'
    case 'marker': return 'Все пять маркеров заняты. Откуда снять маркер?'
    case 'focus': return 'Фокус-группа · выберите награду'
    case 'snacks': return 'Закусочки · покажите кафе и фокус-группы за 1 ПО каждое'
    case 'hepatitis': return 'Гепатит С · можно уничтожить другую болезнь рядом'
    case 'pass': return 'Передайте один квадрат игроку слева · ' + hero(s, task.to).name
    case 'imitate': {
      const card = reactions[s.reaction!]!
      return card.name + ' · ' + card.text
    }
    default: throw Error('Автоматический шаг не должен требовать решения')
  }
}

export function optionsFor(state: BoardState, task: Task) {
  const options = choices(state, task)
  const id = hero(state).id
  // The other two heroes already choose between alternative actions (draw or step).
  if (((task.kind === 'move' || task.kind === 'action') &&
      (id === 'rick' || id === 'poncho' || id === 'scout' || (id === 'annie' && state.support))) ||
      (task.kind === 'hepatitis' && id === 'poncho')) {
    options.push({ kind: 'power', label: state.usePower ? 'Отключить бонус до конца хода' : 'Включить бонус' })
  }
  return options
}
