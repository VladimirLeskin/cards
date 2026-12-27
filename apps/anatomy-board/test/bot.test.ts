import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chooseBotMove } from '../src/bot.js'
import { boardGame, startGame } from '../src/game.js'
import { act, table, view } from './fixtures.js'

test('Компьютер выбирает выгодную постройку с учётом контроля и своего плана', () => {
  const m = table({ hand: ['breeze', 'snackBar'], board: {
    '0,1': { tile: 'pulse' }, '1,1': { tile: 'lock' }, '2,1': { tile: 'forest' },
  } })
  const v = act(m, 'stay')
  const build = chooseBotMove(v)
  assert.equal(build.tile, 'snackBar')
  assert.equal(build.cell, '1,0')
  // Completing the plan is now worth more than a single red neighbour.
  const planned = { ...v, advanced: true, players: v.players.map((p, i) => i ? p : { ...p, plan: 'red-blue' }) }
  const withPlan = chooseBotMove(planned)
  assert.equal(withPlan.tile, 'breeze')
  assert.equal(withPlan.cell, '1,0')
})

test('Компьютер при пустой руке стреляет в болезнь, а перед концом партии идёт к выходу', () => {
  const aim = table({ hero: 'poncho', hand: [], diseases: { tuberculosis: '0,0' } })
  assert.equal(chooseBotMove(act(aim, 'stay')).kind, 'shoot')
  const m = table({ board: { '1,0': { tile: 'exit0' } }, recycled: true })
  assert.equal(chooseBotMove(view(m)).kind, 'walk')
  assert.equal(chooseBotMove(act(m, 'walk', { cell: '1,0' })).kind, 'exit')
})

test('При закрытом обмене компьютер отвечает за текущего участника и не знает первого ответа', () => {
  const match = startGame(['rick', 'morty'], true, 2)
  for (const kind of ['stay', 'build', 'accept']) {
    const v = match.getView(match.actorId)
    const move = v.moves.find(m => m.kind === kind && (kind !== 'build' || m.tile === 'clot'))!
    assert.ok(match.submit(v.viewerId, move.action).ok)
  }
  const first = match.getView(match.actorId)
  assert.equal(chooseBotMove(first).kind, 'passTile')
  const answers = first.moves.map(offer => {
    const copy = boardGame(true).restoreMatch(match.save())
    assert.ok(copy.submit(first.viewerId, offer.action).ok)
    const v = copy.getView(copy.actorId)
    assert.notEqual(v.active, v.owner)
    assert.equal(v.players[v.owner]!.hand.length, 0)
    const response = chooseBotMove(v)
    assert.equal(response.kind, 'passTile')
    assert.ok(copy.submit(v.viewerId, response.action).ok)
    return response
  })
  assert.equal(answers.length, 2)
  assert.deepEqual(answers[0], answers[1])
})

test('Партии на 2–4 компьютерных участников завершаются обычными командами Deckforge', () => {
  for (const [seed, team] of [
    ['rick', 'morty'], ['bloom', 'annie', 'scout'], ['scout', 'poncho', 'annie', 'morty'],
  ].entries()) for (const advanced of [false, true]) {
    let m = startGame(team, advanced, seed)
    for (let n = 0; n < 350 && !m.outcome; n++) {
      const v = m.getView(m.actorId), move = chooseBotMove(v)
      assert.ok(v.moves.includes(move))
      assert.notEqual(move.kind, 'power')
      if (n === 5) {
        m = boardGame(advanced).restoreMatch(JSON.parse(JSON.stringify(m.save())))
        assert.deepEqual(chooseBotMove(m.getView(m.actorId)), move)
      }
      assert.deepEqual(m.submit(v.viewerId, move.action), { ok: true }, move.kind)
    }
    assert.ok(m.outcome)
  }
})
