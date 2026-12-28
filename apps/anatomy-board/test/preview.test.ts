import assert from 'node:assert/strict'
import { test } from 'node:test'
import { previewMove, remainingFlights } from '../src/preview.js'
import { Room } from '../src/room.js'
import { flights } from '../src/transitions.js'
import { lesson, lessonMove } from '../src/tutorial.js'
import { screen } from '../src/view.js'
import { act, choice, table, view } from './fixtures.js'

test('Предпросмотр доступен только действующему игроку и только для предложенного варианта', () => {
  const room = new Room(['morty', 'rick'], new Set(), false, 'rick', 10827)
  room.setPresent('morty', true)
  room.start()
  const mine = room.frame('morty').view!
  const id = lessonMove(mine, 0).id
  assert.equal(previewMove(mine, 'no-such-id'), undefined)
  assert.equal(previewMove({ ...mine, viewerId: 'p2' }, id), undefined)
  const preview = previewMove(mine, id)!
  assert.match(preview.label, /на месте/)
  assert.equal(preview.view.phase, 'move')
  assert.equal(previewMove(preview.view, id), undefined)
})

test('До подтверждения виден только выбор, после него воспроизводятся новые последствия', () => {
  const room = new Room(['morty', 'rick'], new Set(), false, 'rick', 10827)
  room.setPresent('morty', true)
  room.start()
  const steps = lesson.map(({ hero }, index) => {
    const frame = room.frame(hero)
    const before = frame.view!
    const move = lessonMove(before, index)
    const original = JSON.stringify(frame)
    const preview = previewMove(before, move.id)!
    assert.equal(JSON.stringify(frame), original)
    assert.deepEqual(preview.view.moves, [])
    assert.equal(preview.view.decision, null)
    assert.equal(preview.view.result, null)
    assert.deepEqual(preview.view.history, [])
    assert.deepEqual(preview.view.log, before.log)
    assert.deepEqual(preview.view.players.map(p => p.points), before.players.map(p => p.points))
    assert.equal(preview.view.reaction, before.reaction)
    assert.ok(room.play(hero, frame.revision, move.id))
    const after = room.frame(hero, true)
    const plan = after.flights!
    const originalPlan = structuredClone(plan)
    const rest = remainingFlights(preview, plan)
    assert.deepEqual(plan, originalPlan)
    return { ...preview, rest, before, after: after.view! }
  })

  const build = steps[1]!
  assert.equal(build.view.board['1,0']!.tile, 'diving')
  assert.ok(!build.view.players[0]!.hand.includes('diving'))
  assert.deepEqual(build.flights.map(f => f.to), ['cell:1,0'])
  assert.equal(build.view.reaction, null)
  assert.equal(build.after.reaction, 'cold')
  assert.deepEqual(build.rest.map(f => f.sprite), ['points', 'reaction'])
  assert.equal(build.rest[0]!.at, 0)
  for (const [i, pile] of [[3, 'discard'], [8, 'deck']] as const) {
    const step = steps[i]!
    assert.equal(step.flights[0]!.to, pile)
    assert.deepEqual(step.view.zones, step.after.zones)
    assert.deepEqual(step.rest, [])
  }
  const walk = steps[4]!
  assert.equal(walk.view.players[1]!.pos, '1,0')
  assert.equal(walk.flights[0]!.sprite, 'hero')
  assert.deepEqual(walk.rest, [])
  const shot = steps[5]!
  assert.deepEqual(shot.flights.map(f => f.sprite), ['shot'])
  assert.deepEqual(shot.view.roll, [])
  assert.deepEqual(shot.view.diseases, shot.before.diseases)
  assert.deepEqual(shot.after.roll, [6, 1])
  assert.ok(shot.rest.some(f => f.sprite === 'hit'))
  assert.ok(!shot.rest.some(f => f.sprite === 'shot'))
  assert.equal(shot.rest.filter(f => f.from === 'deck').length, 2)
  const draw = steps[7]!
  assert.equal(draw.backs, 3)
  assert.deepEqual(draw.view.players[0]!.hand, draw.before.players[0]!.hand)
  assert.deepEqual(draw.flights.map(f => f.to), ['back:0', 'back:1', 'back:2'])
  assert.ok(draw.flights.every(f => f.sprite === 'back' && !f.id))
  assert.deepEqual(draw.rest, [])
  assert.ok(steps.at(-1)!.after.result)
})

test('Фокус-группа летит в сброс отдельно от постройки, а очки и выбор ждут ответа', () => {
  const focus = 'focus-red-attraction'
  const m = table({ hand: ['pulse', 'carousel', focus], positions: ['1,0', '0,0'],
    board: { '1,0': { tile: 'forest', owner: 1 }, '2,1': { tile: 'lock' } } })
  const before = act(m, 'stay')
  const move = choice(m, 'build', { tile: 'pulse', focus, cell: '2,0' })
  const preview = previewMove(before, move.id)!
  assert.deepEqual(preview.view.players[0]!.hand, ['carousel'])
  assert.deepEqual(preview.view.zones, { hand: ['carousel'] })
  assert.deepEqual(preview.flights.map(f => f.to), ['cell:2,0', 'discard'])
  assert.equal(preview.view.players[0]!.points, before.players[0]!.points)
  assert.equal(preview.view.decision, null)
  assert.ok(m.submit('p1', move.action).ok)
  const after = view(m)
  assert.ok(after.decision)
  assert.deepEqual(remainingFlights(preview, flights(before, move, after)).map(f => f.sprite), ['points'])
})

test('Когда в стопке один квадрат, предварительная рубашка не скрывает перемешивание и новый добор', () => {
  const m = table({ deck: ['breeze'], discard: ['forest', 'spiral'] })
  const before = act(m, 'stay'), move = choice(m, 'draw')
  const preview = previewMove(before, move.id)!
  assert.equal(preview.backs, 1)
  assert.equal(preview.view.left, 0)
  assert.equal(preview.view.discarded, before.discarded)
  act(m, 'draw')
  const after = screen(m, before.viewerId)
  const rest = remainingFlights(preview, flights(before, move, after))
  assert.deepEqual(rest.map(f => f.from), ['discard', 'deck'])
  assert.equal(rest[0]!.at, 0)
  assert.ok(rest[1]!.at >= rest[0]!.duration)
})

test('Сдвиг переносит видимые фигуры вместе с квадратом, реакция остаётся у ведущего', () => {
  const m = table({ positions: ['1,0', '0,0'], board: { '1,0': { tile: 'breeze' } },
    diseases: { cold: '1,0' }, events: ['lose'] })
  const before = view(m), move = choice(m, 'shift', { from: '1,0', cell: '1,1' })
  const preview = previewMove(before, move.id)!
  assert.equal(preview.view.board['1,0'], undefined)
  assert.equal(preview.view.board['1,1']!.tile, 'breeze')
  assert.equal(preview.view.players[0]!.pos, '1,1')
  assert.equal(preview.view.diseases[0]!.pos, '1,1')
  assert.deepEqual(preview.flights.map(f => f.sprite), ['shift'])
  const after = act(m, 'shift', { from: '1,0', cell: '1,1' })
  assert.deepEqual(remainingFlights(preview, flights(before, move, after)).map(f => f.sprite), ['reaction'])
})

test('Предварительный перенос маркера не изменяет исходное поле', () => {
  const board = Object.fromEntries(['spleen', 'forest', 'waffles', 'grotto', 'snackBar']
    .map((tile, i) => [i + 1 + ',0', { tile, owner: 0 }]))
  const m = table({ hand: ['spiral'], board })
  act(m, 'stay')
  const before = act(m, 'build', { cell: '0,1' }), move = choice(m, 'marker', { cell: '2,0' })
  const preview = previewMove(before, move.id)!
  assert.equal(before.board['2,0']!.owner, 0)
  assert.equal(preview.view.board['2,0']!.owner, undefined)
  assert.equal(preview.view.board['0,1']!.owner, 0)
  assert.deepEqual(preview.flights.map(f => f.to), ['marker:0,1'])
  const after = act(m, 'marker', { cell: '2,0' })
  assert.deepEqual(preview.view.board, after.board)
})

test('При обмене летит только рубашка, чужая и будущая руки скрыты', () => {
  const m = table({ hand: ['clot', 'forest'], events: ['gonorrhea'] })
  act(m, 'stay')
  act(m, 'build', { cell: '1,0', tile: 'clot' })
  const before = act(m, 'accept'), move = choice(m, 'passTile')
  const preview = previewMove(before, move.id)!
  assert.deepEqual(preview.view.players.map(p => p.hand), [['forest'], []])
  assert.deepEqual(preview.flights.map(f => [f.sprite, f.id, f.to]), [['back', '', 'seat:1']])
  act(m, 'passTile')
  const after = screen(m, before.viewerId)
  assert.deepEqual(remainingFlights(preview, flights(before, move, after)), [])
})
