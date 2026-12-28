import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Room } from '../src/room.js'
import { roomPanel, roomSetup } from '../src/room-ui.js'
import { header, lobby, table } from '../src/screens.js'

const online = { host: false, connected: true, sending: false, info: '' }

test('Личные ссылки доступны только ведущему, для старта нужны все гости', () => {
  const team = ['harry', 'hermione', 'ron'] as const
  assert.match(lobby(['ron'], 0), /data-ui="online"[^>]+disabled/)
  assert.doesNotMatch(lobby([...team], 0), /data-ui="online"[^>]+disabled/)
  assert.equal(roomSetup([...team], 2).match(/data-ui="host\//g)?.length, team.length)
  const room = new Room([...team], 2, 'hermione', 11)
  const invites = { harry: 'https://example.org/#join=first', ron: 'https://example.org/#join=last' }
  const panel = () => roomPanel(room.frame('hermione').status, '', true, invites, false)
  assert.match(panel(), /data-ui="room-start"[^>]+disabled/)
  assert.equal(panel().match(/data-ui="copy\//g)?.length, 2)
  room.setPresent('harry', true)
  assert.match(panel(), /data-ui="room-start"[^>]+disabled/)
  const guest = roomPanel(room.frame('harry').status, '', false, invites, false)
  assert.doesNotMatch(guest, /#join=|data-ui="(copy|room-start)/)
  room.setPresent('ron', true)
  assert.doesNotMatch(panel(), /data-ui="room-start"[^>]+disabled/)
  assert.ok(room.start())
  assert.doesNotMatch(panel(), /data-ui="room-start"/)
  assert.doesNotMatch(roomPanel(room.frame('hermione').status, '', true, invites, true), /#join=/)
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
