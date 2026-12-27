import assert from 'node:assert/strict'
import { test } from 'node:test'
import { heroes } from '../src/catalog.js'
import { markers, tileAt, type Board } from '../src/geometry.js'
import { game } from '../src/engine.js'
import { actor, read, type ParkState } from '../src/model.js'
import { score } from '../src/rules.js'
import { act, choice, nextDraw, openReaction, resume, start, table, view, zone } from './fixtures.js'

test('Состав, стартовые квадраты, закрытые планы, первый ход и порядок двух инфарктов', () => {
  for (let seed = 0; seed < 32; seed++) {
    const seats = Object.keys(heroes).slice(0, 2 + seed % 3)
    const advanced = !!(seed % 2), m = start(seats, advanced, seed)
    const s = m.save(), v = view(m)
    assert.deepEqual(start(seats, advanced, seed).save(), s)
    assert.equal(v.initiative[v.owner], Math.max(...v.initiative))
    assert.equal(v.initiative.filter(x => x === v.initiative[v.owner]).length, 1)
    assert.equal(v.players.every(p => p.pos === '0,0' && p.count === 3), true)
    assert.equal(new Set(s.order.flatMap(p => zone(m, p + ':plan'))).size, advanced ? seats.length : 0)
    assert.equal(zone(m, 'deck').length, 54 - 3 * seats.length)
    const reactions = zone(m, 'reactions')
    assert.equal(new Set(reactions).size, 24)
    assert.ok(reactions.indexOf('heart1') < 13)
    assert.ok(reactions.indexOf('heart1') > reactions.indexOf('heart2'))
    assert.deepEqual(Object.values(s.zones).flatMap(z => z.cardIds).sort(), Object.keys(s.cards).sort())
    assert.ok(s.history.filter(f => f.kind === 'diceRolled').length >= seats.length)
  }
  for (const seats of [['rick'], ['rick', 'rick'], ['rick', 'absent'], Object.keys(heroes).slice(0, 5)])
    assert.throws(() => start(seats), { code: 'invalidOptions' })
})

test('Раздача из старой партии сохраняется и при разнице между алгоритмами перемешивания', () => {
  // A scaled index gives another deal for this seed. The board used equal-width buckets.
  const m = start(['morty', 'rick'], false, 209858)
  assert.deepEqual(zone(m, 'p1:hand'), ['grill', 'capillary', 'diving'])
  assert.deepEqual(zone(m, 'p2:hand'), ['station4', 'exit0', 'exit2'])
  assert.equal(zone(m, 'deck')[7], 'rapids')
  assert.deepEqual(view(m).initiative, [2, 4])
  assert.equal(m.save().rng, 2419455418)
})

test('Одинаковые ходы воспроизводимы, подменённая цель и повторный запрос не меняют состояние', () => {
  const m = table(), copy = resume(m)
  const before = m.save()
  const { action } = choice(m, 'stay')
  assert.deepEqual(m.submit('p1', action), { ok: true })
  assert.deepEqual(copy.save(), before)
  assert.deepEqual(copy.submit('p1', action), { ok: true })
  const after = m.save()
  assert.deepEqual(after, copy.save())
  assert.deepEqual(m.submit('p1', action), { ok: false, code: 'invalidAction' })
  const build = choice(m, 'build').action
  const forged = { ...build, cell: '300,300' }
  assert.deepEqual(m.submit('p1', forged), { ok: false, code: 'invalidAction' })
  assert.deepEqual(m.save(), after)
})

test('Сдвиг переносит фигуры вместе с клеткой. Отрезанные герои возвращаются лишь в конце хода', () => {
  const m = table({ board: { '1,0': { tile: 'breeze' } }, positions: ['1,0', '1,0'],
    diseases: { cold: '1,0' }, events: ['luck'] })
  const reaction = act(m, 'shift', { from: '1,0', cell: '2,0' })
  assert.deepEqual(reaction.players.map(p => p.pos), ['2,0', '2,0'])
  assert.equal(act(m, 'accept').stats.dice, 3)
  const other = resume(m)
  const next = act(m, 'build', { tile: 'pulse', cell: '3,0' })
  assert.equal(next.players[0]!.points, 2)
  assert.deepEqual(next.players.map(p => p.pos), ['0,0', '0,0'])
  assert.equal(next.diseases[0]!.pos, '2,0')
  assert.equal(nextDraw(m).stats.dice, 3)
  assert.deepEqual(nextDraw(m).effects, [])
  const linked = act(other, 'build', { tile: 'pulse', cell: '1,0' })
  assert.deepEqual(linked.players.map(p => p.pos), ['2,0', '2,0'])
})

test('Станция на краю парка открывает только самые длинные прямые пути и расходует ровно нужные квадраты', () => {
  const m = table({ hero: 'scout', hand: ['station1'], board: { '1,0': { tile: 'breeze' }, '2,2': { tile: 'spleen' } } })
  const before = m.save(), cardId = before.zones['p1:hand']!.cardIds[0]!
  act(m, 'stay')
  const route = act(m, 'build', { cell: '2,0' })
  assert.equal(route.players[0]!.points, 2)
  assert.deepEqual(route.moves.map(m => m.cell).sort(), ['2,-1', '3,0'])
  const built = m.save()
  assert.equal(built.placements['2,0']!.cardId, cardId)
  assert.ok(built.zones.board!.cardIds.includes(cardId))
  assert.equal(built.players.p1!.resources.points, 2)
  assert.ok(built.history.some(f => f.kind === 'tileBuilt' && f.cardId === cardId))
  assert.equal(built.pending?.kind, 'single')
  const next = act(m, 'direction', { cell: '3,0' })
  assert.equal(next.left, before.zones.deck!.cardIds.length - 3)
  for (const c of ['3,0', '4,0', '5,0']) {
    assert.equal(next.board[c]!.hidden, true)
    assert.equal(tileAt(next.board, c)?.kind, 'transport')
  }
  assert.ok(next.moves.some(m => m.kind === 'walk' && m.cell === '5,0'))
  assert.ok(next.moves.filter(m => m.kind === 'shift').every(m => m.from === '1,0'))
})

test('У фокус-группы и стройки разные требования. Награда позволяет перехватить маркер под героем', () => {
  const focus = 'focus-red-attraction'
  const hand = ['pulse', 'carousel', focus], positions = ['1,0', '0,0']
  const board = { '1,0': { tile: 'forest', owner: 1 } }
  const noRed = act(table({ hand, positions, board }), 'stay')
  assert.equal(noRed.moves.some(m => m.focus), false)
  const m = table({ hand, positions, board: { ...board, '2,1': { tile: 'lock' } } })
  assert.equal(act(m, 'stay').moves.some(m => m.tile === 'carousel'), false)
  act(m, 'build', { tile: 'pulse', focus, cell: '2,0' })
  assert.deepEqual(zone(m, 'discard'), [focus])
  assert.deepEqual(zone(m, 'p1:hand'), ['carousel'])
  assert.equal(act(resume(m), 'accept').board['1,0']!.owner, 0)
  assert.equal(act(m, 'decline').players[0]!.count, 2)
})

test('Шестой маркер переносится с выбранной клетки. Показанное кафе остаётся в руке', () => {
  const board: Board = {}
  for (const [i, tile] of ['spleen','forest','waffles','grotto','snackBar'].entries())
    board[i + 1 + ',0'] = { tile, owner: 0 }
  const m = table({ hand: ['spiral'], board })
  act(m, 'stay')
  const pending = act(m, 'build', { cell: '0,1' })
  assert.equal(pending.moves.length, 5)
  const next = act(m, 'marker', { cell: '2,0' })
  assert.equal(next.board['2,0']!.owner, undefined)
  assert.equal(next.board['0,1']!.owner, 0)
  assert.equal(markers(next.board, 0).length, 5)
  const food = table({ hand: ['snacks', 'berry', 'breeze'] })
  act(food, 'stay')
  act(food, 'build', { tile: 'snacks' })
  const shown = act(food, 'reveal', { tile: 'berry' })
  assert.equal(shown.moves.some(m => m.tile === 'berry'), false)
  const kept = act(food, 'skip')
  assert.deepEqual(zone(food, 'p1:hand'), ['berry', 'breeze'])
  assert.equal(kept.players[0]!.points, 1)
})

test('Способность Морти возвращает один из трёх новых квадратов до сброса лишних', () => {
  const m = table({ hero: 'morty', hand: ['carousel', 'spiral', 'breeze', 'pulse'] })
  const ready = act(m, 'stay'), deck = zone(m, 'deck')
  assert.ok(ready.moves.some(m => m.kind === 'draw'))
  const drawn = act(m, 'drawExtra')
  assert.deepEqual(drawn.moves.map(m => m.tile), deck.slice(-3).reverse())
  assert.equal(drawn.moves[0]!.action.kind, 'choose')
  const back = act(m, 'return')
  assert.equal(zone(m, 'deck')[0], deck.at(-1))
  assert.equal(back.phase, 'discard')
  const done = act(m, 'discard')
  assert.equal(done.players[0]!.count, 5)
  assert.equal(done.active, 1)
})

test('Блум выбирает шаг до реакции, а передача соседу не позволяет передать уже полученный квадрат', () => {
  const m = table({ hero: 'bloom', hand: ['clot', 'forest'], otherHands: [[], ['breeze', 'spiral']], events: ['gonorrhea'] })
  act(m, 'stay')
  const pending = act(m, 'build', { cell: '1,0', tile: 'clot' })
  assert.equal(pending.reaction, null)
  assert.equal(act(m, 'step').reaction, 'gonorrhea')
  const pass = act(m, 'accept')
  assert.equal(pass.diseases[0]!.pos, '1,0')
  assert.equal(m.save().pending?.kind, 'joint')
  const first = choice(m, 'passTile').action
  const next = act(m, 'passTile')
  assert.deepEqual(m.submit('p1', first), { ok: false, code: 'invalidAction' })
  assert.deepEqual(zone(m, 'p1:hand'), ['forest'])
  assert.deepEqual(next.players[0]!.hand, [])
  assert.equal(next.active, 2)
  assert.deepEqual(m.save().turn.playerIds, ['p1'])
  assert.equal(actor(m.save()), 'p3')
  assert.deepEqual(zone(m, 'p2:hand'), [])
  const copy = resume(m)
  const last = choice(copy, 'passTile')
  const result = act(copy, 'passTile')
  assert.deepEqual(zone(copy, 'p2:hand'), ['forest'])
  assert.deepEqual(zone(copy, 'p1:hand'), [last.tile])
  assert.equal(result.owner, 1)
})

test('Болезни заставляют сбросить по квадрату в начале хода, затем двигаются на один обычный шаг', () => {
  const m = table({ board: { '1,0': { tile: 'station0' }, '2,0': { tile: 'clot', hidden: true } },
    diseases: { ecoli: '0,0', tuberculosis: '0,0' } })
  assert.equal(nextDraw(m).phase, 'start')
  act(m, 'discard')
  const moved = act(m, 'discard')
  assert.equal(moved.phase, 'move')
  assert.equal(moved.players[1]!.count, 1)
  assert.equal(moved.stats.move, 2)
  assert.equal(moved.stats.range, 2)
  assert.deepEqual(act(m, 'diseases').moves.map(m => m.cell), ['1,0'])
  act(m, 'push')
  const action = act(m, 'push')
  assert.equal(action.phase, 'action')
  assert.deepEqual(action.diseases.map(d => d.pos), ['1,0', '1,0'])
  assert.equal(action.reaction, null)
})

test('Бой выбирает цель до броска, награждает Пончо и разрешает оттолкнуть болезнь до реакции', () => {
  function combat(rng: number) {
    const m = table({ hero: 'poncho', board: { '1,0': { tile: 'forest' }, '1,1': { tile: 'breeze' } },
      diseases: { cold: '1,1' }, events: ['lose'], rng })
    act(m, 'stay')
    const before = m.save()
    assert.equal(before.rng, rng)
    const v = act(m, 'shoot')
    const rolls = m.save().history.slice(before.history.length).filter(f => f.kind === 'diceRolled')
    assert.equal(rolls.length, 3)
    assert.notEqual(m.save().rng, rng)
    return { m, v }
  }
  const hit = combat(3)
  assert.deepEqual(hit.v.roll, [2, 4, 6])
  assert.equal(hit.v.diseases.length, 0)
  assert.equal(hit.v.players[0]!.points, 2)
  assert.equal(hit.v.players[0]!.count, 3)
  assert.deepEqual(zone(hit.m, 'reactions'), ['lose'])
  const miss = combat(1)
  assert.deepEqual(miss.v.roll, [2, 3, 4])
  assert.ok(miss.v.moves.some(m => m.kind === 'skip'))
  const push = act(resume(miss.m), 'push', { cell: '0,0' })
  assert.equal(push.diseases[0]!.pos, '0,0')
  assert.equal(push.reaction, 'lose')
})

test('Реакция Гепатита С не уничтожает его самого, а бонус Пончо сохраняется', () => {
  const m = openReaction('hepatitis', { hero: 'poncho', diseases: { fever: '0,0' } })
  const v = act(m, 'accept')
  assert.deepEqual(v.moves.filter(m => m.kind === 'kill').map(m => m.disease), ['fever'])
  const killed = act(m, 'kill')
  assert.equal(killed.players[0]!.points, 4)
  assert.equal(killed.diseases[0]!.id, 'hepatitis')
  assert.equal(killed.phase, 'action')
})

test('После первого инфаркта у каждого два полных хода, второй завершает партию немедленно', () => {
  const m = openReaction('heart1', { events: ['heart2'], otherHands: [['fiesta']] })
  assert.equal(act(m, 'accept').countdown, 4)
  const first = act(m, 'draw')
  assert.equal(first.turn.number, 2)
  assert.equal(first.countdown, 4)
  const second = resume(m)
  act(second, 'stay')
  const ended = act(second, 'build')
  assert.equal(ended.result?.reason, 'secondHeart')
  assert.deepEqual(ended.moves, [])
  for (const seat of [1, 0, 1, 0]) {
    assert.equal(view(m).owner, seat)
    nextDraw(m)
  }
  const v = view(m)
  assert.equal(v.result?.reason, 'heart')
  assert.equal(v.turn.number, 5)
  assert.equal(v.countdown, 0)
})

test('Новая стопка создаётся после последнего добора, при повторном исчерпании партия завершается', () => {
  const m = table({ deck: ['breeze'], discard: ['berry', 'spleen', 'lock'] })
  const first = nextDraw(m)
  assert.ok(first.recycled)
  assert.equal(first.left, 2)
  assert.equal(first.discarded, 0)
  assert.equal(first.players[0]!.count, 3)
  const draws = m.save().history.filter(e => e.kind === 'zoneShuffled' || e.kind === 'cardDrawn')
  assert.deepEqual(draws.slice(-3).map(e => e.kind), ['cardDrawn', 'zoneShuffled', 'cardDrawn'])
  const second = nextDraw(m)
  assert.equal(second.result?.reason, 'tiles')
  assert.equal(second.left, 0)
})

test('Выход отменяет дополнительный ход, приносит базовый бонус и сохраняет план после смерти Рубена', () => {
  const m = table({ board: { '-1,0': { tile: 'exit0' }, '-2,0': { tile: 'breeze' } },
    positions: ['-1,0', '0,0'], events: ['migraine'] })
  act(m, 'shift', { from: '-2,0' })
  act(m, 'accept')
  assert.equal(act(m, 'exit').owner, 1)
  const next = read(m.save())
  assert.equal(next.players[0]!.pos, null)
  assert.equal(score(next)[0]!.exit, 3)
  const advanced = {
    ...next, advanced: true, players: next.players.map(p => ({ ...p, plan: 'brown-red' })),
    board: { ...next.board, '1,0': { tile: 'pulse' }, '2,0': { tile: 'dam' }, '3,0': { tile: 'lock' } },
  }
  assert.deepEqual(score(advanced, 'tiles').map(p => p.plan), [2, 2])
  assert.deepEqual(score(advanced, 'heart').map(p => p.plan), [2, 0])
  assert.deepEqual(score(advanced, 'heart').map(p => p.exit), [0, 0])
})

test('При равенстве очков решают сначала меньший контроль, затем большая рука, затем совместная победа', () => {
  function last(owned: boolean, count: number) {
    const m = table({ hand: ['clot'], recycled: true, deck: ['breeze'],
      board: { '1,0': { tile: 'pirates', ...(owned ? { owner: 1 } : {}) } },
      otherHands: [['berry', 'pulse', 'spleen'].slice(0, count)] })
    return nextDraw(m).result?.winners
  }
  assert.deepEqual(last(true, 3), [0])
  assert.deepEqual(last(false, 3), [1])
  assert.deepEqual(last(false, 2), [0, 1])
})

test('Чихание меняет принимающего решение по кругу, без бонусных шагов транспорта', () => {
  const m = openReaction('sneeze', { board: {
    '0,1': { tile: 'station1' }, '0,2': { tile: 'clot', hidden: true },
    '0,3': { tile: 'spleen' }, '0,4': { tile: 'grill' },
  } })
  const first = act(m, 'accept')
  assert.equal(first.active, 0)
  assert.equal(first.moves.some(m => m.cell === '0,4'), false)
  const second = act(m, 'step', { cell: '0,3' })
  assert.equal(second.active, 1)
  assert.equal(second.owner, 0)
  assert.equal(second.players[1]!.pos, '0,3')
  assert.deepEqual(m.save().turn.playerIds, ['p1'])
  assert.deepEqual(m.getAvailableActions('p1'), [])
  assert.equal(actor(m.save()), 'p2')
  const done = act(resume(m), 'step', { cell: '0,3' })
  assert.equal(done.phase, 'action')
  assert.equal(done.active, 0)
  assert.equal(done.players[0]!.pos, '0,3')
  assert.equal(act(openReaction('sneeze'), 'accept').phase, 'action')
})

test('Обычный сдвиг не двигает вход, реакция двигает. Постоянный эффект блокирует «Пиратов»', () => {
  const layout = { hand: ['pirates'], board: { '0,-1': { tile: 'station1' } } }
  const m = table(layout)
  assert.equal(view(m).moves.some(m => m.kind === 'shift'), false)
  assert.ok(act(m, 'stay').moves.some(m => m.kind === 'build'))
  const blocked = act(openReaction('slow', layout), 'accept')
  assert.equal(blocked.moves.some(m => m.kind === 'build'), false)
  const other = openReaction('loose', layout)
  act(other, 'accept')
  const moved = act(other, 'slide', { from: '0,0', cell: '-1,0' })
  assert.equal(moved.board['-1,0']!.tile, 'entrance')
  assert.deepEqual(moved.players.map(p => p.pos), ['-1,0', '-1,0'])
  assert.equal(moved.phase, 'action')
})

test('После выхода героя последний участник доигрывает свой ход с новой стопкой', () => {
  const m = table({ recycled: true, board: { '1,0': { tile: 'exit0' } } })
  act(m, 'walk')
  const next = act(m, 'exit')
  assert.equal(next.result, null)
  assert.equal(next.active, 1)
  const other = resume(m)
  act(other, 'walk')
  assert.equal(act(other, 'exit').result?.reason, 'escaped')
  const inside = nextDraw(m)
  assert.equal(inside.result?.reason, 'tiles')
  assert.equal(inside.left, 0)
  assert.equal(inside.discarded, next.left - 2)
})

test('Дамба не смывает вход, возвращает героев, убирает болезни и не выдаёт за них награду', () => {
  const m = table({ hand: ['dam'], board: { '1,0': { tile: 'forest', owner: 1 } },
    diseases: { cold: '1,0' }, positions: ['1,0', '1,0'] })
  act(m, 'stay')
  const pending = act(m, 'build', { tile: 'dam', cell: '1,1' })
  assert.deepEqual(pending.moves.map(m => m.cell), ['1,0'])
  const copy = resume(m)
  const after = act(copy, 'wash')
  assert.deepEqual(zone(copy, 'washed'), ['forest'])
  assert.deepEqual(after.players.map(p => p.pos), ['0,0', '0,0'])
  assert.equal(after.players[0]!.points, 1)
  assert.deepEqual(after.diseases, [])
  const other = table({ hand: ['dam'] })
  act(other, 'stay')
  assert.equal(act(other, 'build', { tile: 'dam', cell: '1,0' }).turn.number, 2)
  assert.deepEqual(zone(other, 'washed'), [])
})

test('Бонус Рика действует и после второго сдвига, вызванного реакцией', () => {
  const m = table({ board: { '1,0': { tile: 'forest' }, '0,1': { tile: 'spiral' } }, events: ['loose'] })
  act(m, 'shift', { from: '1,0', cell: '2,0' })
  act(m, 'accept')
  act(m, 'slide', { from: '0,1', cell: '-1,1' })
  const next = act(m, 'build', { tile: 'pulse', cell: '-1,0' })
  assert.equal(next.players[0]!.points, 2)
  assert.deepEqual(m.save().shifted, [])
})

test('Энни может отказаться от поддержки на один ход, включая бонусный кубик', () => {
  const m = table({ hero: 'annie', diseases: { cold: '0,0' } })
  const a = act(m, 'stay')
  const enabled = resume(m)
  const b = act(m, 'power')
  assert.deepEqual(a.stats, { move: 4, dice: 3, range: 3 })
  assert.deepEqual(b.stats, { move: 2, dice: 2, range: 2 })
  assert.equal(act(enabled, 'shoot').roll.length, 3)
  assert.equal(act(resume(m), 'shoot').roll.length, 2)
  assert.equal(act(m, 'draw').usePower, true)
})

test('Путь достраивается после перемешивания сброса. Последний квадрат заканчивает игру прямо на линии', () => {
  const m = table({ hand: ['station1'], board: { '1,0': { tile: 'breeze' } },
    deck: ['lock'], discard: ['berry', 'spleen'] })
  act(m, 'stay')
  act(m, 'build', { cell: '2,0' })
  const before = m.save().history.length
  const next = act(m, 'direction', { cell: '3,0' })
  assert.equal(next.result?.reason, 'tiles')
  assert.equal(next.turn.number, 1)
  assert.equal(next.left, 0)
  assert.equal(next.discarded, 0)
  assert.equal(next.recycled, true)
  const s = m.save()
  const track = ['3,0', '4,0', '5,0'].map(pos => {
    assert.deepEqual(next.board[pos], { tile: 'back', hidden: true })
    return s.cards[s.placements[pos]!.cardId]!.definitionId
  })
  assert.equal(track[0], 'lock')
  assert.deepEqual(track.slice(1).sort(), ['berry', 'spleen'])
  const changes = s.history.slice(before)
  assert.equal(changes.filter(e => e.kind === 'zoneShuffled').length, 1)
  assert.equal(changes.filter(e => e.kind === 'trackPlaced').length, 3)
  assert.deepEqual(next.history.filter(e => e.kind === 'cardDrawn' && e.toZoneId === 'board'),
    ['3,0', '4,0', '5,0'].map(cell => ({ kind: 'cardDrawn', fromZoneId: 'deck', toZoneId: 'board', cell })))
  assert.deepEqual(s.queue, [])
  assert.equal(s.pending, null)
})

test('При обмене один участник выбирает сам, а пустые руки не блокируют продолжение партии', () => {
  function exchange(hand: string[]) {
    const m = table({ hand, otherHands: [[]], events: ['gonorrhea'] })
    act(m, 'stay')
    act(m, 'build', { tile: 'clot', cell: '1,0' })
    act(m, 'accept')
    return m
  }
  const one = exchange(['clot', 'forest'])
  assert.equal(one.save().pending?.kind, 'single')
  act(one, 'passTile')
  assert.deepEqual(zone(one, 'p1:hand'), [])
  assert.deepEqual(zone(one, 'p2:hand'), ['forest'])
  const empty = exchange(['clot'])
  assert.equal(empty.save().pending, null)
  assert.equal(view(empty).active, 1)
  assert.equal(view(empty).phase, 'move')
})

test('Уже вышедший герой не добавляет ходы после первого инфаркта', () => {
  const m = table({ board: { '1,0': { tile: 'breeze' } }, events: ['heart1'] })
  const raw = m.save() as ParkState
  raw.positions[1] = null
  const party = game(false).restoreMatch(raw)
  const first = act(party, 'shift', { from: '1,0', cell: '1,1' })
  assert.equal(first.countdown, 2)
  assert.equal(act(party, 'accept').countdown, 2)
  assert.equal(act(party, 'draw').countdown, 2)
  assert.equal(nextDraw(party).countdown, 1)
  assert.equal(nextDraw(party).result?.reason, 'heart')
})
