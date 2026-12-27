import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boardGame, startGame, type BoardMatch, type View } from '../src/game.js'
import { tiles } from '../src/catalog.js'
import { passScreen, topbar } from '../src/screens.js'
import { table } from '../src/table.js'

const two = ['rick', 'morty']
const actor = (m: BoardMatch) => m.actorId
const view = (m: BoardMatch) => m.getView(actor(m))
const resume = (m: BoardMatch) => boardGame(m.save().advanced).restoreMatch(JSON.parse(JSON.stringify(m.save())))
function apply(match: BoardMatch, kind: string, tile?: string) {
  const v = view(match)
  const move = v.moves.find(m => m.kind === kind && (tile === undefined || tile === m.tile))
  assert.ok(move, kind)
  assert.deepEqual(match.submit(v.viewerId, move.action), { ok: true })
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
  const hidden = Object.entries(m.save().placements).filter(([, p]) => p.hidden)
  assert.equal(hidden.length, 3)
  for (const p of ['p1', 'p2']) {
    const v = copy.getView(p)
    for (const [pos, raw] of hidden) {
      assert.deepEqual(v.board[pos], { tile: 'back', hidden: true })
      assert.notEqual(m.save().cards[raw.cardId]!.definitionId, v.board[pos]!.tile)
      assert.ok(!JSON.stringify(v.history).includes('"cardId"'))
    }
  }
})

test('Нельзя изменить результаты, броски, закрытые данные и незавершённое решение через сохранение', () => {
  const m = startGame(two, true, 0)
  apply(m, 'stay')
  apply(m, 'build', 'valve')
  const snapshot = m.save()
  assert.ok(snapshot.zones.reaction!.cardIds.length)
  assert.equal(m.getView('p2').reaction, null)
  assert.equal(m.getView('p2').decision?.status, 'waiting')
  assert.ok(!('park' in snapshot))
  const copyZones = structuredClone(snapshot.zones)
  for (const patch of [
    { rng: snapshot.rng + 1 }, { pending: null }, { order: [...snapshot.order].reverse() },
    { zones: { ...copyZones, deck: { ...copyZones.deck, cardIds: [...copyZones.deck!.cardIds].reverse() } } },
    { history: [] }, { initialSeed: snapshot.initialSeed + 1 }, { commands: snapshot.commands.slice(1) },
    { positions: ['0,1', '0,0'] }, { placements: {} }, { advanced: false },
    { dice: { ...snapshot.dice, 'first:p1': { ...snapshot.dice!['first:p1'], faceIndex: 6 } } },
  ]) assert.throws(() => boardGame(true).restoreMatch({ ...snapshot, ...patch }), { code: 'invalidSnapshot' })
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
      assert.deepEqual(list, v.moves.map(m => m.action))
      const move = [...v.moves].sort((a,b) => priority(v,b) - priority(v,a))[0]!
      const html = table(v, {})
      assert.doesNotMatch(html, /undefined|NaN/)
      const request = move.action
      const copy = steps % 13 === 1 ? resume(m) : undefined
      assert.deepEqual(m.submit(v.viewerId, request), { ok: true })
      if (copy) {
        assert.deepEqual(copy.submit(v.viewerId, request), { ok: true })
        assert.deepEqual(copy.save(), m.save())
        m = copy
      }
      const s = m.save()
      const instances = Object.values(s.zones).flatMap(z => z.cardIds)
      assert.deepEqual(instances.sort(), Object.keys(s.cards).sort())
      const pool = instances.map(id => s.cards[id]!.definitionId).filter(id => Object.hasOwn(tiles, id))
      const boardIds = Object.values(s.placements).map(p => p.cardId)
      assert.deepEqual(boardIds.sort(), [...s.zones.board!.cardIds].sort())
      assert.deepEqual(pool.sort(), Object.keys(tiles).sort())
    }
    const final = resume(m)
    assert.deepEqual(m.save(), final.save())
    assert.equal(final.outcome?.kind, 'victory')
    assert.ok(view(final).result?.winners.length)
    assert.deepEqual(final.getAvailableActions('p1'), [])
  })
}

test('Старое сохранение посреди закрытого обмена восстанавливает адресата и не раскрывает чужой ответ', () => {
  // Captured at 67f360d, after Rick selected a tile, before Morty answered.
  const legacy = JSON.parse(readFileSync(new URL('./legacy-exchange.json', import.meta.url), 'utf8'))
  const m = boardGame(true).restoreMatch(legacy)
  const s = m.save()
  assert.equal(s.pending?.kind, 'joint')
  assert.deepEqual(s.turn.playerIds, ['p1'])
  assert.equal(m.actorId, 'p2')
  assert.equal(m.getView('p1').decision?.status, 'waiting')
  assert.deepEqual(m.getAvailableActions('p1'), [])
  const v = view(m)
  assert.equal(v.decision?.status, 'choose')
  assert.ok(v.moves.every(a => a.action.kind === 'choose'))
  assert.ok(!JSON.stringify(v).includes('answerId'))
  assert.deepEqual(v.players[0]!.hand, [])
  const first = s.pending?.kind === 'joint' && s.pending.requests[0]!.answerId
  assert.ok(first)
  const copy = resume(m)
  apply(m, 'passTile')
  apply(copy, 'passTile')
  assert.deepEqual(m.save(), copy.save())
  assert.ok(m.save().zones['p2:hand']!.cardIds.includes(first))
  assert.equal(m.save().cards[first]!.ownerId, 'p2')
  assert.equal(m.save().commands.at(-1)!.action.kind, 'choose')
  legacy.park.queue.find((q: { kind: string }) => q.kind === 'deliver').tile = 'valve'
  assert.throws(() => boardGame(true).restoreMatch(legacy), { code: 'invalidSnapshot' })
})
