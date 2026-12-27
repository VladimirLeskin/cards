import assert from 'node:assert/strict'
import { test } from 'node:test'
import { tiles } from '../src/catalog.js'
import { feedback } from '../src/feedback.js'
import { startGame, type View } from '../src/game.js'

// Keep the same viewer for the two snapshots, even across a handoff.
function play(seed: number) {
  const game = startGame(['rick', 'morty'], true, seed)
  return (kind: string, tile?: string) => {
    const viewer = game.actorId
    const before = game.getView(viewer)
    const move = before.moves.find(m => m.kind === kind && (!tile || tile === m.tile))
    assert.ok(move, kind)
    assert.deepEqual(game.submit(viewer, move.action), { ok: true })
    const after = game.getView(viewer)
    const notice = feedback(before, move, after)
    assert.ok(notice.title.length > 0)
    assert.doesNotMatch(JSON.stringify(notice), /undefined|null/)
    if (['return', 'passTile', 'discard', 'drawExtra', 'draw'].includes(kind)) {
      for (const id of [...before.players[before.active]!.hand, ...after.players[before.active]!.hand])
        assert.ok(!JSON.stringify(notice).includes(tiles[id]!.name))
    }
    return notice
  }
}

test('Станция показывает бонус, а путь подсвечивает все закрытые клетки без названий под ними', () => {
  const step = play(0)
  step('stay')
  const built = step('build', 'station3')
  assert.match(built.detail, /\+2 ПО.*соседство/)
  const line = step('direction')
  assert.equal(line.cells[0], built.cells[1])
  assert.equal(line.cells.length, 4)
  assert.equal(line.detail, 'Нейротрамвай · 3 квадрата')
  assert.deepEqual(line.seats, [0])
})

test('Добор и возврат Морти, затем обмен по кругу не раскрывают закрытые квадраты', () => {
  const morty = play(3)
  morty('stay')
  assert.match(morty('drawExtra').title, /Морти берёт 3 квадрата/)
  assert.match(morty('return').title, /под стопку/)
  const exchange = play(2)
  exchange('stay')
  exchange('build', 'clot')
  assert.match(exchange('accept').detail, /Обмен/)
  const first = exchange('passTile'), last = exchange('passTile')
  assert.deepEqual(first.seats, [0, 1])
  assert.deepEqual(last.seats, [1, 0])
  assert.equal(first.detail, 'Рик → Морти')
  assert.equal(last.detail, 'Морти → Рик')
})

test('Провокатор, фактический двойной штраф и пропуск отталкивания после промаха', () => {
  const reaction = play(94)
  reaction('stay')
  assert.match(reaction('build', 'fiesta').detail, /Реакция организма/)
  const penalty = reaction('decline')
  assert.match(penalty.title, /Икота/)
  assert.match(penalty.detail, /−2 ПО/)
  assert.deepEqual(penalty.seats, [1])
  const attack = play(1)
  attack('stay')
  attack('build', 'bile')
  assert.match(attack('accept').title, /Насморк/)
  assert.match(attack('discard').detail, /Болезнь на клетке/)
  attack('stay')
  const miss = attack('shoot')
  assert.match(miss.title, /Промах/)
  assert.match(miss.detail, /Бросок 3.*оттолкнуть/)
  assert.match(attack('skip').detail, /Реакция организма/)
})

const view = startGame(['rick', 'morty'], true, 0).getView('p1')
const hidden = 'Не показывать'
const command = (kind: string, fields: Partial<View['moves'][number]> = {}) => ({ kind, label: hidden, id: 'm', ...fields })
const [rick, morty] = [view.players[0]!, view.players[1]!]

function history(...facts: View['history']) { return [...view.history, ...facts] }
const points = (playerId: string, before: number, after: number) =>
  ({ kind: 'resourceChanged', playerId, resourceId: 'points', before, after } as const)

test('Результат выстрела учитывает фактическую награду, а устранение по реакции игнорирует прошлые кубики', () => {
  const before = { ...view, players: [{ ...rick, hero: 'poncho', name: 'Пончо' }, morty],
    diseases: [{ id: 'cold', pos: '1,0' }], log: [hidden], prompt: hidden }
  const after = { ...before, active: 1, players: [{ ...before.players[0]!, points: 2, count: rick.count + 2 }, morty],
    diseases: [], roll: [2, 6, 1], history: history(points('p1', 0, 2),
      { kind: 'cardDrawn', fromZoneId: 'deck', toZoneId: 'p1:hand', tile: 'diving' },
      { kind: 'cardDrawn', fromZoneId: 'deck', toZoneId: 'p1:hand', tile: 'oxygen' }) }
  const target = { cell: '1,0', disease: 'cold' }
  const hit = feedback(before, command('shoot', target), after)
  assert.match(hit.title, /Попадание.*Насморк/)
  assert.match(hit.detail, /\+2 ПО.*2, 6, 1.*Пончо.*\+2 квадрата/)
  assert.deepEqual(hit.cells, ['0,0', '1,0'])
  const extra = feedback(before, command('kill', target), after)
  assert.doesNotMatch(JSON.stringify(extra), /Бросок|Не показывать/)
})

test('Сдвиг, смыв и движение по закрытому пути показывают только публичную сторону', () => {
  const before = { ...view, board: { ...view.board, '1,0': { tile: 'snacks', hidden: true }, '2,0': { tile: 'dam' } } }
  const wash = feedback({ ...before, washFrom: '2,0' }, command('wash', { cell: '1,0' }), view)
  assert.deepEqual(wash.cells, ['2,0', '1,0'])
  const slide = feedback(before, command('slide', { from: '1,0', cell: '1,1' }), view)
  assert.deepEqual(slide.cells, ['1,0', '1,1'])
  const step = feedback({ ...before, exactSteps: 3 }, command('step', { cell: '1,0' }),
    { ...before, players: [rick, { ...morty, pos: '1,0' }] })
  assert.deepEqual(step.seats, [0, 1])
  assert.match(step.title, /Морти → Путь/)
  assert.doesNotMatch(JSON.stringify([wash, slide, step]), /Закусочки|snacks|Не показывать/)
})

test('Фокус-группа, перенос маркера и штраф владельца при сдвиге горки', () => {
  const cell = '1,0'
  const build = feedback(view, command('build', { tile: 'spleen', cell, focus: 'focus-red-cafe' }),
    { ...view, board: { ...view.board, [cell]: { tile: 'spleen', owner: 0 } },
      players: [{ ...rick, points: 3, count: 1 }, morty], history: history(points('p1', 0, 3)) })
  assert.match(build.detail, /\+3 ПО.*Фокус-группа \+2.*Маркер/)
  assert.doesNotMatch(build.detail, /квадрат/)
  const board = { ...view.board, [cell]: { tile: 'spleen' }, '2,0': { tile: 'pirates', owner: 1 } }
  const marker = feedback({ ...view, board, markerTo: cell }, command('marker', { cell: '2,0' }), view)
  assert.deepEqual(marker.cells, ['2,0', cell])
  const shift = feedback({ ...view, board, players: [rick, { ...morty, points: 2 }] },
    command('shift', { from: '2,0', cell: '3,0' }), { ...view, players: [rick, { ...morty, points: 1 }], history: history(points('p2', 2, 1)) })
  assert.match(shift.detail, /Морти −1 ПО/)
  assert.deepEqual(shift.seats, [0, 1])
})
