import assert from 'node:assert/strict'
import { test } from 'node:test'
import { heroes, plans, reactions, tiles } from '../src/catalog.js'
import {
  adjacent, canPlace, connected, controlPoints, entrance, exactSteps, markers, neighbors, placementPoints,
  placements, planPoints, reachable, routeBetween, routes, tileAt, type Board,
} from '../src/geometry.js'

test('Состав коробки и пометки авторских карт', () => {
  for (const deck of [tiles, reactions, heroes, plans]) {
    for (const [id, item] of Object.entries(deck)) {
      assert.equal(item.id, id)
      assert.equal(typeof item.variant, 'boolean')
      assert.ok(item.text.trim())
    }
  }
  assert.equal(Object.keys(heroes).length, 6)
  assert.equal(Object.keys(plans).length, 6)
  assert.equal(Object.keys(tiles).length, 55)
  assert.equal(Object.values(tiles).filter(t => t.kind === 'entrance').length, 1)
  const focus = Object.values(tiles).filter(t => t.kind === 'focus')
  assert.equal(focus.length, 9)
  assert.equal(new Set(focus.map(t => JSON.stringify(t.requires))).size, 9)
  assert.equal(tiles['focus-blue-attraction']!.reward, 'points')
  assert.equal(Object.keys(reactions).length, 24)
  assert.equal(Object.values(reactions).filter(r => r.kind === 'heart').length, 2)
  assert.equal(Object.values(reactions).filter(r => r.kind === 'disease').length, 6)
  assert.equal(heroes.scout!.variant, true)
  assert.equal(heroes.morty!.variant, false)
  assert.equal(tiles.carousel!.variant, false)
})

test('Учитываются только общие стороны. После сдвига входа маршрут строится от его новой позиции', () => {
  const b: Board = {
    '-1,-1': { tile: 'entrance' }, '0,-1': { tile: 'valve' }, '0,0': { tile: 'spleen' },
    '1,1': { tile: 'loop' }, '1,2': { tile: 'lock' },
  }
  assert.equal(entrance(b), '-1,-1')
  assert.equal(adjacent('0,0', '1,1'), false)
  assert.deepEqual(new Set(neighbors('-1,-1')), new Set(['-1,-2', '-1,0', '-2,-1', '0,-1']))
  assert.deepEqual(new Set(connected(b)), new Set(['-1,-1', '0,-1', '0,0']))
  assert.throws(() => entrance({ '0,0': { tile: 'station0' } }))
})

test('Переход на станцию и весь закрытый путь бесплатны только для движения героя', () => {
  const b: Board = {
    '0,0': { tile: 'entrance' }, '1,0': { tile: 'spleen' }, '2,0': { tile: 'station0' },
    '2,1': { tile: 'exit0', hidden: true }, '2,2': { tile: 'focus-red-cafe', hidden: true },
    '1,2': { tile: 'carousel' }, '0,2': { tile: 'oxygen' },
  }
  assert.equal(tileAt(b, '2,1')?.kind, 'transport')
  assert.equal(tileAt(b, '2,2')?.color, 'yellow')
  assert.equal(tileAt(b, '2,1')?.id, 'track')
  assert.deepEqual(reachable(b, '0,0', 0), ['0,0'])
  assert.deepEqual(reachable(b, '0,0', 1, true), ['0,0', '1,0', '2,0', '2,1', '2,2'])
  assert.ok(reachable(b, '0,0', 2, true).includes('1,2'))
  assert.ok(!reachable(b, '0,0', 2, true).includes('0,2'))
  assert.ok(reachable(b, '0,0', 3).includes('2,1')) // выстрел за угол
  assert.ok(!reachable(b, '0,0', 3).includes('2,2'))
  assert.ok(!reachable(b, '0,0', 3).includes('0,2')) // через пустую клетку нельзя
})

test('Бесплатный объезд может улучшить уже посещённую клетку. Кольцо не даёт бесконечного хода', () => {
  const b: Board = {
    '0,0': { tile: 'entrance' }, '1,0': { tile: 'pulse' }, '2,0': { tile: 'snacks' },
    '0,1': { tile: 'station0' }, '1,1': { tile: 'oxygen', hidden: true }, '2,1': { tile: 'station2' },
    '3,0': { tile: 'carousel' }, '1,2': { tile: 'station3' }, '2,2': { tile: 'station4' },
  }
  assert.ok(reachable(b, '0,0', 2, true).includes('3,0'))
  assert.equal(reachable(b, '1,1', 0, true).length, 5)
})

test('Чихание требует ровно трёх шагов без повторов и скидок транспорта', () => {
  const b: Board = { '0,0': { tile: 'entrance' }, '1,0': { tile: 'station0' }, '1,1': { tile: 'station1' } }
  assert.deepEqual(exactSteps(b, '0,0', 3), [])
  b['0,1'] = { tile: 'station2' }
  assert.deepEqual(new Set(exactSteps(b, '0,0', 3)), new Set(['0,1', '1,0']))
})

test('Маршрут включает обе крайние клетки и не пересекает пустоты по диагонали', () => {
  const b: Board = {
    '-1,0': { tile: 'entrance' }, '0,0': { tile: 'pulse' }, '1,1': { tile: 'station0' },
  }
  assert.deepEqual(routeBetween(b, '-1,0', '0,0'), ['-1,0', '0,0'])
  assert.deepEqual(routeBetween(b, '-1,0', '-1,0'), ['-1,0'])
  assert.deepEqual(routeBetween(b, '0,0', '1,1', true), [])
  assert.deepEqual(routeBetween(b, '0,0', '1,0'), [])
  assert.deepEqual(routeBetween(b, '1,0', '0,0'), [])
})

test('Анимация выбирает самый дешёвый путь, затем самый короткий, не меняя порядок ходов', () => {
  const b: Board = {
    '0,0': { tile: 'entrance' }, '1,0': { tile: 'pulse' }, '2,0': { tile: 'snacks' },
    '0,1': { tile: 'station0' }, '1,1': { tile: 'oxygen', hidden: true }, '2,1': { tile: 'station2' },
    '3,0': { tile: 'carousel' }, '1,2': { tile: 'station3' }, '2,2': { tile: 'station4' },
  }
  const direct = ['0,0', '1,0', '2,0', '3,0']
  assert.deepEqual(routeBetween(b, '0,0', '3,0'), direct)
  assert.deepEqual(routeBetween(b, '0,0', '3,0', true), ['0,0', '0,1', '1,1', '2,1', '2,0', '3,0'])
  assert.deepEqual(reachable(b, '0,0', 2, true), ['0,0', '1,0', '0,1', '2,0', '1,1', '2,1', '1,2', '2,2', '3,0'])
  // Both routes now cost two movement points, even though the detour has two extra steps.
  b['1,0'] = { tile: 'station1' }
  assert.deepEqual(routeBetween(b, '0,0', '3,0', true), direct)
})

test('Для Чихания маршрут обходит угол вместо короткого пути и не возвращается в посещённую клетку', () => {
  const b: Board = {
    '0,0': { tile: 'entrance' }, '1,0': { tile: 'station0' },
    '0,1': { tile: 'station1' }, '1,1': { tile: 'back', hidden: true },
  }
  assert.deepEqual(exactSteps(b, '0,0', 3), ['0,1', '1,0'])
  assert.deepEqual(routeBetween(b, '0,0', '1,0', true, 3), ['0,0', '0,1', '1,1', '1,0'])
  assert.deepEqual(routeBetween(b, '0,0', '0,0', false, 0), ['0,0'])
  assert.deepEqual(routeBetween(b, '0,0', '0,0', true, 2), [])
  assert.deepEqual(routeBetween(b, '0,0', '1,1', false, 3), [])
  delete b['1,1']
  assert.deepEqual(routeBetween(b, '0,0', '1,0', false, 3), [])
})

test('Сосочная карусель допускает двух разных соседей или один подходящий квадрат', () => {
  const b: Board = { '0,0': { tile: 'entrance' }, '2,0': { tile: 'forest' }, '1,1': { tile: 'fiesta' } }
  assert.ok(canPlace(b, '0,0', '1,0', 'carousel'))
  assert.ok(!canPlace(b, '0,0', '0,1', 'carousel'))
  delete b['1,1']
  assert.ok(!canPlace(b, '0,0', '1,0', 'carousel'))
  b['2,0'] = { tile: 'dam' }
  assert.ok(canPlace(b, '0,0', '1,0', 'carousel'))
  assert.ok(!canPlace(b, '0,0', '2,0', 'exit0'))
  assert.ok(!canPlace(b, '0,0', '1,1', 'lock'))
  assert.ok(!canPlace(b, '0,0', '1,0', 'entrance'))
  assert.ok(!canPlace(b, '0,0', '1,0', 'pirates', undefined, true))
  assert.ok(canPlace(b, '0,0', '1,0', 'pirates'))
})

test('Станция и выход доступны на всей границе парка, но через фокус-группу только у героя', () => {
  const b: Board = { '0,0': { tile: 'entrance' }, '1,0': { tile: 'forest' }, '0,1': { tile: 'oxygen' } }
  for (const id of ['exit0', 'station0']) {
    const cells = placements(b, '0,0', id)
    assert.deepEqual(new Set(cells), new Set(['0,-1', '-1,0', '1,-1', '2,0', '1,1', '0,2', '-1,1']))
    assert.equal(cells.length, 7)
    assert.ok(!canPlace(b, '0,0', '2,2', id))
    assert.ok(!canPlace(b, '0,0', '1,1', id, 'focus-blue-attraction'))
    assert.ok(canPlace(b, '1,0', '1,1', id, 'focus-blue-attraction'))
  }
  assert.deepEqual(placements(b, '0,0', 'pulse'), ['0,-1', '-1,0'])
})

test('Фокус-группа требует соседей у места стройки и не отменяет требования самого квадрата', () => {
  const b: Board = { '0,0': { tile: 'lock' }, '1,1': { tile: 'breeze' } }
  const focus = 'focus-blue-attraction'
  assert.ok(!canPlace(b, '0,0', '1,0', focus))
  assert.ok(canPlace(b, '0,0', '1,0', 'exit0', focus))
  assert.ok(!canPlace(b, '0,0', '1,0', 'carousel', focus))
  assert.ok(!canPlace(b, '0,0', '1,0', 'exit0', 'pulse'))
  b['1,1'] = { tile: 'breeze', hidden: true }
  assert.ok(!canPlace(b, '0,0', '1,0', 'exit0', focus))
})

test('Транспорт прокладывается по прямой, останавливается перед препятствием и выбирает самые длинные линии', () => {
  const b: Board = { '0,-1': { tile: 'entrance' }, '2,0': { tile: 'spleen' } }
  assert.deepEqual(routes(b, '0,0', 2), [['0,1', '0,2'], ['-1,0', '-2,0']])
  b['0,1'] = { tile: 'fiesta' }
  b['-2,0'] = { tile: 'breeze' }
  assert.deepEqual(routes(b, '0,0', 3), [['1,0'], ['-1,0']])
  b['-1,0'] = { tile: 'pulse' }
  b['1,0'] = { tile: 'lock' }
  assert.deepEqual(routes(b, '0,0', 3), [[]])
})

test('Разовые награды, маркеры и план застройки считаются независимо', () => {
  const b: Board = {
    '0,0': { tile: 'entrance' }, '1,0': { tile: 'spleen', owner: 0 }, '2,0': { tile: 'breeze' },
    '1,1': { tile: 'oxygen' }, '1,-1': { tile: 'soda', hidden: true }, '2,1': { tile: 'pirates', owner: 1 },
  }
  assert.equal(placementPoints(b, '0,-1', 'station0'), 2)
  assert.equal(placementPoints(b, '3,0', 'station0'), 1)
  assert.equal(placementPoints(b, '0,1', 'snacks', ['snacks', 'fiesta', 'focus-blue-cafe', 'loop']), 2)
  assert.deepEqual(markers(b, 0), ['1,0'])
  assert.equal(controlPoints(b, 0), 2)
  assert.equal(controlPoints(b, 1), 0)
  delete b['1,0']!.owner
  assert.equal(controlPoints(b, 0), 0)
})

test('Пример плана со страницы 10. Четыре соседа не удваивают центр, общий сосед работает для двух центров', () => {
  const b: Board = {
    '0,0': { tile: 'fiesta' }, '1,0': { tile: 'pulse' }, '0,1': { tile: 'spleen' },
    '0,2': { tile: 'dam' }, '1,2': { tile: 'lock' }, '-1,2': { tile: 'krill' }, '0,3': { tile: 'berry' },
  }
  assert.equal(planPoints(b, 'brown-red'), 4)
  assert.equal(placementPoints(b, '0,1', 'krill'), 2)
  b['0,1']!.hidden = true
  assert.equal(planPoints(b, 'brown-red'), 2)
})
