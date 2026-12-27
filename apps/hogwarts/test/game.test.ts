import { test } from 'node:test'
import assert from 'node:assert/strict'
import { restoreGame, startGame, type GameMatch } from '../src/game.js'

const view = (match: GameMatch) => match.getView(match.save().turn.playerIds[0]!)
const copy = (match: GameMatch) => JSON.parse(JSON.stringify(match.save()))

test('Только разные волшебники и корректные параметры могут начать партию', () => {
  for (const create of [
    () => startGame(['harry'], 0, 0), () => startGame(['ron', 'ron'], 0, 0),
    () => startGame(['harry', 'ron'], 4, 0), () => startGame(['harry', 'ron'], 1, -1),
    () => startGame(['harry', 'other' as never], 0, 1),
  ]) assert.throws(create, { code: 'invalidOptions' })
})

test('Открытая рука не раскрывает порядок колод. Команды проверяются по игроку, составу и номеру хода', () => {
  const match = startGame(['ron', 'harry'], 3, 1)
  const before = match.save(), first = view(match)
  assert.equal(first.players[first.active]!.hero, 'ron')
  assert.equal(first.players[1]!.hand.length, 5)
  assert.equal(first.players[0]!.deck, 5)
  assert.ok(!('stock' in first || 'events' in first || 'villains' in first || 'rng' in first))
  assert.deepEqual(match.getView('p2').moves, [])
  assert.deepEqual(match.getAvailableActions('p2'), [])
  const move = { kind: 'move' as const, id: first.moves[0]!.id }
  for (const rejected of [match.submit('p2', move), match.submit('p1', { ...move, card: 'bolt' } as never),
    match.submit('p1', { kind: 'move', id: 'm0-4' })]) assert.deepEqual(rejected, { ok: false, code: 'invalidAction' })
  assert.deepEqual(match.save(), before)
  assert.deepEqual(match.submit('p1', move), { ok: true })
  assert.deepEqual(match.submit('p1', move), { ok: false, code: 'invalidAction' })
})

test('Загрузка сверяет колоды, эффекты, очерёдность хода, команду и журнал с раздачей', () => {
  const match = startGame(['neville', 'hermione', 'ron'], 2, 1)
  const start = view(match)
  assert.ok(match.submit('p1', { kind: 'move', id: start.moves[0]!.id }).ok)
  for (const tamper of [
    (s: ReturnType<typeof copy>) => { s.battle.players[0].seals++ },
    (s: ReturnType<typeof copy>) => { s.battle.stock[0] = 'alohomora' },
    (s: ReturnType<typeof copy>) => { s.battle.log.push('Изменённая запись') },
    (s: ReturnType<typeof copy>) => { s.battle.pending.push({ kind: 'place', card: 'hagrid' }) },
    (s: ReturnType<typeof copy>) => { s.turn.playerIds = ['p3'] },
    (s: ReturnType<typeof copy>) => { s.history[0].id = 'm0-10' },
    (s: ReturnType<typeof copy>) => { s.rng++ },
  ]) {
    const snapshot = copy(match)
    tamper(snapshot)
    assert.throws(() => restoreGame(snapshot), { code: 'invalidSnapshot' })
  }
  assert.deepEqual(restoreGame(copy(match)).save(), match.save())
})

test('Полная победа и поражение с загрузкой во время выбора и после окончания партии', () => {
  for (const win of [true, false]) {
    const match = startGame(['harry', 'ron'], 0, 0)
    const phases = new Set<string>()
    for (let i = 0; i < 400 && !match.outcome; i++) {
      const current = view(match)
      const move = (!win && current.moves.find(m => m.kind === 'end')) || current.moves[0]!
      const command = { kind: 'move' as const, id: move.id }
      assert.ok(match.getAvailableActions(current.viewerId).some(a => a.kind === 'move' && a.id === move.id))
      const restored = !phases.has(current.phase) || i % 23 === 0 ? restoreGame(copy(match)) : undefined
      phases.add(current.phase)
      assert.deepEqual(match.submit(current.viewerId, command), { ok: true })
      if (restored) {
        assert.deepEqual(restored.submit(current.viewerId, command), { ok: true })
        assert.deepEqual(restored.save(), match.save())
      }
    }
    const final = restoreGame(copy(match))
    assert.deepEqual(final.save(), match.save())
    assert.equal(view(final).phase, 'finished')
    assert.deepEqual(view(final).moves, [])
    assert.deepEqual(final.getAvailableActions('p1'), [])
    assert.deepEqual(final.submit('p1', { kind: 'move', id: 'm0-0' }), { ok: false, code: 'matchFinished' })
    assert.ok(phases.has('discard'))
    if (win) {
      assert.ok(phases.has('choice'))
      assert.deepEqual(final.outcome, { kind: 'victory', reason: 'villains', winnerIds: ['p1', 'p2'] })
      assert.equal(view(final).defeated.length, 3)
    } else {
      assert.deepEqual(final.outcome, { kind: 'defeat', reason: 'locations' })
      assert.equal(view(final).location, 1)
    }
  }
})
