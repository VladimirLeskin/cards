import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chooseBotMove } from '../src/bot.js'
import { heroes } from '../src/catalog.js'
import { game } from '../src/engine.js'
import { isFrame } from '../src/online.js'
import { Room } from '../src/room.js'
import { roomPanel, roomSetup } from '../src/room-ui.js'
import { lobby } from '../src/screens.js'

function received(room: Room, hero: string) {
  const data: unknown = JSON.parse(JSON.stringify(room.frame(hero, true)))
  assert.ok(isFrame(data), 'Неверный кадр для ' + hero)
  return data
}

test('Выбор героев, комната и проверка у гостя следуют лимиту партии в обоих режимах', () => {
  const roster = Object.keys(heroes)
  for (const advanced of [false, true]) {
    const { min, max } = game(advanced).playerCount
    for (let size = min; size <= max; size++) {
      const team = roster.slice(0, size)
      const room = new Room(team, new Set(), advanced, team[0]!, 2)
      assert.ok(lobby(team, advanced).includes(`${size} / ${max}`))
      assert.equal(room.guests.length, size - 1)
      for (const guest of room.guests) room.setPresent(guest, true)
      const frame = received(room, team[1]!)
      if (size === max && roster.length > max) {
        const extra = [...team, roster[max]!]
        assert.ok(!isFrame({ ...frame, status: { ...frame.status, team: extra } }))
        assert.throws(() => new Room(extra, new Set(), advanced, team[0]!, 2), { code: 'invalidOptions' })
      }
      assert.ok(room.start())
      for (const guest of room.guests) assert.equal(received(room, guest).view!.players.length, size)
    }
  }
})

test('Ведущий и боты занимают свои места в порядке хода', () => {
  const team = Object.keys(heroes).slice(0, game(true).playerCount.max)
  const bots = new Set(team.slice(2))
  const room = new Room(team, bots, true, team[0]!, 2)
  assert.deepEqual(room.guests, [team[1]])
  assert.match(roomSetup(team, bots, true), /для гостей — 1\./)
  room.setPresent(team[1]!, true)
  assert.ok(room.start())
  assert.equal(received(room, team[1]!).view!.players.length, team.length)
})

test('До старта у ведущего одна ссылка, гость выбирает любого свободного героя из каталога', () => {
  const lobby = {
    settings: { advanced: true }, host: 'rick', bots: ['morty'], slots: ['morty', null, 'rick'],
    me: null, present: ['rick'], ready: false,
  }
  const session = { hosting: false, lobby, closed: false, frame: undefined, info: '', invite: '', picking: undefined }
  const host = { ...session, hosting: true, invite: 'https://example.org/park/#join=room' }
  const wait = roomPanel(host)
  assert.equal(wait.match(/data-ui="copy-room"/g)?.length, 1)
  assert.equal(wait.match(/<input /g)?.length, 1)
  assert.match(wait, /data-ui="room-start"[^>]*disabled/)
  assert.doesNotMatch(wait, /data-ui="pick\//)
  const guest = roomPanel(session)
  assert.equal(guest.match(/data-ui="pick\//g)?.length, Object.keys(heroes).length)
  assert.match(guest, /data-ui="pick\/morty"[^>]*disabled/)
  assert.match(guest, /data-ui="pick\/rick"[^>]*disabled/)
  assert.doesNotMatch(guest, /data-ui="pick\/scout"[^>]*disabled|copy-room|room-start|<input /)
  const pending = roomPanel({ ...session, picking: 'scout' })
  assert.match(pending, /Ждём подтверждения выбора/)
  assert.match(pending, /data-ui="pick\/annie"[^>]*disabled/)
  const full = { ...lobby, slots: ['morty', 'scout', 'rick'], present: ['rick', 'scout'], ready: true }
  const mine = roomPanel({ ...session, lobby: { ...full, me: 'scout' } })
  assert.match(mine, /data-ui="pick\/scout"[^>]*aria-pressed="true"/)
  assert.doesNotMatch(mine, /data-ui="pick\/poncho"[^>]*disabled|Все места заняты/)
  const late = roomPanel({ ...session, lobby: full })
  assert.match(late, /Все места заняты/)
  assert.doesNotMatch(late, /data-ui="pick\//)
  assert.doesNotMatch(roomPanel({ ...host, lobby: full }), /data-ui="room-start"[^>]*disabled/)
  assert.match(roomPanel({ ...host, lobby: full, info: 'Нет связи' }), /data-ui="room-start"[^>]*disabled/)
  const room = new Room(full.slots, new Set(full.bots), true, full.host, 0)
  room.setPresent('scout', true)
  room.start()
  const active = roomPanel({ ...session, lobby: undefined, frame: room.frame('scout') })
  assert.doesNotMatch(active, /pick\/|room-start/)
  assert.match(active, /Разведчица · вы/)
})

test('Гость отклоняет неверный состав, чужие закрытые данные и разметку в полученном кадре', () => {
  const room = new Room(['rick', 'morty', 'annie'], new Set(['morty']), true, 'annie', 2)
  room.setPresent('rick', true)
  const lobby = received(room, 'rick')
  assert.equal(lobby.view, undefined)
  assert.ok(!isFrame(room.frame('annie')))
  room.start()
  const frame = received(room, 'rick'), v = frame.view!
  for (const status of [
    { team: ['rick', 'rick', 'annie'] }, { me: 'annie' }, { host: 'poncho' }, { present: ['annie'] },
    { bots: ['rick'] }, { started: false }, { advanced: 1 }, { bots: ['morty','morty'] },
  ]) assert.ok(!isFrame({ ...frame, status: { ...frame.status, ...status } }))
  for (const view of [
    { active: 3 }, { viewerId: 'p2' }, { moves: {} }, { moves: [null] }, { stats: null }, { result: 'ok' },
    { board: { ['<cell>']: {} } },
    { log: ['Открыта карта <b>'] }, { prompt: 'Сделайте "выбор"' },
    { players: v.players.map((p, i) => i ? { ...p, hand: ['clot'] } : p) },
    { players: v.players.map((p, i) => i ? { ...p, plan: 'red-blue' } : p) },
  ]) assert.ok(!isFrame({ ...frame, view: { ...v, ...view } }))
  for (const data of [null, [], {}, { ...frame, revision: 1.5 }, { ...frame, view: undefined },
    { ...frame, flights: {} }, { ...frame, notice: { title: '&lt;' } }]) assert.ok(!isFrame(data))
})

function play(room: Room, hero: string, kind: string) {
  const { view, revision } = room.frame(hero)
  const move = view!.moves.find(m => m.kind === kind && (kind !== 'build' || m.tile === 'clot' && !m.focus))!
  assert.ok(room.play(hero, revision, move.id))
  return move
}

test('До старта виден только состав, а после старта можно сделать только свой актуальный ход', () => {
  const team = ['rick', 'morty', 'annie']
  assert.throws(() => new Room(team, new Set(['rick']), false, 'rick', 2))
  assert.throws(() => new Room(team, new Set(['morty', 'annie']), false, 'rick', 2))
  const room = new Room(team, new Set(['morty']), true, 'annie', 2)
  assert.deepEqual(room.guests, ['rick'])
  for (const id of ['morty', 'unknown']) room.setPresent(id, true)
  assert.ok(!room.start())
  assert.throws(() => room.frame('morty'))
  room.setPresent('rick', true)
  assert.equal(room.frame('rick').view, undefined)
  assert.ok(!room.play('rick', 0, 'm6-0'))
  assert.ok(room.start())
  assert.ok(!room.start())
  const { view, revision } = room.frame('rick')
  const id = view!.moves[0]!.id
  assert.ok(!room.play('annie', revision, id))
  assert.ok(!room.play('someone', revision, id))
  assert.ok(!room.play('rick', revision, 'wrong'))
  assert.ok(!room.playBot())
  assert.ok(room.play('rick', revision, id))
  const next = room.frame('rick')
  assert.equal(next.revision, revision + 1)
  assert.ok(!room.play('rick', revision, next.view!.moves[0]!.id))
  assert.deepEqual(room.frame('rick'), next)
})

test('Руки, планы и анимация добора видны только своему игроку, полный снимок остаётся у ведущего', () => {
  const room = new Room(['rick', 'morty'], new Set(), true, 'morty', 0)
  room.setPresent('rick', true)
  room.start()
  play(room, 'rick', 'stay')
  play(room, 'rick', 'draw')
  const actor = room.frame('rick', true), other = room.frame('morty', true)
  for (const frame of [actor, other]) {
    const v = frame.view!
    assert.deepEqual(v.history, [])
    for (const p of v.players) {
      assert.equal(!!p.plan, p.id === v.viewerId)
      assert.equal(p.hand.length, p.id === v.viewerId ? p.count : 0)
    }
    assert.deepEqual(v.zones, { hand: v.players.find(p => p.id === v.viewerId)!.hand })
    assert.doesNotMatch(JSON.stringify(frame), /"initialSeed"|"commands"|"rng"|"pending"|"queue"/)
  }
  assert.equal(actor.flights!.length, 2)
  assert.ok(actor.flights!.every(f => f.sprite === 'square' && f.id && f.to === 'tile:' + f.id))
  assert.equal(other.flights!.length, 2)
  assert.ok(other.flights!.every(f => f.sprite === 'back' && !f.id && f.to === 'seat:0'))
  assert.deepEqual(actor.notice, other.notice)
  assert.equal(room.frame('rick').flights, undefined)
})

test('Закрытый обмен приостанавливается при разрыве связи и продолжается с нужного участника', () => {
  let room = new Room(['rick', 'morty', 'annie'], new Set(['morty']), true, 'annie', 2)
  room.setPresent('rick', true)
  room.start()
  play(room, 'rick', 'stay')
  play(room, 'rick', 'build')
  assert.equal(room.frame('annie').view!.reaction, null)
  assert.ok(!room.frame('annie', true).flights!.some(f => f.sprite === 'reaction'))
  play(room, 'rick', 'accept')
  assert.equal(received(room, 'rick').view!.decision?.status, 'choose')
  const chosen = play(room, 'rick', 'passTile')
  assert.equal(received(room, 'rick').view!.decision?.status, 'waiting')
  const spectator = room.frame('annie', true)
  assert.equal(spectator.revision, 4)
  assert.equal(spectator.view!.owner, 0)
  assert.equal(spectator.view!.active, 1)
  assert.deepEqual(spectator.view!.moves, [])
  assert.ok(!JSON.stringify(spectator).includes(chosen.tile!))
  assert.deepEqual(spectator.flights!.map(f => f.from), ['seat:0'])
  assert.ok(room.botTurn)
  assert.ok(!room.play('morty', 4, 'd90-p2-0'))
  const saved = JSON.parse(JSON.stringify(room.save()))
  assert.throws(() => Room.restore({ ...saved, started: false }))
  room = Room.restore(saved)
  assert.deepEqual(room.frame('annie').status.present, ['annie'])
  assert.ok(room.started && !room.botTurn && !room.playBot())
  room.setPresent('rick', true)
  assert.ok(room.playBot())
  assert.ok(!room.playBot())
  const next = room.frame('annie')
  assert.equal(next.revision, 5)
  assert.equal(next.view!.active, 2)
  room.setPresent('rick', false)
  assert.ok(!room.play('annie', next.revision, next.view!.moves[0]!.id))
  room.setPresent('rick', true)
  const passed = play(room, 'annie', 'passTile')
  assert.ok(received(room, 'rick').view!.players[0]!.hand.includes(passed.tile!))
})

for (const advanced of [false, true]) test('Все кадры смешанной партии проходят проверку до итога · ' +
  (advanced ? 'продвинутый режим' : 'базовый режим'), () => {
  const room = new Room(['scout', 'poncho', 'annie', 'morty'], new Set(['scout', 'annie']), advanced, 'morty', 2)
  room.setPresent('poncho', true)
  room.start()
  for (let i = 0; i < 350; i++) {
    const { view, revision } = received(room, 'poncho')
    if (view!.result) break
    if (room.botTurn) {
      assert.ok(room.playBot())
      continue
    }
    const hero = view!.players[view!.active]!.hero
    const actor = hero === 'poncho' ? view! : room.frame(hero).view!
    assert.ok(room.play(hero, revision, chooseBotMove(actor).id))
  }
  const outcome = room.frame('morty').view!.result
  assert.ok(outcome)
  assert.deepEqual(received(room, 'poncho').view!.result, outcome)
  assert.ok(!room.playBot())
  assert.ok(!room.play('morty', room.frame('morty').revision, 'm1-0'))
})
