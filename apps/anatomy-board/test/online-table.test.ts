import assert from 'node:assert/strict'
import { test } from 'node:test'
import { startGame } from '../src/game.js'
import { previewMove } from '../src/preview.js'
import { onlineCanAct, table } from '../src/table.js'

const online = { host: false, connected: true, sending: false }
const visibleCards = (html: string) => [...html.matchAll(/data-tile="([^"]+)"/g)].map(m => m[1])

test('Участник видит свою руку и план во время чужого хода, в том числе хода компьютера', () => {
  const m = startGame(['rick', 'morty'], true, 0)
  const v = m.getView('p2')
  assert.ok(!onlineCanAct(v, online))
  assert.ok(v.players[1]!.hand.length && v.players[1]!.plan)
  for (const computer of [false, true]) {
    const html = table(v, {}, { online, bots: new Set(computer ? ['rick'] : []) })
    assert.deepEqual(visibleCards(html), v.players[1]!.hand)
    assert.match(html, /data-seat="1"[^]*?class="my-seat">Вы</)
    assert.equal(html.match(/class="my-seat"/g)?.length, 1)
    assert.match(html, /data-ui="plan"/)
    assert.match(html, /data-ui="log"/)
    assert.match(html, /data-cell=/)
    assert.match(html, computer ? /Играет компьютер · Рик/ : /Сейчас ходит Рик/)
    assert.doesNotMatch(html, /data-move=|data-ui="(shift|cancel|bot-speed|bot-pause|room)"/)
  }
})

test('Потеря связи и отправка хода блокируют действия и выбранные цели, сохраняя руку', () => {
  const m = startGame(['rick', 'morty'], true, 0)
  const initial = m.getView('p1')
  const host = { ...online, host: true }
  assert.ok(onlineCanAct(initial, host))
  assert.match(table(initial, {}, { online: host }), /data-move=/)
  assert.ok(m.submit('p1', initial.moves.find(x => x.kind === 'stay')!.action).ok)
  const v = m.getView('p1')
  const selected = { tile: v.moves.find(x => x.kind === 'build' && !x.focus)!.tile! }
  const canPlay = table(v, selected, { online: host })
  assert.match(canPlay, /class="cell [^"]*hot/)
  assert.match(canPlay, /data-ui="cancel"/)
  for (const state of [{ ...host, sending: true }, { ...host, connected: false }]) {
    assert.ok(!onlineCanAct(v, state))
    const html = table(v, selected, { online: state })
    assert.deepEqual(visibleCards(html), v.players[0]!.hand)
    assert.match(html, /data-ui="plan"/)
    assert.doesNotMatch(html, /data-move=|data-ui="(cancel|shift)"|class="(cell|card) [^"]*(hot|legal|chosen)/)
    assert.match(html, state.connected ? /Отправляем ваш ход/ : /Связь прервана/)
    assert.equal(html.includes('data-ui="room"'), !state.connected)
  }
  const delayed = table(v, selected, { online: { host: false, connected: false, sending: true } })
  assert.match(delayed, /Ведущий ещё не подтвердил ход/)
  assert.match(delayed, /data-ui="room-retry"/)
  assert.doesNotMatch(delayed, /data-move=/)
})

test('Ожидающий гость видит постройку без очков и реакции, отказ возвращает исходную руку и действия', () => {
  const m = startGame(['rick', 'morty', 'annie'], true, 2)
  const stay = m.getView('p1').moves.find(x => x.kind === 'stay')!
  assert.ok(m.submit('p1', stay.action).ok)
  const v = m.getView('p1')
  const build = v.moves.find(x => x.kind === 'build' && x.tile === 'clot' && !x.focus)!
  const preview = previewMove(v, build.id)!
  const pending = table(v, {}, { online: { ...online, sending: true }, preview })
  assert.match(pending, /pending-move/)
  assert.ok(pending.includes(`data-cell="${build.cell}"`))
  assert.ok(pending.includes(build.label))
  assert.match(pending, /Ждём подтверждения/)
  assert.ok(pending.includes(`data-score="0">${v.players[0]!.points}<`))
  assert.doesNotMatch(pending, /data-move=|class="reaction"|data-tile="clot"|class="card [^"]*legal/)
  const restored = table(v, {}, { online })
  assert.deepEqual(visibleCards(restored), v.players[0]!.hand)
  assert.ok(visibleCards(restored).includes('clot'))
  assert.match(restored, /data-move=/)
  assert.doesNotMatch(restored, /pending-move|Ждём подтверждения/)
})

test('При задержке добора рубашки остаются закрытыми и доступно восстановление связи', () => {
  const m = startGame(['rick', 'morty'], true, 0)
  assert.ok(m.submit('p1', m.getView('p1').moves.find(x => x.kind === 'stay')!.action).ok)
  const v = m.getView('p1')
  const preview = previewMove(v, v.moves.find(x => x.kind === 'draw')!.id)!
  const html = table(v, {}, { online: { ...online, connected: false, sending: true }, preview })
  assert.deepEqual(visibleCards(html), v.players[0]!.hand)
  assert.equal(html.match(/class="card pending-back"/g)?.length, 2)
  assert.match(html, /data-ui="room-retry"/)
  assert.doesNotMatch(html, /data-move=|class="card [^"]*legal/)
})

test('Во время обмена отвечает следующий участник, даже если ход всё ещё принадлежит ведущему', () => {
  const m = startGame(['rick', 'morty', 'annie'], true, 2)
  for (const kind of ['stay', 'build', 'accept', 'passTile']) {
    const v = m.getView(m.actorId)
    const move = v.moves.find(x => x.kind === kind && (kind !== 'build' || x.tile === 'clot' && !x.focus))!
    assert.ok(m.submit(v.viewerId, move.action).ok)
  }
  const owner = m.getView('p1'), responder = m.getView('p2')
  const host = { ...online, host: true }
  assert.equal(owner.owner, 0)
  assert.equal(owner.active, 1)
  assert.ok(!onlineCanAct(owner, host))
  assert.ok(onlineCanAct(responder, online))
  const waiting = table(owner, {}, { online: host })
  assert.match(waiting, /Сейчас отвечает Морти/)
  assert.doesNotMatch(waiting, /Сделайте выбор|data-move=|class="card [^"]*legal/)
  assert.deepEqual(visibleCards(waiting), owner.players[0]!.hand)
  const choosing = table(responder, {}, { online })
  assert.match(choosing, /Сделайте выбор/)
  assert.match(choosing, /class="card [^"]*legal/)
  assert.deepEqual(visibleCards(choosing), responder.players[1]!.hand)
})
