import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { restoreGame, restoreProgress, saveProgress, startGame, type GameMatch } from '../src/game.js'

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
  for (const hidden of ['stock', 'events', 'villains', 'p1:deck', 'p2:deck']) assert.ok(!(hidden in first.zones))
  assert.ok(!('commands' in first || 'initialSeed' in first || 'battle' in before))
  const move = first.moves[0]!.action
  for (const rejected of [match.submit('p2', move), match.submit('p1', { ...move, card: 'bolt' } as never),
    match.submit('p1', { kind: 'playCard', cardId: 'c1', revision: before.history.length })]) assert.deepEqual(rejected, { ok: false, code: 'invalidAction' })
  assert.deepEqual(match.save(), before)
  assert.deepEqual(match.submit('p1', move), { ok: true })
  assert.deepEqual(match.submit('p1', move), { ok: false, code: 'invalidAction' })
})

test('Загрузка сверяет колоды, эффекты, очерёдность хода, команду и журнал с раздачей', () => {
  const match = startGame(['neville', 'hermione', 'ron'], 2, 1)
  const start = view(match)
  assert.ok(match.submit('p1', start.moves[0]!.action).ok)
  for (const tamper of [
    (s: ReturnType<typeof copy>) => { s.players.p1.resources.seals++ },
    (s: ReturnType<typeof copy>) => { s.zones.stock.cardIds.reverse() },
    (s: ReturnType<typeof copy>) => { s.history[0].text = 'Изменённая запись' },
    (s: ReturnType<typeof copy>) => { s.queue.push({ kind: 'influence' }) },
    (s: ReturnType<typeof copy>) => { s.turn.playerIds = ['p3'] },
    (s: ReturnType<typeof copy>) => { s.commands[0].action.revision++ },
    (s: ReturnType<typeof copy>) => { s.rng++ },
    (s: ReturnType<typeof copy>) => { s.initialSeed++ },
    (s: ReturnType<typeof copy>) => { s.commands[0].playerId = 'p2' },
  ]) {
    const snapshot = copy(match)
    tamper(snapshot)
    assert.throws(() => restoreGame(snapshot), { code: 'invalidSnapshot' })
  }
  assert.deepEqual(restoreGame(copy(match)).save(), match.save())
})

test('Личное сохранение воспроизводит начальную раздачу и принятые команды без снимка стола', () => {
  const team = ['neville', 'hermione', 'ron', 'harry'] as const
  const match = startGame(team, 2, 12)
  const first = view(match).moves[0]!.action
  assert.equal(match.submit('p2', first).ok, false)
  assert.deepEqual(saveProgress(match.save()), { format: 1, team, difficulty: 2, initialSeed: 12, commands: [] })
  for (let i = 0; i < 20; i++) {
    const current = view(match)
    assert.ok(match.submit(current.viewerId, current.moves[0]!.action).ok)
  }
  const snapshot = copy(match)
  const progress = JSON.stringify(saveProgress(match.save()))
  assert.ok(progress.length < JSON.stringify(snapshot).length)
  assert.deepEqual(restoreProgress(JSON.parse(progress)).save(), snapshot)
  assert.deepEqual(restoreProgress(snapshot).save(), snapshot)
  assert.throws(() => restoreGame(JSON.parse(progress)), { code: 'invalidSnapshot' })
})

test('Неизвестный формат, неверная раздача и недопустимые команды отклоняются при загрузке прогресса', () => {
  const match = startGame(['harry', 'ron'], 0, 0)
  const action = view(match).moves[0]!.action
  assert.ok(match.submit('p1', action).ok)
  const progress = saveProgress(match.save())
  for (const patch of [
    { format: 2 }, { difficulty: 4 }, { initialSeed: -1 }, { team: ['harry', 'harry'] },
    { team: ['harry', 'other'] }, { commands: null }, { commands: [null] },
    { commands: [{ playerId: 'p2', action }] }, { commands: [...progress.commands, ...progress.commands] },
    { commands: [{ playerId: 'p1', action: { ...action, revision: 42 } }] },
  ]) assert.throws(() => restoreProgress({ ...progress, ...patch }), { code: 'invalidSnapshot' })
})

test('Полная победа и поражение с загрузкой во время выбора и после окончания партии', () => {
  for (const win of [true, false]) {
    const match = startGame(['harry', 'ron'], 0, 0)
    const phases = new Set<string>()
    for (let i = 0; i < 400 && !match.outcome; i++) {
      const current = view(match)
      const move = (!win && current.moves.find(m => m.kind === 'end')) || current.moves[0]!
      const command = move.action
      assert.deepEqual(match.getAvailableActions(current.viewerId), current.moves.map(m => m.action))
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
    assert.deepEqual(restoreProgress(saveProgress(match.save())).save(), match.save())
    assert.equal(view(final).phase, 'finished')
    assert.deepEqual(view(final).moves, [])
    assert.deepEqual(final.getAvailableActions('p1'), [])
    assert.deepEqual(final.submit('p1', { kind: 'endTurn', revision: 0 }), { ok: false, code: 'matchFinished' })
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

test('Снимок старой версии на выборе Букли переходит в системный choose и проверяется повтором', () => {
  // Captured at 82852fd. Keep the fixture independent of the converter and of the new rules.
  const legacy = JSON.parse(readFileSync(new URL('./legacy-choice.json', import.meta.url), 'utf8'))
  const m = restoreGame(legacy)
  const s = m.save()
  assert.deepEqual(restoreProgress(legacy).save(), s)
  assert.deepEqual(restoreProgress(saveProgress(s)).save(), s)
  assert.equal(s.pending?.kind, 'single')
  assert.equal(s.initialSeed, 0)
  assert.equal(s.commands.length, 4)
  assert.ok(!('battle' in s))
  assert.deepEqual(s.commands.map(c => c.action.kind), ['revealDarkArts', 'resolveVillain', 'playCard', 'playCard'])
  assert.deepEqual(view(m).log, legacy.battle.log)
  assert.equal(m.getView('p2').decision?.status, 'waiting')
  const choice = view(m).moves[0]!.action
  assert.equal(choice.kind, 'choose')
  assert.deepEqual(m.submit('p2', choice), { ok: false, code: 'invalidAction' })
  assert.deepEqual(m.submit('p1', choice), { ok: true })
  assert.deepEqual(m.submit('p1', choice), { ok: false, code: 'invalidAction' })
  assert.equal(view(m).players[0]!.attack, 1)
  assert.deepEqual(m.save().commands.at(-1), { playerId: 'p1', action: choice })
  assert.deepEqual(restoreGame(copy(m)).save(), m.save())
  const forged = structuredClone(legacy)
  forged.battle.pending = []
  assert.throws(() => restoreGame(forged), { code: 'invalidSnapshot' })
  legacy.history[0].id = 'm0-99'
  assert.throws(() => restoreGame(legacy), { code: 'invalidSnapshot' })
})

test('Подмена последствий выбора отклоняется, скрытые позиции колод не попадают в историю стола', () => {
  const match = startGame(['harry', 'ron'], 0, 0)
  for (let i = 0; i < 4; i++) assert.ok(match.submit('p1', match.getAvailableActions('p1')[0]!).ok)
  const s = copy(match)
  s.pending.options[0].effects.at(-1).delta = 100
  assert.throws(() => restoreGame(s), { code: 'invalidSnapshot' })
  const v = view(match)
  assert.equal(v.decision?.status, 'choose')
  if (v.decision?.status === 'choose') assert.ok(v.decision.options.every(o => !('effects' in o)))
  assert.ok(v.history.some(e => e.kind === 'cardDrawn' && e.fromZoneId === 'events'))
  assert.ok(v.history.every(e => !('fromIndex' in e || 'toIndex' in e)))
  assert.ok(match.save().history.length > match.save().commands.length)
})
