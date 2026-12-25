import assert from 'node:assert/strict'
import { test } from 'node:test'
import { heroes, reactions, tiles } from '../src/catalog.js'
import { markers, tileAt } from '../src/geometry.js'
import { available, createBoard, play, score, stats, type BoardState, type Move } from '../src/rules.js'

// Small public positions make the specific choices independent of an opening shuffle.
function table(hero = 'rick', hand: string[] = ['pulse'], count = 2) {
  const others = Object.keys(heroes).filter(id => id !== hero)
  const s = createBoard(1, [hero, ...others.slice(0, count - 1)], false)
  s.active = s.owner = 0
  s.players[0]!.hand = hand
  s.deck = Object.keys(tiles).filter(id => id !== 'entrance' && !hand.includes(id))
  for (const p of s.players.slice(1)) p.hand = s.deck.splice(0, 3)
  return s
}

function choice(s: BoardState, kind: string, match: Partial<Move> = {}) {
  const command = available(s).find(a => a.kind === kind && Object.entries(match).every(([k, v]) => Reflect.get(a, k) === v))
  assert.ok(command, [kind, JSON.stringify(match), s.prompt].join(' · '))
  return command
}
const act = (s: BoardState, kind: string, match?: Partial<Move>) => play(s, choice(s, kind, match))
const resume = (s: BoardState): BoardState => JSON.parse(JSON.stringify(s))
const has = (s: BoardState, kind: string) => available(s).some(m => m.kind === kind)

function nextDraw(s: BoardState) {
  let t = act(act(s, 'stay'), 'draw')
  while (t.phase === 'discard') t = act(t, 'discard')
  return t
}

function openReaction(id: string, s = table()) {
  s.board['1,0'] = { tile: 'breeze' }
  s.reactions = [id]
  const opened = act(s, 'shift', { from: '1,0', cell: '1,1' })
  assert.equal(opened.reaction, id)
  assert.ok(opened.prompt.includes(reactions[id]!.name))
  return opened
}

test('Состав, стартовые квадраты, закрытые планы, первый ход и порядок двух инфарктов', () => {
  for (let seed = 0; seed < 32; seed++) {
    const seats = Object.keys(heroes).slice(0, 2 + seed % 3)
    const s = createBoard(seed, seats, !!(seed % 2))
    assert.deepEqual(createBoard(seed, seats, s.advanced), s)
    assert.equal(s.initiative[s.owner], Math.max(...s.initiative))
    assert.equal(s.initiative.filter(x => x === s.initiative[s.owner]).length, 1)
    assert.equal(s.players.every(p => p.pos === '0,0' && p.hand.length === 3 && !!p.plan === s.advanced), true)
    if (s.advanced) assert.equal(new Set(s.players.map(p => p.plan)).size, seats.length)
    assert.equal(s.deck.length, 54 - 3 * seats.length)
    assert.equal(new Set(s.reactions).size, 24)
    assert.ok(s.reactions.indexOf('heart1') < 13)
    assert.ok(s.reactions.indexOf('heart1') > s.reactions.indexOf('heart2'))
  }
  for (const seats of [['rick'], ['rick', 'rick'], ['rick', 'absent'], Object.keys(heroes).slice(0, 5)])
    assert.throws(() => createBoard(1, seats, false))
})

test('Одинаковые ходы воспроизводимы, подменённая цель и повторный запрос не меняют состояние', () => {
  const s = table()
  const before = resume(s)
  const move = choice(s, 'stay')
  const after = play(s, move)
  assert.deepEqual(s, before)
  assert.deepEqual(after, play(resume(s), move))
  assert.throws(() => play(after, move))
  const build = choice(after, 'build')
  assert.throws(() => play(after, { ...build, cell: '300,300' }))
  assert.deepEqual(s, before)
})

test('Сдвиг переносит фигуры вместе с клеткой. Отрезанные герои возвращаются лишь в конце хода', () => {
  const s = table()
  s.board['1,0'] = { tile: 'breeze' }
  for (const p of s.players) p.pos = '1,0'
  s.diseases = [{ id: 'cold', pos: '1,0' }]
  s.reactions = ['luck']
  const reaction = act(s, 'shift', { from: '1,0', cell: '2,0' })
  assert.deepEqual(reaction.players.map(p => p.pos), ['2,0', '2,0'])
  const action = act(reaction, 'accept')
  assert.equal(stats(action).dice, 3)
  const next = act(action, 'build', { tile: 'pulse', cell: '3,0' })
  assert.equal(next.players[0]!.points, 2)
  assert.deepEqual(next.players.map(p => p.pos), ['0,0', '0,0'])
  assert.equal(next.diseases[0]!.pos, '2,0')
  const again = nextDraw(next)
  assert.equal(stats(again).dice, 3)
  assert.deepEqual(nextDraw(again).effects, [])
  const linked = act(action, 'build', { tile: 'pulse', cell: '1,0' })
  assert.deepEqual(linked.players.map(p => p.pos), ['2,0', '2,0'])
})

test('Станция на краю парка открывает только самые длинные прямые пути и расходует ровно нужные квадраты', () => {
  const s = table('scout', ['station1'])
  s.board['1,0'] = { tile: 'breeze' }
  s.board['2,2'] = { tile: 'spleen' }
  const route = act(act(s, 'stay'), 'build', { cell: '2,0' })
  assert.equal(route.players[0]!.points, 2)
  assert.deepEqual(available(route).map(m => m.cell).sort(), ['2,-1', '3,0'])
  const next = act(route, 'direction', { cell: '3,0' })
  assert.equal(next.deck.length, s.deck.length - 3)
  for (const c of ['3,0', '4,0', '5,0']) {
    assert.equal(next.board[c]!.hidden, true)
    assert.equal(tileAt(next.board, c)?.kind, 'transport')
  }
  assert.ok(available(next).some(m => m.kind === 'walk' && m.cell === '5,0'))
  assert.ok(available(next).filter(m => m.kind === 'shift').every(m => m.from === '1,0'))
})

test('У фокус-группы и стройки разные требования. Награда позволяет перехватить маркер под героем', () => {
  const focus = 'focus-red-attraction'
  const s = table('rick', ['pulse', 'carousel', focus])
  s.board['1,0'] = { tile: 'forest', owner: 1 }
  s.players[0]!.pos = '1,0'
  const noRed = act(s, 'stay')
  assert.equal(available(noRed).some(m => m.focus), false)
  s.board['2,1'] = { tile: 'lock' }
  const ready = act(s, 'stay')
  assert.equal(available(ready).some(m => m.tile === 'carousel'), false)
  const built = act(ready, 'build', { tile: 'pulse', focus, cell: '2,0' })
  assert.deepEqual(built.discard, [focus])
  assert.deepEqual(built.players[0]!.hand, ['carousel'])
  assert.equal(act(resume(built), 'accept').board['1,0']!.owner, 0)
  assert.equal(act(built, 'decline').players[0]!.hand.length, 2)
})

test('Шестой маркер переносится с выбранной клетки. Показанное кафе остаётся в руке', () => {
  const s = table('rick', ['spiral'])
  for (const [i, tile] of ['spleen','forest','waffles','grotto','snackBar'].entries())
    s.board[i + 1 + ',0'] = { tile, owner: 0 }
  const pending = act(act(s, 'stay'), 'build', { cell: '0,1' })
  assert.equal(available(pending).length, 5)
  const next = act(pending, 'marker', { cell: '2,0' })
  assert.equal(next.board['2,0']!.owner, undefined)
  assert.equal(next.board['0,1']!.owner, 0)
  assert.equal(markers(next.board, 0).length, 5)
  const food = act(act(table('rick', ['snacks', 'berry', 'breeze']), 'stay'), 'build', { tile: 'snacks' })
  const shown = act(food, 'reveal', { tile: 'berry' })
  assert.equal(available(shown).some(m => m.tile === 'berry'), false)
  const kept = act(shown, 'skip')
  assert.deepEqual(kept.players[0]!.hand, ['berry', 'breeze'])
  assert.equal(kept.players[0]!.points, 1)
})

test('Способность Морти возвращает один из трёх новых квадратов до сброса лишних', () => {
  const s = table('morty', ['carousel', 'spiral', 'breeze', 'pulse'])
  const ready = act(s, 'stay')
  assert.ok(has(ready, 'draw'))
  const drawn = act(ready, 'drawExtra')
  assert.deepEqual(available(drawn).map(m => m.tile), s.deck.slice(-3).reverse())
  const back = act(drawn, 'return')
  assert.equal(back.deck[0], s.deck.at(-1))
  assert.equal(back.phase, 'discard')
  const done = act(back, 'discard')
  assert.equal(done.players[0]!.hand.length, 5)
  assert.equal(done.active, 1)
})

test('Блум выбирает шаг до реакции, а передача соседу не позволяет передать уже полученный квадрат', () => {
  const s = table('bloom', ['clot', 'forest'], 3)
  s.reactions = ['gonorrhea']
  s.players[1]!.hand = []
  const pending = act(act(s, 'stay'), 'build', { cell: '1,0', tile: 'clot' })
  assert.equal(pending.reaction, null)
  const opened = act(pending, 'step')
  assert.equal(opened.reaction, 'gonorrhea')
  const pass = act(opened, 'accept')
  assert.equal(pass.diseases[0]!.pos, '1,0')
  const next = act(pass, 'passTile')
  assert.equal(next.active, 2)
  const last = choice(next, 'passTile')
  const result = play(resume(next), last)
  assert.deepEqual(result.players[1]!.hand, ['forest'])
  assert.deepEqual(result.players[0]!.hand, [last.tile])
  assert.equal(result.owner, 1)
})

test('Болезни заставляют сбросить по квадрату в начале хода, затем двигаются на один обычный шаг', () => {
  const s = table()
  s.board['1,0'] = { tile: 'station0' }
  s.board['2,0'] = { tile: 'clot', hidden: true }
  s.diseases = [{ id: 'ecoli', pos: '0,0' }, { id: 'tuberculosis', pos: '0,0' }]
  const next = nextDraw(s)
  assert.equal(next.phase, 'start')
  const move = act(act(next, 'discard'), 'discard')
  assert.equal(move.phase, 'move')
  assert.equal(move.players[1]!.hand.length, 1)
  assert.equal(stats(move).move, 2)
  assert.equal(stats(move).range, 2)
  const first = act(move, 'diseases')
  assert.deepEqual(available(first).map(m => m.cell), ['1,0'])
  const action = act(act(first, 'push'), 'push')
  assert.equal(action.phase, 'action')
  assert.deepEqual(action.diseases.map(d => d.pos), ['1,0', '1,0'])
  assert.equal(action.reaction, null)
})

test('Бой выбирает цель до броска, награждает Пончо и разрешает оттолкнуть болезнь до реакции', () => {
  const s = table('poncho')
  s.board['1,0'] = { tile: 'forest' }
  s.board['1,1'] = { tile: 'breeze' }
  s.diseases = [{ id: 'cold', pos: '1,1' }]
  s.reactions = ['lose']
  const ready = act(s, 'stay')
  const hit = act({ ...ready, rng: 3 }, 'shoot')
  assert.deepEqual(hit.roll, [2, 4, 6])
  assert.equal(hit.diseases.length, 0)
  assert.equal(hit.players[0]!.points, 2)
  assert.equal(hit.players[0]!.hand.length, 3)
  assert.deepEqual(hit.reactions, ['lose'])
  const miss = act({ ...ready, rng: 1 }, 'shoot')
  assert.deepEqual(miss.roll, [2, 3, 4])
  assert.ok(has(miss, 'skip'))
  const push = act(miss, 'push', { cell: '0,0' })
  assert.equal(push.diseases[0]!.pos, '0,0')
  assert.equal(push.reaction, 'lose')
})

test('Реакция Гепатита С не уничтожает его самого, а бонус Пончо сохраняется', () => {
  const s = table('poncho')
  s.diseases.push({ id: 'fever', pos: '0,0' })
  const choice = act(openReaction('hepatitis', s), 'accept')
  assert.deepEqual(available(choice).filter(m => m.kind === 'kill').map(m => m.disease), ['fever'])
  const killed = act(choice, 'kill')
  assert.equal(killed.players[0]!.points, 4)
  assert.equal(killed.diseases[0]!.id, 'hepatitis')
  assert.equal(killed.phase, 'action')
})

test('После первого инфаркта у каждого два полных хода, второй завершает партию немедленно', () => {
  const current = act(openReaction('heart1'), 'accept')
  assert.equal(current.countdown, 4)
  let s = act(current, 'draw')
  assert.equal(s.turn, 2)
  assert.equal(s.countdown, 4)
  const second = resume(s)
  second.reactions = ['heart2']
  second.players[1]!.hand = ['fiesta']
  const ended = act(act(second, 'stay'), 'build')
  assert.equal(ended.result?.reason, 'secondHeart')
  assert.deepEqual(available(ended), [])
  for (const seat of [1, 0, 1, 0]) {
    assert.equal(s.owner, seat)
    s = nextDraw(s)
  }
  assert.equal(s.result?.reason, 'heart')
  assert.equal(s.turn, 5)
  assert.equal(s.countdown, 0)
})

test('Новая стопка создаётся после последнего добора, при повторном исчерпании партия завершается', () => {
  const s = table()
  s.deck = ['breeze']
  s.discard = ['berry', 'spleen', 'lock']
  const first = nextDraw(s)
  assert.ok(first.recycled)
  assert.equal(first.deck.length, 2)
  assert.equal(first.discard.length, 0)
  assert.equal(first.players[0]!.hand.length, 3)
  const second = nextDraw(first)
  assert.equal(second.result?.reason, 'tiles')
  assert.equal(second.deck.length, 0)
})

test('Выход отменяет дополнительный ход, приносит базовый бонус и сохраняет план после смерти Рубена', () => {
  const s = table()
  s.board['-1,0'] = { tile: 'exit0' }
  s.players[0]!.pos = '-1,0'
  s.board['-2,0'] = { tile: 'breeze' }
  s.reactions = ['migraine']
  const ready = act(act(s, 'shift', { from: '-2,0' }), 'accept')
  const next = act(ready, 'exit')
  assert.equal(next.owner, 1)
  assert.equal(next.players[0]!.pos, null)
  assert.equal(score(next)[0]!.exit, 3)
  next.advanced = true
  next.board['1,0'] = { tile: 'pulse' }
  next.board['2,0'] = { tile: 'dam' }
  next.board['3,0'] = { tile: 'lock' }
  for (const p of next.players) p.plan = 'brown-red'
  assert.deepEqual(score(next, 'tiles').map(p => p.plan), [2, 2])
  assert.deepEqual(score(next, 'heart').map(p => p.plan), [2, 0])
  assert.deepEqual(score(next, 'heart').map(p => p.exit), [0, 0])
})

test('При равенстве очков решают сначала меньший контроль, затем большая рука, затем совместная победа', () => {
  const s = table('rick', ['clot'])
  s.board['1,0'] = { tile: 'pirates', owner: 1 }
  s.recycled = true
  s.deck = ['breeze']
  assert.deepEqual(nextDraw(s).result?.winners, [0])
  delete s.board['1,0']!.owner
  assert.deepEqual(nextDraw(s).result?.winners, [1])
  s.players[1]!.hand.pop()
  assert.deepEqual(nextDraw(s).result?.winners, [0, 1])
})

test('Чихание меняет принимающего решение по кругу, без бонусных шагов транспорта', () => {
  const s = table()
  s.board['0,1'] = { tile: 'station1' }
  s.board['0,2'] = { tile: 'clot', hidden: true }
  s.board['0,3'] = { tile: 'spleen' }
  s.board['0,4'] = { tile: 'breeze' }
  const first = act(openReaction('sneeze', s), 'accept')
  assert.equal(first.active, 0)
  assert.equal(available(first).some(m => m.cell === '0,4'), false)
  const second = act(first, 'step', { cell: '0,3' })
  assert.equal(second.active, 1)
  assert.equal(second.owner, 0)
  assert.equal(second.players[1]!.pos, '0,3')
  const done = act(resume(second), 'step', { cell: '0,3' })
  assert.equal(done.phase, 'action')
  assert.equal(done.active, 0)
  assert.equal(done.players[0]!.pos, '0,3')
  assert.equal(act(openReaction('sneeze'), 'accept').phase, 'action')
})

test('Обычный сдвиг не двигает вход, реакция двигает. Постоянный эффект блокирует «Пиратов»', () => {
  const s = table('rick', ['pirates'])
  s.board['0,-1'] = { tile: 'station1' }
  assert.equal(has(s, 'shift'), false)
  assert.ok(has(act(s, 'stay'), 'build'))
  const blocked = act(openReaction('slow', resume(s)), 'accept')
  assert.equal(has(blocked, 'build'), false)
  const loose = act(openReaction('loose', s), 'accept')
  const moved = act(loose, 'slide', { from: '0,0', cell: '-1,0' })
  assert.equal(moved.board['-1,0']!.tile, 'entrance')
  assert.deepEqual(moved.players.map(p => p.pos), ['-1,0', '-1,0'])
  assert.equal(moved.phase, 'action')
})

test('После выхода героя последний участник доигрывает свой ход с новой стопкой', () => {
  const s = table()
  s.recycled = true
  s.board['1,0'] = { tile: 'exit0' }
  const next = act(act(s, 'walk'), 'exit')
  assert.equal(next.result, null)
  assert.equal(next.active, 1)
  const escaped = act(act(next, 'walk'), 'exit')
  assert.equal(escaped.result?.reason, 'escaped')
  const inside = nextDraw(next)
  assert.equal(inside.result?.reason, 'tiles')
  assert.equal(inside.deck.length, 0)
  assert.equal(inside.discard.length, next.deck.length - 2)
})

test('Дамба не смывает вход, возвращает героев, убирает болезни и не выдаёт за них награду', () => {
  const s = table('rick', ['dam'])
  s.board['1,0'] = { tile: 'forest', owner: 1 }
  s.players[1]!.pos = '1,0'
  s.diseases.push({ id: 'cold', pos: '1,0' })
  s.players[0]!.pos = '1,0'
  const pending = act(act(s, 'stay'), 'build', { tile: 'dam', cell: '1,1' })
  assert.deepEqual(available(pending).map(m => m.cell), ['1,0'])
  const after = act(resume(pending), 'wash')
  assert.deepEqual(after.washed, ['forest'])
  assert.deepEqual(after.players.map(p => p.pos), ['0,0', '0,0'])
  assert.equal(after.players[0]!.points, 1)
  assert.deepEqual(after.diseases, [])
  const onlyEntrance = act(act(table('rick', ['dam']), 'stay'), 'build', { tile: 'dam', cell: '1,0' })
  assert.deepEqual(onlyEntrance.washed, [])
  assert.equal(onlyEntrance.turn, 2)
})

test('Бонус Рика действует и после второго сдвига, вызванного реакцией', () => {
  const s = table()
  s.board['1,0'] = { tile: 'forest' }
  s.board['0,1'] = { tile: 'spiral' }
  s.reactions = ['loose']
  const reaction = act(s, 'shift', { from: '1,0', cell: '2,0' })
  const ready = act(act(reaction, 'accept'), 'slide', { from: '0,1', cell: '-1,1' })
  const next = act(ready, 'build', { tile: 'pulse', cell: '-1,0' })
  assert.equal(next.players[0]!.points, 2)
  assert.deepEqual(next.shifted, [])
})

test('Энни может отказаться от поддержки на один ход, включая бонусный кубик', () => {
  const s = table('annie')
  s.support = true
  s.diseases = [{ id: 'cold', pos: '0,0' }]
  const a = act(s, 'stay')
  const b = act(a, 'power')
  assert.deepEqual(stats(a), { move: 4, dice: 3, range: 3 })
  assert.deepEqual(stats(b), { move: 2, dice: 2, range: 2 })
  assert.equal(act(a, 'shoot').roll.length, 3)
  assert.equal(act(resume(b), 'shoot').roll.length, 2)
  assert.equal(act(b, 'draw').usePower, true)
})
