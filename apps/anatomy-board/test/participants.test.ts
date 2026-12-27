import assert from 'node:assert/strict'
import { test } from 'node:test'
import { startGame } from '../src/game.js'
import { computerTurn, handoff, loadParty, saveParty, spectator } from '../src/participants.js'
import { lobby } from '../src/screens.js'
import { table } from '../src/table.js'
import { flights, spectatorFlights } from '../src/transitions.js'

test('Управление привязано к герою, в команде остаётся хотя бы один человек', () => {
  const team = ['annie', 'morty', 'rick']
  const bots = new Set(['rick', 'annie'])
  const m = startGame(team, false, 82)
  const saved = saveParty(m, bots)
  const restored = loadParty(JSON.parse(JSON.stringify(saved)))
  assert.deepEqual(restored.bots, bots)
  assert.deepEqual(restored.match.save(), m.save())
  assert.ok(!('bots' in m.save()))
  for (const invalid of [team, ['bloom'], ['rick', 'rick'], 'annie', [0], null])
    assert.throws(() => loadParty({ ...saved, bots: invalid }))
  const html = lobby(team, false, bots)
  assert.equal(html.match(/data-bot=/g)?.length, 3)
  assert.match(html, /data-bot="morty" aria-pressed="false"/)
  assert.match(html, /data-bot="annie" aria-pressed="true"/)
  assert.doesNotMatch(html, /data-ui="start" disabled/)
  assert.match(lobby(team, false, new Set(team)), /data-ui="start" disabled/)
})

test('При обмене ход принадлежит Рику, компьютер отвечает за Морти, затем экран получает Энни', () => {
  const m = startGame(['rick', 'morty', 'annie'], true, 2)
  const bots = new Set(['morty'])
  for (const kind of ['stay', 'build', 'accept', 'passTile']) {
    const v = m.getView(m.actorId)
    assert.equal(computerTurn(v, bots), false)
    const move = v.moves.find(x => x.kind === kind && (kind !== 'build' || x.tile === 'clot' && !x.focus))!
    assert.ok(m.submit(v.viewerId, move.action).ok)
  }
  const { match, bots: restored } = loadParty(saveParty(m, bots))
  const v = match.getView(match.actorId)
  assert.equal(v.owner, 0)
  assert.equal(v.active, 1)
  assert.ok(computerTurn(v, restored))
  assert.ok(!handoff(v, restored))
  const publicView = spectator(v)
  assert.ok(v.players[1]!.plan && v.players[1]!.hand.length && v.moves.length)
  assert.ok(publicView.players.every(p => !p.hand.length && !p.plan))
  assert.equal(publicView.decision, null)
  assert.deepEqual(publicView.zones, { hand: [] })
  assert.deepEqual(publicView.moves, [])
  const markup = table(publicView, {}, { bots: restored })
  assert.match(markup, /computer-turn/)
  assert.doesNotMatch(markup, /data-tile=|data-move=|data-ui="plan"|Ваша рука/)
  assert.ok(match.submit(v.viewerId, v.moves[0]!.action).ok)
  const next = match.getView(match.actorId)
  assert.equal(next.active, 2)
  assert.ok(handoff(next, restored))
  assert.ok(!handoff(next, new Set(['rick', 'morty'])))
})

test('Зритель видит рубашки при доборе и сбросе компьютера, постройка открыта', () => {
  const match = startGame(['rick', 'morty'], true, 0)
  function play(kind: string) {
    const id = match.actorId, v = match.getView(id)
    const m = v.moves.find(x => x.kind === kind)!
    assert.ok(match.submit(id, m.action).ok)
    return spectatorFlights(flights(v, m, match.getView(id)), v.active)
  }
  play('stay')
  const draws = play('draw')
  assert.equal(draws.length, 2)
  for (const f of draws) {
    assert.equal(f.from, 'deck')
    assert.equal(f.to, 'seat:0')
    assert.equal(f.id, '')
    assert.equal(f.sprite, 'back')
  }
  const [discard, built] = spectatorFlights([
    { from: 'tile:focus', to: 'discard', sprite: 'square', id: 'focus', at: 0, duration: 100 },
    { from: 'tile:clot', to: 'cell:1,0', sprite: 'square', id: 'clot', at: 0, duration: 100 },
  ], 1)
  assert.equal(discard!.id, '')
  assert.equal(discard!.sprite, 'back')
  assert.equal(discard!.from, 'seat:1')
  assert.equal(built!.id, 'clot')
  assert.equal(built!.from, 'seat:1')
})
