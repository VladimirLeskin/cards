import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lessonAt } from '../src/coach.js'
import { boardGame, type BoardMatch } from '../src/game.js'
import { lesson, lessonMove, startLesson } from '../src/tutorial.js'

const view = (m: BoardMatch) => m.getView(m.actorId)

function step(m: BoardMatch, index: number) {
  const v = view(m)
  const move = lessonMove(v, index)
  assert.equal(lessonMove({ ...v, moves: [...v.moves].reverse() }, index), move)
  assert.deepEqual(m.getAvailableActions(v.viewerId), v.moves.map(m => m.action))
  assert.deepEqual(m.submit(v.viewerId, move.action), { ok: true }, lesson[index]!.title)
  return view(m)
}

test('Обучение идёт обычными ходами до победы Морти по числу квадратов на руке', () => {
  let m = startLesson()
  assert.equal(lesson.length, 15)
  for (let i = 0; i < lesson.length; i++) {
    assert.equal(m.outcome, null)
    m = boardGame(false).restoreMatch(JSON.parse(JSON.stringify(m.save())))
    if (i === 3 || i === 8) {
      // The Back button rebuilds the exact pause, including the pending decision.
      assert.deepEqual(lessonAt(i).save(), m.save())
      assert.ok(m.getAvailableActions(m.actorId).every(a => a.kind === 'choose'))
    }
    const v = step(m, i)
    if (i === 1) {
      assert.equal(v.board['1,0']!.tile, 'diving')
      assert.equal(v.players[0]!.points, 2)
      assert.equal(v.reaction, 'cold')
    }
    if (i === 2) {
      assert.deepEqual(v.diseases, [{ id: 'cold', pos: '0,0' }])
      assert.equal(v.phase, 'start')
    }
    if (i === 3) assert.equal(v.players[1]!.count, 2)
    if (i === 5) {
      assert.deepEqual(v.roll, [6, 1])
      assert.deepEqual(v.diseases, [])
      assert.equal(v.players[1]!.count, 4)
      assert.equal(v.players[1]!.points, 1)
    }
    if (i === 7) {
      assert.equal(v.players[0]!.count, 5)
      assert.equal(v.moves.filter(a => a.kind === 'return').length, 3)
    }
    if (i === 8) assert.equal(v.players[0]!.count, 4)
    if (i === 10) assert.equal(v.board['1,1']!.tile, 'exit5')
    if (i === 12) assert.equal(v.players[0]!.pos, null)
  }
  const final = view(m)
  assert.deepEqual(final.players.map(p => p.pos), [null, null])
  assert.deepEqual(final.result?.scores.map(s => [s.total, s.exit, s.markers, s.hand]), [[5, 3, 0, 4], [5, 3, 0, 3]])
  assert.deepEqual(m.outcome, { kind: 'victory', reason: 'escaped', winnerIds: ['p1'] })
  assert.deepEqual(final.moves, [])
  assert.throws(() => lessonMove(final, lesson.length), /Сценарий обучения/)
})

test('Повтор урока создаёт отдельную партию, а неверный шаг не подменяется другим ходом', () => {
  const first = startLesson(), second = startLesson()
  const start = first.save()
  assert.throws(() => lessonMove(first.getView('p2'), 0), /Сценарий обучения/)
  assert.throws(() => lessonMove(view(first), 9), /Сценарий обучения/)
  const v = step(first, 0)
  const otherCells = v.moves.filter(m => m.cell !== '1,0')
  assert.ok(otherCells.some(m => m.tile === 'diving'))
  assert.throws(() => lessonMove({ ...v, moves: otherCells }, 1), /Сценарий обучения/)
  assert.deepEqual(second.save(), start)
  step(second, 0)
  assert.deepEqual(first.save(), second.save())
})
