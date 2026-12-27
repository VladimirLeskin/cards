import { plans, tiles, type Tile } from './catalog.js'

export type Cell = string
export type Placed = { tile: string; owner?: number; hidden?: boolean }
export type Board = Record<Cell, Placed>
const directions = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const
const track: Tile = {
  id: 'track', name: 'Путь', text: 'Вход на квадрат транспорта не требует очков перемещения.',
  color: 'yellow', kind: 'transport', points: 0, variant: false,
}

export function neighbors(cell: Cell): Cell[] {
  const [x, y] = cell.split(',').map(Number)
  return directions.map(([dx, dy]) => `${x! + dx},${y! + dy}`)
}
export const adjacent = (a: Cell, b: Cell) => neighbors(a).includes(b)
export function tileAt(board: Board, cell: Cell): Tile | undefined {
  const placed = board[cell]
  return placed?.hidden ? track : placed && tiles[placed.tile]
}
export function entrance(board: Board): Cell {
  const start = Object.keys(board).find(c => tileAt(board, c)?.kind === 'entrance')
  if (!start) throw new Error('В парке нет входа')
  return start
}

// On the hero's own move it costs zero to enter transport and one to leave.
const stepCost = (tile: Tile, transport: boolean) => transport && tile.kind === 'transport' ? 0 : 1

// Revisit a cell if a cheaper route is found, including through a chain of free stops.
function travelCosts(board: Board, from: Cell, steps: number, transport: boolean) {
  const cost = new Map([[from, 0]])
  const queue = [from]
  for (const cell of queue) {
    for (const next of neighbors(cell)) {
      const tile = tileAt(board, next)
      if (!tile) continue
      const distance = cost.get(cell)! + stepCost(tile, transport)
      if (distance > steps || distance >= (cost.get(next) ?? Infinity)) continue
      cost.set(next, distance)
      queue.push(next)
    }
  }
  return cost
}

export function reachable(board: Board, from: Cell, steps: number, transport = false): Cell[] {
  if (!board[from] || steps < 0) return []
  return [...travelCosts(board, from, steps, transport).keys()]
}
export const connected = (board: Board) => reachable(board, entrance(board), Infinity)

// A shortest-path search is insufficient for prescribed moves: a longer simple
// path around a corner may end right next to the start.
function* exactPaths(board: Board, from: Cell, steps: number): Generator<Cell[]> {
  if (!board[from] || !Number.isSafeInteger(steps) || steps < 0 || steps >= Object.keys(board).length) return
  const path = new Set([from])
  function* walk(cell: Cell, left: number): Generator<Cell[]> {
    if (!left) {
      yield [...path]
      return
    }
    for (const next of neighbors(cell)) {
      if (!board[next] || path.has(next)) continue
      path.add(next)
      yield* walk(next, left - 1)
      path.delete(next)
    }
  }
  yield* walk(from, steps)
}

export function exactSteps(board: Board, from: Cell, steps: number): Cell[] {
  const targets = new Set<Cell>()
  for (const path of exactPaths(board, from, steps)) targets.add(path.at(-1)!)
  return [...targets]
}

export function routeBetween(board: Board, from: Cell, to: Cell, transport = false, exact?: number): Cell[] {
  if (!board[from] || !board[to]) return []
  if (exact !== undefined) {
    for (const path of exactPaths(board, from, exact)) if (path.at(-1) === to) return path
    return []
  }
  const cost = travelCosts(board, from, Infinity, transport)
  if (!cost.has(to)) return []
  // Breadth first over minimum-cost edges breaks ties by number of actual tiles.
  // Keep this separate from reachable(): its discovery order determines saved move IDs.
  const paths = new Map([[from, [from]]])
  for (const [cell, path] of paths) {
    if (cell === to) return path
    for (const next of neighbors(cell)) {
      if (paths.has(next) || !cost.has(next)) continue
      if (cost.get(next) === cost.get(cell)! + stepCost(tileAt(board, next)!, transport))
        paths.set(next, [...path, next])
    }
  }
  return []
}

function around(board: Board, cell: Cell): Tile[] {
  return neighbors(cell).map(c => tileAt(board, c)).filter((t): t is Tile => !!t)
}

function matches(adjacentTiles: readonly Tile[], { requires }: Tile) {
  if (!requires) return true
  const { color, second, kind } = requires
  return (!kind || adjacentTiles.some(t => t.kind === kind))
    && (!color || adjacentTiles.some(t => t.color === color))
    && (!second || adjacentTiles.some(t => t.color === second))
}

// "Anywhere in the park" means an empty cell at the edge of any park tile.
// Playing a focus group always keeps the normal adjacency to the hero.
function anywhere(tile: Tile, focusId?: string) {
  return focusId === undefined && (tile.kind === 'transport' || tile.kind === 'exit')
}

export function canPlace(board: Board, from: Cell, to: Cell, tileId: string, focusId?: string, persistent = false): boolean {
  const tile = tiles[tileId]
  if (!board[from] || board[to] || !tile || tile.kind === 'entrance' || tile.kind === 'focus') return false
  if (!anywhere(tile, focusId) && !adjacent(from, to)) return false
  if (tileId === 'pirates' && persistent) return false
  const nearby = around(board, to)
  if (!nearby.length || !matches(nearby, tile)) return false
  if (focusId === undefined) return true
  const focus = tiles[focusId]
  return focus?.kind === 'focus' && matches(nearby, focus)
}

export function placements(board: Board, from: Cell, tileId: string, focusId?: string, persistent = false): Cell[] {
  const tile = tiles[tileId]
  if (!tile) return []
  const origins = anywhere(tile, focusId) ? Object.keys(board) : [from]
  return [...new Set(origins.flatMap(neighbors))].filter(to => canPlace(board, from, to, tileId, focusId, persistent))
}

// Directions are equivalent when there is no space at all. In that case the
// station is legal and has exactly one continuation: an empty line of track.
export function routes(board: Board, to: Cell, length: number): Cell[][] {
  const [x, y] = to.split(',').map(Number)
  const paths = directions.map(([dx, dy]) => {
    const cells: Cell[] = []
    for (let n = 1; n <= length; n++) {
      const cell = `${x! + dx * n},${y! + dy * n}`
      if (board[cell]) break
      cells.push(cell)
    }
    return cells
  })
  const best = Math.max(...paths.map(p => p.length))
  return best ? paths.filter(p => p.length === best) : [[]]
}

export function placementPoints(board: Board, to: Cell, tileId: string, hand: readonly string[] = []): number {
  const tile = tiles[tileId]!
  const nearby = around(board, to)
  let points = tile.points
  if (tile.bonus) points += nearby.filter(t => t.color === tile.bonus).length
  if (tile.kind === 'transport' && nearby.some(t => t.kind === 'entrance')) points++
  if (tile.id === 'snacks') {
    points += hand.filter(id => id !== tileId && (tiles[id]?.kind === 'cafe' || tiles[id]?.kind === 'focus')).length
  }
  return points
}

export const markers = (board: Board, player: number): Cell[] =>
  Object.keys(board).filter(c => board[c]!.owner === player)

export function controlPoints(board: Board, player: number): number {
  let total = 0
  for (const cell of markers(board, player)) {
    const color = tileAt(board, cell)?.control
    if (color && color !== true) total += around(board, cell).filter(t => t.color === color).length
  }
  return total
}

export function planPoints(board: Board, planId: string): number {
  const plan = plans[planId]
  if (!plan) return 0
  let points = 0
  for (const cell of Object.keys(board)) {
    if (tileAt(board, cell)?.color === plan.center &&
        around(board, cell).filter(t => t.color === plan.neighbor).length >= 2) points += 2
  }
  return points
}
