import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boardGame, startGame, type BoardMatch, type View } from '../src/game.js'
import { tiles } from '../src/catalog.js'
import { passScreen, topbar } from '../src/screens.js'
import { table } from '../src/table.js'

const two = ['rick', 'morty']
const actor = (m: BoardMatch) => m.save().turn.playerIds[0]!
const view = (m: BoardMatch) => m.getView(actor(m))
const resume = (m: BoardMatch) => boardGame(m.save().park.advanced).restoreMatch(JSON.parse(JSON.stringify(m.save())))
function apply(match: BoardMatch, kind: string, tile?: string) {
  const v = view(match)
  const move = v.moves.find(m => m.kind === kind && (tile === undefined || tile === m.tile))
  assert.ok(move, kind)
  assert.deepEqual(match.submit(v.viewerId, { kind: 'move', id: move.id }), { ok: true })
}

test('Варианты ходов, планы и руки закрыты от соперника. Передача устройства убирает приватную разметку', () => {
  const m = startGame(two, true, 0)
  const mine = view(m), theirs = m.getView('p2')
  assert.equal(mine.viewerId, 'p1')
  assert.equal(mine.players[0]!.hand.length, 3)
  assert.ok(mine.players[0]!.plan)
  assert.equal(theirs.players[0]!.plan, undefined)
  assert.deepEqual(theirs.players[0]!.hand, [])
  assert.equal(theirs.players[0]!.count, 3)
  assert.deepEqual(theirs.moves, [])
  assert.deepEqual(m.getAvailableActions('p2'), [])
  assert.ok(!('deck' in mine) && !('reactions' in mine) && !('rng' in mine) && !('queue' in mine))
  const covered = topbar(true, false) + passScreen(mine)
  assert.doesNotMatch(covered, /data-tile|data-move|data-ui="plan"|data-ui="log"/)
  for (const id of mine.players[0]!.hand) assert.ok(!covered.includes(tiles[id]!.name))
  const command = m.getAvailableActions('p1')[0]!
  assert.deepEqual(m.submit('p2', command), { ok: false, code: 'invalidAction' })
  apply(m, 'stay')
  assert.deepEqual(m.submit('p1', command), { ok: false, code: 'invalidAction' })
  assert.equal(view(m).phase, 'action')
})

test('Закрытые станции остаются анонимными для обеих сторон после выбора направления и загрузки', () => {
  const m = startGame(two, true, 0)
  apply(m, 'stay')
  apply(m, 'build', 'station3')
  assert.equal(view(m).moves[0]!.kind, 'direction')
  const copy = resume(m)
  apply(m, 'direction')
  apply(copy, 'direction')
  assert.deepEqual(m.save(), copy.save())
  const hidden = Object.entries(m.save().park.board).filter(([, p]) => p.hidden)
  assert.equal(hidden.length, 3)
  for (const p of ['p1', 'p2']) {
    const v = copy.getView(p)
    for (const [pos, raw] of hidden) {
      assert.deepEqual(v.board[pos], { tile: 'back', hidden: true })
      assert.notEqual(raw.tile, v.board[pos]!.tile)
    }
  }
})

test('Нельзя изменить результаты, броски, закрытые данные и незавершённое решение через сохранение', () => {
  const m = startGame(two, true, 0)
  apply(m, 'stay')
  apply(m, 'build', 'valve')
  const snapshot = m.save()
  const { park } = snapshot
  assert.ok(park.reaction)
  assert.equal(m.getView('p2').reaction, null)
  for (const patch of [
    { rng: park.rng + 1 }, { reaction: 'heart1' }, { queue: [] }, { players: [...park.players].reverse() },
    { deck: [...park.deck].reverse() }, { log: ['Чужая запись'] }, { active: 1 }, { advanced: false },
  ]) assert.throws(() => boardGame(true).restoreMatch({ ...snapshot, park: { ...park, ...patch } }), { code: 'invalidSnapshot' })
  assert.throws(() => boardGame(true).restoreMatch({ ...snapshot, history: [] }), { code: 'invalidSnapshot' })
  assert.throws(() => boardGame(false).restoreMatch(snapshot), { code: 'invalidSnapshot' })
  assert.throws(() => startGame(['rick', 'rick'], true, 12), { code: 'invalidOptions' })
  const copy = resume(m)
  apply(m, 'accept')
  apply(copy, 'accept')
  assert.deepEqual(m.save(), copy.save())
})

function priority(v: View, m: View['moves'][number]) {
  if (m.kind === 'shift' && v.turn.number % 3 && Object.keys(v.board).length > 2) return 8
  if (m.kind === 'shoot' || m.focus) return 7
  if (m.kind === 'build') return tiles[m.tile!]!.reaction ? 6 : 5
  if (m.kind === 'walk' && v.turn.number % 2 === 0) return 4
  if (m.kind === 'stay' || m.kind === 'draw') return 3
  return 1
}

for (const advanced of [false, true]) {
  test('Полная партия через публичный API с восстановлением и проверкой отображения · ' + (advanced ? 'планы' : 'базовая'), () => {
    let m = startGame(advanced ? ['bloom', 'poncho', 'scout', 'annie'] : two, advanced, advanced ? 746 : 583)
    let steps = 0
    while (!m.outcome) {
      assert.ok(++steps < 400)
      const v = view(m), list = m.getAvailableActions(v.viewerId)
      assert.ok(list.length)
      assert.deepEqual(list.map(a => a.kind === 'move' && a.id), v.moves.map(a => a.id))
      const move = [...v.moves].sort((a,b) => priority(v,b) - priority(v,a))[0]!
      const html = table(v, {})
      assert.doesNotMatch(html, /undefined|NaN/)
      const request = { kind: 'move' as const, id: move.id }
      const copy = steps % 13 === 1 ? resume(m) : undefined
      assert.deepEqual(m.submit(v.viewerId, request), { ok: true })
      if (copy) {
        assert.deepEqual(copy.submit(v.viewerId, request), { ok: true })
        assert.deepEqual(copy.save(), m.save())
        m = copy
      }
      const s = m.save().park
      const pool = [...s.deck, ...s.discard, ...s.washed, ...s.players.flatMap(p => p.hand),
        ...Object.values(s.board).map(p => p.tile), ...s.queue.flatMap(task => task.kind === 'deliver' ? [task.tile] : [])]
      assert.deepEqual(pool.sort(), Object.keys(tiles).sort())
    }
    const final = resume(m)
    assert.deepEqual(m.save(), final.save())
    assert.equal(final.outcome?.kind, 'victory')
    assert.ok(view(final).result?.winners.length)
    assert.deepEqual(final.getAvailableActions('p1'), [])
  })
}
