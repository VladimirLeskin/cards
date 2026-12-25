import { heroes, plans, reactions, tiles } from './catalog.js'
import {
  adjacent, canPlace, connected, controlPoints, entrance, exactSteps, markers, neighbors,
  placementPoints, placements, planPoints, reachable, routes, tileAt, type Board, type Cell,
} from './geometry.js'

export type Player = { hero: string; pos: Cell | null; hand: string[]; points: number; plan?: string }
export type Move = {
  id: string; kind: string; label: string
  tile?: string; focus?: string; cell?: Cell; from?: Cell; disease?: string
}
export type Score = {
  seat: number; points: number; control: number; plan: number; exit: number
  total: number; markers: number; hand: number
}
type Reason = 'heart' | 'secondHeart' | 'tiles' | 'escaped'
type Result = { reason: Reason; scores: Score[]; winners: number[] }
type Phase = 'start' | 'move' | 'action' | 'choice' | 'discard' | 'finished'

// Tasks are saved between decisions. Nothing in a task is a callback or a DOM reference.
type Task =
  | { kind: 'move' | 'action' | 'finish' | 'react' | 'imitate' | 'bloom' | 'focus' | 'hepatitis' }
  | { kind: 'snacks'; remaining: string[] }
  | { kind: 'discard'; count: number; phase: 'start' | 'discard' }
  | { kind: 'bottom'; drawn: string[] }
  | { kind: 'marker'; cell: Cell }
  | { kind: 'line'; cell: Cell; length: number }
  | { kind: 'wash'; cell: Cell }
  | { kind: 'push'; disease: string; distance: number; optional: boolean }
  | { kind: 'pass'; seat: number; to: number }
  | { kind: 'deliver'; tile: string; to: number }
  | { kind: 'sneeze' | 'gas'; seat: number; target: number }
  | { kind: 'slide'; edge: boolean }
  | { kind: 'gain'; count: number }

export type BoardState = {
  active: number; owner: number; turn: number; advanced: boolean; board: Board; players: Player[]
  diseases: { id: string; pos: Cell }[]
  deck: string[]; discard: string[]; washed: string[]; reactions: string[]; recycled: boolean
  countdown: number | null; roll: number[]; initiative: number[]; reaction: string | null
  effects: { id: string; seat: number; turn: number }[]
  phase: Phase; prompt: string; log: string[]; result: Result | null
  rng: number; revision: number; queue: Task[]; shifted: string[]; support: boolean; usePower: boolean
  finalTurns: number[]; heartTurn: number; extra: number; bonusTurn: boolean
}
type Random = Pick<BoardState, 'rng'>
type Choice = Omit<Move, 'id'>

// Use the same deterministic stream for preparing the board and playing from a snapshot.
function random(s: Random, size: number) {
  const width = Math.floor(0x100000000 / size)
  do { s.rng = (Math.imul(s.rng, 1664525) + 1013904223) >>> 0 } while (s.rng >= width * size)
  return Math.floor(s.rng / width)
}
function shuffle(s: Random, ids: string[]) {
  for (let i = ids.length - 1; i > 0; i--) {
    const j = random(s, i + 1)
    const temp = ids[i]!
    ids[i] = ids[j]!
    ids[j] = temp
  }
  return ids
}
const rollDice = (s: Random) => random(s, 6) + 1
const hero = (s: BoardState, seat = s.owner) => heroes[s.players[seat]!.hero]!
const player = (s: BoardState) => s.players[s.owner]!
const here = (s: BoardState) => player(s).pos!
const nameAt = (s: BoardState, cell: Cell) => tileAt(s.board, cell)?.name ?? cell
const near = (a: Cell, b: Cell) => a === b || adjacent(a, b)
const clockwise = (s: BoardState) => s.players.map((_, n) => (n + s.owner) % s.players.length)
  .filter(i => s.players[i]!.pos !== null)
const persistent = (s: BoardState) => s.countdown !== null || s.effects.length > 0 ||
  s.diseases.some(d => d.id === 'ecoli' || d.id === 'tuberculosis')

export function createBoard(seed: number, heroesInOrder: string[], advanced: boolean): BoardState {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff || typeof advanced !== 'boolean' ||
      heroesInOrder.length < 2 || heroesInOrder.length > 4 || new Set(heroesInOrder).size !== heroesInOrder.length ||
      heroesInOrder.some(id => !Object.hasOwn(heroes, id))) throw Error('Некорректный состав партии')
  const rng = { rng: seed }
  const deck = shuffle(rng, Object.keys(tiles).filter(id => id !== 'entrance'))
  const isHeart = (id: string) => reactions[id]!.kind === 'heart'
  const body = shuffle(rng, Object.keys(reactions).filter(id => !isHeart(id)))
  const lower = shuffle(rng, [...body.splice(0, Math.floor(body.length / 2)), ...Object.keys(reactions).filter(isHeart)])
  // The untouched half (11 reactions) goes on top. Draw from the end.
  const first = lower.indexOf('heart1'), second = lower.indexOf('heart2')
  lower[Math.max(first, second)] = 'heart1'
  lower[Math.min(first, second)] = 'heart2'
  const planDeck = advanced ? shuffle(rng, Object.keys(plans)) : []
  const players = heroesInOrder.map(hero => ({
    hero, pos: '0,0', hand: deck.splice(-3).reverse(), points: 0, ...(advanced ? { plan: planDeck.pop()! } : {}),
  }))
  let initiative: number[]
  do { initiative = players.map(() => rollDice(rng)) }
  while (initiative.filter(n => n === Math.max(...initiative)).length > 1)
  const owner = initiative.indexOf(Math.max(...initiative))
  const state: BoardState = {
    ...rng, owner, active: owner, advanced, turn: 1, revision: 0, players, initiative,
    board: { '0,0': { tile: 'entrance' } }, deck, discard: [], washed: [], reactions: [...lower, ...body],
    recycled: false, diseases: [], effects: [], reaction: null, roll: [], shifted: [], support: false, usePower: true,
    countdown: null, heartTurn: 0, finalTurns: [], extra: 0, bonusTurn: false,
    phase: 'move', prompt: '', log: [], queue: [], result: null,
  }
  state.log.push('Бросок за первый ход · ' + players.map((p, i) => heroes[p.hero]!.name + ' ' + initiative[i]).join(', '))
  begin(state)
  advance(state)
  return state
}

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

export function score(s: BoardState, reason = s.result?.reason): Score[] {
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

function finish(s: BoardState, reason: Reason) {
  const scores = score(s, reason)
  const compare = (a: Score, b: Score) => b.total - a.total || a.markers - b.markers || b.hand - a.hand
  const best = scores.slice().sort(compare)[0]!
  s.result = { reason, scores, winners: scores.filter(a => compare(a, best) === 0).map(a => a.seat) }
  s.queue = []
  s.phase = 'finished'
  s.prompt = {
    heart: 'Два последних круга завершены', secondHeart: 'Второй инфаркт',
    tiles: 'Квадраты кончились во второй раз', escaped: 'Все вышли из парка',
  }[reason]
  s.log.push(s.prompt)
}

function begin(s: BoardState) {
  s.active = s.owner
  s.shifted = []
  s.usePower = true
  const pos = here(s)
  s.support = s.players.some((p, i) => i !== s.owner && p.pos !== null && near(p.pos, pos))
  const losses = Math.min(player(s).hand.length, s.diseases.filter(d => d.pos === pos).length)
  s.queue = [{ kind: 'move' }, { kind: 'action' }, { kind: 'finish' }]
  if (losses) s.queue.unshift({ kind: 'discard', count: losses, phase: 'start' })
  s.log.push('Ход ' + s.turn + ' · ' + hero(s).name + (s.bonusTurn ? ' · дополнительный' : ''))
}

function nextTurn(s: BoardState) {
  const linked = new Set(connected(s.board))
  for (const [i, p] of s.players.entries()) {
    if (p.pos !== null && !linked.has(p.pos)) {
      p.pos = entrance(s.board)
      s.log.push(hero(s, i).name + ' возвращается на вход')
    }
  }
  const left = clockwise(s)
  if (!left.length) return finish(s, 'escaped')
  if (s.recycled && left.length === 1 && player(s).pos !== null) {
    s.discard.push(...s.deck.splice(0))
    return finish(s, 'tiles')
  }
  s.effects = s.effects.filter(e => e.seat !== s.owner || (e.turn === s.turn && player(s).pos !== null))
  // Each survivor gets two full regular turns. The turn revealing the first heart does not count.
  if (s.countdown !== null) {
    if (player(s).pos === null) s.finalTurns[s.owner] = 0
    else if (s.heartTurn !== s.turn && !s.bonusTurn) s.finalTurns[s.owner] = s.finalTurns[s.owner]! - 1
    s.countdown = s.finalTurns.reduce((a, b) => a + b, 0)
    if (!s.countdown) return finish(s, 'heart')
  }
  s.bonusTurn = s.extra > 0 && player(s).pos !== null
  if (s.bonusTurn) s.extra--
  else {
    s.extra = 0
    if (left[0] === s.owner) left.push(left.shift()!)
    s.owner = left.find(i => s.countdown === null || s.finalTurns[i]! > 0)!
  }
  s.turn++
  begin(s)
}

// Exhaustion is resolved immediately after transferring the last square, even mid-route.
function take(s: BoardState, count: number, receive: (id: string, n: number) => void) {
  for (let n = 0; n < count && !s.result; n++) {
    const tile = s.deck.pop()
    if (!tile) return finish(s, 'tiles')
    receive(tile, n)
    if (s.deck.length) continue
    if (s.recycled) return finish(s, 'tiles')
    s.recycled = true
    s.deck = shuffle(s, s.discard.splice(0))
    s.log.push('Сброс перемешан · новая стопка')
    if (!s.deck.length) return finish(s, 'tiles')
  }
}
function draw(s: BoardState, count: number) {
  const drawn: string[] = []
  take(s, count, id => { player(s).hand.push(id); drawn.push(id) })
  return drawn
}

function shift(s: BoardState, from: Cell, to: Cell) {
  const square = s.board[from]!
  s.shifted.push(square.tile)
  delete s.board[from]
  s.board[to] = square
  for (const p of s.players) if (p.pos === from) p.pos = to
  for (const d of s.diseases) if (d.pos === from) d.pos = to
  if (!square.hidden && square.tile === 'pirates' && square.owner !== undefined) {
    const p = s.players[square.owner]!
    p.points = Math.max(0, p.points - 1)
    s.log.push(hero(s, square.owner).name + ' теряет 1 ПО за перемещение горки')
  }
}

function kill(s: BoardState, id: string) {
  const card = reactions[id]!
  s.diseases.splice(s.diseases.findIndex(d => d.id === id), 1)
  const reward = card.points + Number(s.usePower && hero(s).id === 'poncho')
  player(s).points += reward
  s.log.push(hero(s).name + ' побеждает болезнь «' + card.name + '» · +' + reward + ' ПО')
  if (card.draw) draw(s, card.draw)
}

function shoot(s: BoardState, id: string) {
  s.roll = Array.from({ length: stats(s).dice }, () => rollDice(s))
  const hit = s.roll.includes(6)
  s.log.push('Бросок · ' + s.roll.join(', ') + (hit ? ' · попадание' : ' · промах'))
  if (hit) return kill(s, id)
  const distance = s.roll.filter(n => n >= 3 && n <= 5).length
  s.queue.unshift({ kind: 'react' })
  if (distance) s.queue.unshift({ kind: 'push', disease: id, distance, optional: true })
}

function pushes(s: BoardState): Task[] {
  return s.diseases.map(d => ({ kind: 'push', disease: d.id, distance: 1, optional: false }))
}

function react(s: BoardState) {
  const id = s.reactions.pop()!
  const card = reactions[id]!
  s.reaction = id
  if (card.kind === 'heart') {
    if (s.countdown !== null) return finish(s, 'secondHeart')
    s.heartTurn = s.turn
    s.finalTurns = s.players.map(p => p.pos === null ? 0 : 2)
    s.countdown = s.finalTurns.reduce((a, b) => a + b, 0)
  }
  s.queue.unshift({ kind: 'imitate' })
}

function perform(s: BoardState, success: boolean) {
  const id = s.reaction!
  const card = reactions[id]!
  s.reaction = null
  if (card.kind === 'disease') {
    s.diseases.push({ id, pos: here(s) })
    s.log.push('Болезнь на поле · ' + card.name)
    if (card.effect === 'hepatitis') s.queue.unshift({ kind: 'hepatitis' })
    if (card.effect === 'fever') player(s).points = Math.max(0, player(s).points - 1)
    if (card.effect === 'gonorrhea') {
      const seats = clockwise(s)
      if (seats.length > 1) s.queue.unshift(...seats.map((seat, i): Task =>
        ({ kind: 'pass', seat, to: seats[(i + 1) % seats.length]! })))
    }
    return
  }
  s.log.push('Реакция · ' + card.name + (success ? '' : ' · −1 ПО'))
  if (!success) player(s).points = Math.max(0, player(s).points - 1)
  switch (card.effect) {
    case 'heart': s.log.push('Первый инфаркт · осталось два полных круга'); break
    case 'slow': case 'luck': case 'blur':
      s.effects.push({ id, seat: s.owner, turn: s.turn })
      break
    case 'draw': draw(s, 1); break
    case 'lose': player(s).points = Math.max(0, player(s).points - 1); break
    case 'migraine': s.extra++; break
    case 'flee': s.queue.unshift(...pushes(s)); break
    case 'loose': case 'diarrhea': s.queue.unshift({ kind: 'slide', edge: card.effect === 'diarrhea' }); break
    case 'sneeze': case 'gas': {
      const seats = clockwise(s)
      const kind = card.effect
      s.queue.unshift(...seats.map((seat, i): Task =>
        ({ kind, seat, target: kind === 'gas' ? seat : seats[(i + seats.length - 1) % seats.length]! })))
      break
    }
  }
}

function remove(s: BoardState, tile: string) {
  const hand = s.players[s.active]!.hand
  hand.splice(hand.indexOf(tile), 1)
}

function build(s: BoardState, { tile: id, focus, cell }: Move) {
  const tile = tiles[id!]!
  remove(s, tile.id)
  if (focus) {
    remove(s, focus)
    s.discard.push(focus)
  }
  const pos = cell!
  const h = hero(s)
  let gain = placementPoints(s.board, pos, tile.id)
  if (s.usePower && h.id === 'scout' && tile.kind === 'transport') gain++
  if (s.usePower && h.id === 'rick' && neighbors(pos).some(c => s.board[c] && s.shifted.includes(s.board[c]!.tile))) gain++
  const reward = focus && tiles[focus]!.reward
  if (reward === 'points') gain += 2
  s.board[pos] = { tile: tile.id }
  player(s).points += gain
  s.log.push(h.name + ' строит «' + tile.name + '»' + (focus ? ' с фокус-группой' : '') + ' · +' + gain + ' ПО')
  const steps: Task[] = []
  if (h.id === 'bloom') steps.push({ kind: 'bloom' })
  if (tile.control) steps.push({ kind: 'marker', cell: pos })
  if (tile.transport) steps.push({ kind: 'line', cell: pos, length: tile.transport })
  if (tile.id === 'dam') steps.push({ kind: 'wash', cell: pos })
  if (tile.id === 'snacks') {
    const remaining = player(s).hand.filter(id => ['cafe', 'focus'].includes(tiles[id]!.kind))
    if (remaining.length) steps.push({ kind: 'snacks', remaining })
  }
  if (tile.draw) steps.push({ kind: 'gain', count: tile.draw })
  if (reward === 'draw') steps.push({ kind: 'gain', count: 2 })
  if (reward === 'marker') steps.push({ kind: 'focus' })
  if (tile.reaction) steps.push({ kind: 'react' })
  s.queue.unshift(...steps)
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

function prompt(s: BoardState, task: Task): string {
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

function advance(s: BoardState) {
  while (!s.result) {
    const step = s.queue[0]!
    s.active = 'seat' in step ? step.seat : s.owner
    switch (step.kind) {
      case 'finish': {
        const excess = player(s).hand.length - 5
        if (excess > 0) s.queue.unshift({ kind: 'discard', count: excess, phase: 'discard' })
        else nextTurn(s)
        continue
      }
      case 'gain': s.queue.shift(); draw(s, step.count); continue
      case 'react': s.queue.shift(); react(s); continue
      case 'deliver': s.queue.shift(); s.players[step.to]!.hand.push(step.tile); continue
      case 'marker':
        if (markers(s.board, s.owner).length < 5 || s.board[step.cell]!.owner === s.owner) {
          s.board[step.cell]!.owner = s.owner
          s.queue.shift()
          continue
        }
        break
      case 'focus':
        if (!tileAt(s.board, here(s))?.control) { s.queue.shift(); draw(s, 1); continue }
        break
    }
    if (step.kind !== 'move' && step.kind !== 'action' && !choices(s, step).length) {
      s.queue.shift()
      continue
    }
    s.phase = step.kind === 'move' || step.kind === 'action' ? step.kind : step.kind === 'discard' ? step.phase : 'choice'
    s.prompt = prompt(s, step)
    return
  }
}

export function available(state: BoardState): Move[] {
  if (state.result) return []
  const task = state.queue[0]!
  const options = choices(state, task)
  const id = hero(state).id
  // The other two heroes already choose between alternative actions (draw or step).
  if (((task.kind === 'move' || task.kind === 'action') &&
      (id === 'rick' || id === 'poncho' || id === 'scout' || (id === 'annie' && state.support))) ||
      (task.kind === 'hepatitis' && id === 'poncho')) {
    options.push({ kind: 'power', label: state.usePower ? 'Отключить бонус до конца хода' : 'Включить бонус' })
  }
  return options.map((c, i) => ({ ...c, id: 'm' + state.revision + '-' + i }))
}

export function play(state: BoardState, command: Move): BoardState {
  const option = available(state).find(m => m.id === command.id)
  if (!option || Object.keys(option).length !== Object.keys(command).length ||
      !Object.keys(option).every(k => Reflect.get(command, k) === Reflect.get(option, k))) throw Error('Недоступный ход')
  const s = structuredClone(state)
  s.revision++
  if (option.kind === 'power') {
    s.usePower = !s.usePower
    return s
  }
  const step = s.queue.shift()!
  const { kind, tile, cell, disease, from } = option
  if (step.kind === 'move' || step.kind === 'action') s.roll = []
  switch (step.kind) {
    case 'move':
      if (kind === 'walk') player(s).pos = cell!
      if (kind === 'diseases') s.queue.unshift(...pushes(s))
      if (kind === 'shift') {
        shift(s, from!, cell!)
        s.queue.unshift({ kind: 'react' })
      }
      s.log.push(option.label)
      break
    case 'action':
      if (kind === 'build') build(s, option)
      else if (kind === 'shoot') shoot(s, disease!)
      else if (kind === 'exit') {
        player(s).pos = null
        s.log.push(hero(s).name + ' покидает парк')
      } else {
        const extra = kind === 'drawExtra'
        const drawn = draw(s, extra ? 3 : 2)
        if (!s.result) {
          s.log.push(hero(s).name + ' берёт ' + drawn.length + ' квадрата')
          if (extra) s.queue.unshift({ kind: 'bottom', drawn })
        }
      }
      break
    case 'discard':
      remove(s, tile!)
      s.discard.push(tile!)
      if (step.phase === 'start') s.log.push(hero(s).name + ' сбрасывает «' + tiles[tile!]!.name + '» из-за болезни')
      if (step.count > 1) s.queue.unshift({ ...step, count: step.count - 1 })
      break
    case 'bottom': remove(s, tile!); s.deck.unshift(tile!); break
    case 'marker':
      delete s.board[cell!]!.owner
      s.board[step.cell]!.owner = s.owner
      break
    case 'wash':
      s.log.push('Дамба смывает квадрат «' + nameAt(s, cell!) + '»')
      s.washed.push(s.board[cell!]!.tile)
      delete s.board[cell!]
      s.diseases = s.diseases.filter(d => d.pos !== cell)
      break
    case 'line': {
      const cells = routes(s.board, step.cell, step.length).find(path => path[0] === cell)!
      take(s, cells.length, (id, i) => { s.board[cells[i]!] = { tile: id, hidden: true } })
      break
    }
    case 'focus':
      if (kind === 'accept') s.queue.unshift({ kind: 'marker', cell: here(s) })
      else draw(s, 1)
      break
    case 'bloom': if (cell) player(s).pos = cell; break
    case 'snacks':
      if (tile) {
        player(s).points++
        s.log.push(hero(s).name + ' показывает «' + tiles[tile]!.name + '» · +1 ПО')
        const remaining = step.remaining.filter(id => id !== tile)
        if (remaining.length) s.queue.unshift({ kind: 'snacks', remaining })
      }
      break
    case 'push': if (cell) s.diseases.find(d => d.id === disease)!.pos = cell; break
    case 'slide': shift(s, from!, cell!); break
    case 'hepatitis': if (disease) kill(s, disease); break
    case 'pass': {
      remove(s, tile!)
      // Do not let a recipient pass on a square received during this very exchange.
      const last = s.queue.findIndex(t => t.kind !== 'pass')
      s.queue.splice(last, 0, { kind: 'deliver', to: step.to, tile: tile! })
      break
    }
    case 'sneeze': case 'gas': s.players[step.target]!.pos = cell!; break
    case 'imitate': perform(s, kind === 'accept'); break
    default: throw Error('Непредвиденный выбор')
  }
  advance(s)
  return s
}
