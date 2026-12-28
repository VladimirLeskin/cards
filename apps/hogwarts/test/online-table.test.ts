import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Room } from '../src/room.js'
import { roomPanel, roomSetup } from '../src/room-ui.js'
import { header, lobby, table } from '../src/screens.js'

const online = { host: false, connected: true, sending: false, info: '' }

const host = { hosting: true, closed: false, info: '', invite: 'https://example.org/#join=room' }
const guest = { ...host, hosting: false }
const lobbyState = {
  host: 'hermione', bots: [], me: 'hermione', slots: [null, 'hermione', null],
  present: ['hermione'], settings: { difficulty: 2 }, ready: false,
}

test('Ведущий отправляет одну ссылку всем гостям и запускает только готовую комнату', () => {
  const team = ['harry', 'hermione', 'ron'] as const
  assert.match(lobby(['ron'], 0), /data-ui="online"[^>]+disabled/)
  assert.doesNotMatch(lobby([...team], 0), /data-ui="online"[^>]+disabled/)
  assert.equal(roomSetup([...team], 2).match(/data-ui="host\//g)?.length, team.length)
  const panel = roomPanel({ ...host, lobby: lobbyState })
  assert.match(panel, /data-ui="room-start"[^>]+disabled/)
  assert.equal(panel.match(/data-ui="copy-room"/g)?.length, 1)
  assert.equal(panel.match(/#join=room/g)?.length, 1)
  assert.equal(panel.match(/Свободное место/g)?.length, 2)
  assert.doesNotMatch(panel, /data-ui="pick\//)
  const ready = { ...lobbyState, slots: [...team], present: [...team], ready: true }
  assert.doesNotMatch(roomPanel({ ...host, lobby: ready }), /data-ui="room-start"[^>]+disabled/)
  assert.match(roomPanel({ ...host, lobby: ready, info: 'Нет связи' }), /data-ui="room-start"[^>]+disabled/)
  assert.doesNotMatch(roomPanel({ ...host, lobby: ready, closed: true }), /#join=|data-ui="room-start"/)
})

test('Гость выбирает любого свободного героя из четырёх и может сменить его до старта', () => {
  const lobby = { ...lobbyState, me: null }
  const panel = roomPanel({ ...guest, lobby })
  assert.doesNotMatch(panel, /#join=|data-ui="(copy|room-start)/)
  assert.equal(panel.match(/data-ui="pick\//g)?.length, 4)
  assert.match(panel, /data-ui="pick\/hermione"[^>]+disabled/)
  assert.doesNotMatch(panel, /data-ui="pick\/neville"[^>]+disabled/)
  const pending = roomPanel({ ...guest, lobby, picking: 'neville' })
  assert.equal(pending.match(/data-ui="pick\/[^>]+disabled/g)?.length, 4)
  const chosen = roomPanel({ ...guest, lobby: { ...lobby, me: 'neville',
    slots: ['neville', 'hermione', 'ron'], present: ['neville', 'hermione', 'ron'], ready: true } })
  assert.match(chosen, /data-ui="pick\/neville" aria-pressed="true" disabled/)
  assert.match(chosen, /data-ui="pick\/ron"[^>]+disabled/)
  assert.doesNotMatch(chosen, /data-ui="pick\/harry"[^>]+disabled/)
  assert.match(chosen, /Невилл<\/strong>\s*<span[^>]*>Ваше место/)
})

test('Лишнего гостя предупреждают о занятых местах, а после старта выбор скрыт', () => {
  const team = ['harry', 'hermione', 'ron'] as const
  const full = { ...lobbyState, slots: [...team], me: null, present: [...team], ready: true }
  const panel = roomPanel({ ...guest, lobby: full })
  assert.match(panel, /Все места заняты/)
  assert.doesNotMatch(panel, /data-ui="pick\//)
  const room = new Room([...team], 2, 'hermione', 11)
  room.setPresent('harry', true)
  room.setPresent('ron', true)
  assert.ok(room.start())
  const restored = roomPanel({ ...guest, frame: room.frame('ron') })
  assert.match(restored, /Рон · вы/)
  assert.doesNotMatch(restored, /data-ui="(pick\/|room-start|copy-room)/)
})

test('Все видят карты, но подать команду может только отвечающий игрок с подключённого места', () => {
  const room = new Room(['harry', 'ron'], 0, 'ron', 0)
  room.setPresent('harry', true)
  room.start()
  const v = room.frame('harry').view!
  const other = table(room.frame('ron').view!, { ...online, host: true })
  assert.match(other, /Сейчас ходит Гарри/)
  assert.equal(other.match(/class="my-seat"/g)?.length, 1)
  assert.equal(other.match(/data-hand=/g)?.length, v.players[0]!.hand.length)
  assert.doesNotMatch(other, /data-move=/)
  assert.match(table(v, online), /data-move=/)
  const pending = table(v, { ...online, sending: true, pending: 'Открываем событие…' })
  assert.match(pending, /Открываем событие/)
  assert.doesNotMatch(pending, /data-move=/)
  const offline = table(v, { ...online, connected: false, info: 'Нет связи с ведущим.' })
  assert.match(offline, /data-ui="room-retry"/)
  assert.doesNotMatch(offline, /data-move=/)
  assert.match(table(v, online), /data-move=/)
  assert.match(header(true, true), /data-ui="room"/)
  assert.doesNotMatch(header(true, true), /data-ui="restart"/)
  assert.match(header(true), /data-ui="restart"/)
  assert.doesNotMatch(table(v), /class="my-seat"/)
})
