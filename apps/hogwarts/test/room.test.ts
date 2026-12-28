import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { HeroId } from '../src/game.js'
import { isFrame, roomNetwork } from '../src/online.js'
import { Room } from '../src/room.js'
import { playerCount } from '../src/rules.js'

const roster: HeroId[] = ['harry', 'ron', 'hermione', 'neville']
const { createHost } = roomNetwork(token => token)

function received(room: Room, guest: HeroId, animate = false) {
  const frame: unknown = JSON.parse(JSON.stringify(room.frame(guest, animate)))
  assert.ok(isFrame(frame), 'Неверное представление для гостя ' + guest)
  return frame
}

test('Для сетевой комнаты нужны известные герои и допустимая сложность', () => {
  const setup = { team: ['harry', 'ron'], host: 'ron', settings: { difficulty: 0 }, seed: 1 }
  assert.throws(() => createHost({ ...setup, team: ['other', 'ron'] }))
  assert.throws(() => createHost({ ...setup, settings: { difficulty: 4 } }))
  assert.throws(() => createHost({ ...setup, team: ['ron'] }))
})

test('Ведущий выбирает любое место, все гости нужны для старта, первым ходит герой с первого места', () => {
  for (let count = playerCount.min; count <= playerCount.max; count++) {
    const team = roster.slice(0, count)
    const room = new Room(team, 3, 'ron', 0)
    assert.doesNotThrow(() => createHost({ team, host: 'ron', settings: { difficulty: 3 }, seed: 0 }))
    assert.ok(!room.start())
    for (const guest of room.guests) room.setPresent(guest, true)
    const lobby = received(room, 'harry')
    assert.equal(lobby.status.difficulty, 3)
    assert.equal(lobby.view, undefined)
    assert.ok(room.start())
    const { view: v, revision } = received(room, 'harry')
    assert.ok(v)
    assert.equal(v.viewerId, 'p1')
    assert.equal(v.moves[0]!.kind, 'dark')
    assert.equal(v.players.length, count)
    assert.ok(v.players.every(p => p.hand.length === 5 && p.deck === 5))
    for (const key of ['initialSeed', 'rng', 'commands', 'queue', 'pending']) assert.ok(!(key in v))
    for (const key of ['events', 'villains', 'stock', 'locations', ...v.players.map(p => p.id + ':deck')])
      assert.ok(!(key in v.zones))
    const id = v.moves[0]!.id
    assert.ok(!room.play('ron', revision, id))
    assert.ok(!room.play('harry', revision, 'unknown'))
    assert.ok(room.play('harry', revision, id))
    assert.ok(!room.play('harry', revision, id))
    const update = received(room, 'harry', true)
    assert.equal(update.revision, revision + 1)
    assert.deepEqual(update.move, v.moves[0])
    assert.ok(update.view!.history.some(e => e.kind === 'cardDrawn' && e.fromZoneId === 'events'))
    assert.deepEqual(update.view!.history, room.frame('ron', true).view!.history)
    assert.deepEqual(received(room, 'harry').view!.history, [])
    assert.equal(received(room, 'harry').move, undefined)
  }
})

test('При переподключении во время выбора восстанавливаются адресат и версия, анимация не повторяется', () => {
  let room = new Room(['harry', 'ron'], 0, 'ron', 0)
  room.setPresent('harry', true)
  assert.ok(room.start())
  for (let i = 0; i < 4; i++) {
    const { view, revision } = received(room, 'harry')
    assert.ok(room.play('harry', revision, view!.moves[0]!.id))
  }
  const choice = received(room, 'harry')
  assert.equal(choice.view!.decision?.status, 'choose')
  const waiting = room.frame('ron').view!
  assert.equal(waiting.decision?.status, 'waiting')
  assert.deepEqual(waiting.moves, [])
  const option = choice.view!.moves[0]!.id
  assert.ok(!room.play('ron', choice.revision, option))
  const save = JSON.parse(JSON.stringify(room.save()))
  assert.throws(() => Room.restore({ ...save, started: false }))
  assert.throws(() => Room.restore({ ...save, host: 'neville' }))
  room = Room.restore(save)
  assert.ok(!room.ready)
  assert.ok(!room.play('harry', choice.revision, option))
  room.setPresent('harry', true)
  assert.deepEqual(received(room, 'harry', true), choice)
  assert.ok(room.play('harry', choice.revision, option))
  const next = received(room, 'harry', true)
  assert.equal(next.move?.kind, 'choice')
  assert.equal(next.revision, choice.revision + 1)
  assert.ok(!next.view!.history.some(e => e.kind === 'cardDrawn' && e.fromZoneId === 'events'))
})

test('Гость проверяет состав, данные карт и команд до показа стола', () => {
  const room = new Room(['harry', 'ron'], 1, 'ron', 1)
  room.setPresent('harry', true)
  room.start()
  const frame = received(room, 'harry')
  const v = frame.view!
  assert.ok(!isFrame(room.frame('ron')))
  for (const status of [{ difficulty: 4 }, { team: ['harry', 'harry'] }, { me: 'ron' }])
    assert.ok(!isFrame({ ...frame, status: { ...frame.status, ...status } }))
  for (const view of [{ viewerId: 'p2' }, { location: 9 }, { active: 2 }, { villain: 'missing' },
    { event: 'missing' }, { log: ['<b>'] }, { moves: [{}] }, { history: [null] }, { decision: {} },
    { zones: { ...v.zones, 'p1:deck': ['c1'] } },
    { market: v.market.map(() => 'missing') }, { players: v.players.map(p => ({ ...p, hand: ['missing'] })) }])
    assert.ok(!isFrame({ ...frame, view: { ...v, ...view } }))
  assert.ok(!isFrame({ ...frame, move: { ...v.moves[0], action: null } }))
})

test('Команда проходит до победы и поражения, включая вынужденные сбросы и переход хода между устройствами', () => {
  for (const win of [true, false]) {
    const room = new Room(['harry', 'ron'], 0, 'ron', 0)
    room.setPresent('harry', true)
    room.start()
    let guest = received(room, 'harry')
    const actors = new Set<string>()
    let discarded = false
    while (!guest.view!.result && guest.revision < 400) {
      const actor = guest.view!.players[guest.view!.active]!.hero
      actors.add(actor)
      const v = actor === 'harry' ? guest.view! : room.frame(actor).view!
      const move = (!win && v.moves.find(m => m.kind === 'end')) || v.moves[0]!
      if (move.kind === 'discard') discarded = true
      assert.ok(room.play(actor, guest.revision, move.id))
      guest = received(room, 'harry', true)
      assert.equal(guest.move?.id, move.id)
    }
    assert.equal(actors.size, 2)
    assert.ok(discarded)
    assert.equal(guest.view!.result, win ? 'victory' : 'defeat')
    assert.deepEqual(guest.view!.moves, [])
    assert.equal(room.frame('ron').view!.result, guest.view!.result)
    assert.ok(!room.play('harry', guest.revision, guest.move!.id))
  }
})
