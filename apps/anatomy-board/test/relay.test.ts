import assert from 'node:assert/strict'
import { test } from 'node:test'
import { newInvite, newKey } from '../src/invites.js'
import { address } from '../src/relay.js'
import { Room } from '../src/room.js'

test('Личные каналы комнаты доставляют приглашённому игроку его стол, а ведущему — выбранный ход', () => {
  const key = newKey(), first = newInvite(key), second = newInvite(key)
  const host = address(first, key), guest = address(first), neighbor = address(second)
  const room = new Room(['rick', 'morty', 'annie'], new Set(), true, 'annie', 2)
  room.setPresent('rick', true)
  room.setPresent('morty', true)
  room.start()
  const frame = room.frame('rick')
  const event = JSON.parse(JSON.stringify(host.seal(frame)))
  assert.ok(!JSON.stringify(event).includes('viewerId'))
  assert.ok(!JSON.stringify(event).includes(key))
  assert.deepEqual(guest.open(event), JSON.parse(JSON.stringify(frame)))
  assert.equal(neighbor.open(event), undefined)
  const choice = { id: frame.view!.moves[0]!.id, revision: frame.revision }
  const reply = JSON.parse(JSON.stringify(guest.seal(choice)))
  assert.deepEqual(host.open(reply), choice)
  assert.equal(address(second, key).open(reply), undefined)
})

test('У разных комнат свои приглашения и адреса ведущих', () => {
  const key = newKey(), otherKey = newKey()
  const first = newInvite(key), second = newInvite(otherKey)
  const message = address(first).seal({ version: 1 })
  assert.equal(address(second, otherKey).open(message), undefined)
  assert.equal(address(first, otherKey).open(message), undefined)
})
