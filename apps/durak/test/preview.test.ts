import assert from 'node:assert/strict'
import { test } from 'node:test'
import { startGame } from '../src/game.js'
import { projectPending } from '../src/preview.js'

test('Гость сразу видит известные перемещения, но ждёт ведущего для добора, смены хода и исхода', () => {
  const match = startGame(52, 4)
  const actor = () => match.getView(match.getView('p1').actorId!)
  const before = actor()
  const lead = before.moves.find(m => {
    const card = before.hand.find(c => c.id === m.cardId)!
    const rival = match.getView(before.viewerId === 'p1' ? 'p2' : 'p1')
    return rival.hand.some(c => c.suit === card.suit && c.rank > card.rank)
  })!
  const preview = projectPending(before, lead.id)
  assert.equal(preview.hand.length, 5)
  assert.equal(preview.table[0]!.id, lead.cardId)
  assert.deepEqual(preview.moves, [])
  assert.equal(preview.actorId, before.actorId)
  assert.deepEqual(actor(), before)
  assert.equal(match.revision, 0)
  assert.ok(match.submit(before.viewerId, lead.id))
  const defence = actor()
  const take = projectPending(defence, defence.moves.find(m => m.kind === 'take')!.id)
  assert.equal(take.hand.length, 7)
  assert.equal(take.table.length, 0)
  assert.equal(take.deckCount, 40)
  assert.deepEqual(take.bottom, before.bottom)
  const response = defence.moves.find(m => m.kind === 'defend')!
  assert.ok(match.submit(defence.viewerId, response.id))
  const attack = actor()
  const finish = projectPending(attack, attack.moves.find(m => m.kind === 'finish')!.id)
  assert.equal(finish.discardCount, 2)
  assert.equal(finish.table.length, 0)
  assert.equal(finish.deckCount, 40)
  assert.equal(finish.outcome, null)
  assert.deepEqual(actor(), attack)
  assert.equal(projectPending(attack, lead.id).table.length, 2)
  assert.equal(projectPending(attack), attack)
})

test('Пас переходит к следующему нападающему, карты на столе остаются до «Бито»', () => {
  const match = startGame(36, 0, 4)
  function play(rank: number) {
    const v = match.getView(match.getView('p1').actorId!)
    const card = v.hand.find(c => c.rank === rank && c.suit === 'spades')!
    assert.ok(match.submit(v.viewerId, v.moves.find(m => m.cardId === card.id)!.id))
  }
  play(7)
  play(12)
  const before = match.getView('p4')
  assert.equal(before.canFinish, false)
  const pass = before.moves.find(m => m.kind === 'finish')!
  const preview = projectPending(before, pass.id)
  assert.deepEqual(preview.table, before.table)
  assert.equal(preview.discardCount, 0)
  assert.deepEqual(preview.moves, [])
  assert.ok(match.submit(before.viewerId, pass.id))
  assert.equal(match.getView('p4').actorId, 'p2')
})
