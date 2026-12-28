import assert from 'node:assert/strict'
import { test } from 'node:test'
import { startGame } from '../src/game.js'
import { preview } from '../src/preview.js'

test('Гость сразу видит перемещение выбранной карты, а последствия и журнал ждут ответа ведущего', () => {
  const match = startGame(['harry', 'ron'], 0, 0)
  const checked = new Set<string>()
  for (let i = 0; i < 40; i++) {
    const actor = match.save().turn.playerIds[0]!
    const view = match.getView(actor), p = view.players[view.active]!
    assert.equal(preview(view, 'unknown'), undefined)
    for (const move of view.moves) {
      if (checked.has(move.kind)) continue
      const shown = preview(view, move.id)!
      assert.ok(shown.pending.includes('Ждём подтверждения'))
      const player = shown.view.players[view.active]!
      assert.equal(player.seals, p.seals)
      assert.equal(player.health, p.health)
      assert.equal(player.attack, p.attack)
      assert.equal(shown.view.log, view.log)
      if (move.kind === 'play' || move.kind === 'discard') {
        assert.deepEqual(player.hand, p.hand.filter((_, n) => n !== move.index))
        const pile = move.kind === 'play' ? 'played' : 'discard'
        assert.deepEqual(player[pile], [...p[pile], move.card])
        assert.deepEqual(shown.view.moves, [])
      } else if (move.kind === 'buy') {
        assert.equal(shown.view.market[move.index!], null)
        assert.deepEqual(player.discard, [...p.discard, move.card])
        assert.deepEqual(player.hand, p.hand)
      } else assert.equal(shown.view, view)
      checked.add(move.kind)
    }
    assert.deepEqual(match.getView(actor), view)
    assert.ok(match.submit(actor, view.moves[0]!.action).ok)
  }
  assert.deepEqual(checked, new Set(['play', 'discard', 'buy', 'attack', 'choice', 'dark', 'villain', 'end']))
})
