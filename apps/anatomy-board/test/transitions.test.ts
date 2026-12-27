import assert from 'node:assert/strict'
import { test } from 'node:test'
import { activeEffects, affectedSeats } from '../src/feedback.js'
import type { View } from '../src/game.js'
import { flights, type Flight } from '../src/transitions.js'
import { lesson, lessonMove, startLesson } from '../src/tutorial.js'

const route = ({ sprite, from, to }: Flight) => [sprite, from, to]

test('Учебная партия показывает стройку, реакцию, попадание, награду и разные места сброса', () => {
  const game = startLesson()
  const steps = lesson.map((_, i) => {
    const viewer = game.actorId
    const before = game.getView(viewer)
    const move = lessonMove(before, i)
    assert.ok(game.submit(viewer, move.action).ok)
    return flights(before, move, game.getView(viewer))
  })
  const find = (i: number, sprite: Flight['sprite']) => {
    const flight = steps[i]!.find(f => f.sprite === sprite)
    assert.ok(flight, lesson[i]!.title + ' · ' + sprite)
    return flight
  }
  assert.deepEqual(route(find(1, 'square')), ['square', 'tile:diving', 'cell:1,0'])
  assert.deepEqual(route(find(1, 'points')), ['points', 'cell:1,0', 'score:0'])
  assert.deepEqual(route(find(1, 'reaction')), ['reaction', 'reactions', 'reaction'])
  assert.deepEqual(route(find(2, 'bug')), ['bug', 'reaction', 'bug:cold'])
  assert.deepEqual(route(find(3, 'square')), ['square', 'tile:capillary', 'discard'])
  const shot = find(5, 'shot')
  assert.deepEqual(route(shot), ['shot', 'piece:rick', 'bug:cold'])
  assert.ok(find(5, 'hit').at >= shot.at + shot.duration)
  assert.deepEqual(route(find(5, 'points')), ['points', 'cell:0,0', 'score:1'])
  const reward = steps[5]!.filter(f => f.from === 'deck')
  assert.equal(reward.length, 2)
  for (const f of reward) assert.deepEqual(route(f), ['square', 'deck', 'tile:' + f.id])
  assert.deepEqual(route(find(8, 'square')), ['square', 'tile:oxygen', 'deck'])
})

const view = startLesson().getView('p1')
const move = (kind: string) => ({ id: 'm', label: '', kind })
function hand(...ids: string[]): View {
  return { ...view, players: [{ ...view.players[0]!, hand: ids, count: ids.length }, view.players[1]!] }
}

function history(...facts: View['history']) { return [...view.history, ...facts] }
const draw = (tile: string) => ({ kind: 'cardDrawn', fromZoneId: 'deck', toZoneId: 'p1:hand', tile } as const)

test('Последний квадрат покидает стопку до перемешивания, а следующая карта приходит после него', () => {
  const before = { ...hand(), left: 1, discarded: 2 }
  const after = { ...hand('diving', 'oxygen'), left: 1, discarded: 0, recycled: true,
    history: history(draw('diving'), { kind: 'deckRecycled' }, draw('oxygen')) }
  const plan = flights(before, move('draw'), after).sort((a, b) => a.at - b.at)
  assert.deepEqual(plan.map(route), [
    ['square', 'deck', 'tile:diving'], ['back', 'discard', 'deck'], ['square', 'deck', 'tile:oxygen'],
  ])
  for (const [i, f] of plan.slice(1).entries()) assert.ok(f.at >= plan[i]!.at + plan[i]!.duration)
})

test('Сброшенная фокус-группа может тут же вернуться на руку при доборе', () => {
  const focus = 'focus-red-ride'
  const board = { ...view.board, '1,1': { tile: 'spleen' } }
  const before = { ...hand('pulse', focus), board, left: 1, discarded: 0 }
  const after = { ...hand('oxygen', focus), board: { ...board, '1,0': { tile: 'pulse' } }, left: 0, recycled: true,
    history: history({ kind: 'tileBuilt', tile: 'pulse', cell: '1,0' },
      { kind: 'cardMoved', fromZoneId: 'p1:hand', toZoneId: 'discard', tile: focus },
      draw('oxygen'), { kind: 'deckRecycled' }, draw(focus)) }
  const plan = flights(before, { ...move('build'), tile: 'pulse', focus, cell: '1,0' }, after)
  assert.deepEqual(plan.filter(f => f.id === focus || f.from === 'discard').map(route), [
    ['square', 'tile:' + focus, 'discard'], ['back', 'discard', 'deck'], ['square', 'deck', 'tile:' + focus],
  ])
})

test('Закрытый путь и обмен по кругу не показывают лиц карт и не имитируют добор', () => {
  const back = { tile: 'back', hidden: true }
  const board = { ...view.board, '1,0': back, '2,0': back }
  const line = flights(view, { ...move('direction'), cell: '1,0' }, { ...view, board, history: history(
    { kind: 'cardDrawn', fromZoneId: 'deck', toZoneId: 'board', cell: '1,0' },
    { kind: 'cardDrawn', fromZoneId: 'deck', toZoneId: 'board', cell: '2,0' }) })
  assert.deepEqual(line.map(route), [['station', 'deck', 'cell:1,0'], ['station', 'deck', 'cell:2,0']])
  const pass = flights({ ...hand('oxygen'), transferTo: 1 }, { ...move('passTile'), tile: 'oxygen' },
    { ...hand('diving'), history: history({ kind: 'cardMoved', fromZoneId: 'p2:hand', toZoneId: 'p1:hand' }) })
  assert.deepEqual(pass.map(route), [['back', 'tile:oxygen', 'seat:1']])
  for (const f of [...line, ...pass]) assert.equal(f.id, '')
})

test('Реакции различают всех оставшихся героев, болезни, поле и владельца эффекта', () => {
  const players = [...view.players, { ...view.players[1]!, id: 'p3', hero: 'annie', pos: null }]
  const diseases = [{ id: 'cold', pos: '0,0' }, { id: 'ecoli', pos: '1,0' }]
  const table = { ...view, players, diseases }
  const targets = (reaction: string) => flights({ ...table, reaction }, move('accept'), table).map(f => f.to)
  assert.deepEqual(targets('sneeze'), ['seat:0', 'seat:1'])
  assert.deepEqual(targets('flee'), ['bug:cold', 'bug:ecoli'])
  assert.deepEqual(targets('loose'), ['map'])
  assert.deepEqual(targets('blur'), ['seat:0'])
  assert.deepEqual(affectedSeats(table, 'tuberculosis'), [0, 1])
  assert.deepEqual(activeEffects(table, 0).map(e => e.id), ['cold'])
  assert.deepEqual(activeEffects(table, 2), [])
})

test('Анимации воспроизводят только новые факты зрителя и пропускают чужой добор', () => {
  const before = { ...hand('oxygen'), history: history(draw('oxygen')) }
  const after = { ...hand('oxygen', 'diving'), history: [...before.history,
    { kind: 'cardDrawn', fromZoneId: 'deck', toZoneId: 'p2:hand' } as const, draw('diving')] }
  assert.deepEqual(flights(before, move('draw'), after).map(route), [['square', 'deck', 'tile:diving']])
})
