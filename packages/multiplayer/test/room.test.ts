import assert from 'node:assert/strict'
import { test } from 'node:test'
import { HostedRoom, isRoomFrame } from '../src/index.js'

// A secret vote changes the position without adding a public log entry.
class VoteRoom extends HostedRoom<{ log: string[]; seat: number }, { mode: string }> {
  private votes: number[] = []
  constructor(host = 'b', bots = new Set(['c'])) {
    super({ team: ['a', 'b', 'c'], host, bots, settings: { mode: 'vote' } })
  }
  protected apply(seat: number, id: string) {
    if (seat !== this.votes.length || id !== 'vote') return false
    this.votes.push(seat)
    return true
  }
  protected botMove() { return this.votes.length === 2 ? { seat: 2, id: 'vote' } : undefined }
  protected project(seat: number) { return { view: { log: [], seat } } }
  protected snapshot() { return { votes: [...this.votes] } }
}

test('Для старта нужны ведущий и все гости. Места компьютера не принимают подключения', () => {
  assert.throws(() => new VoteRoom('unknown'))
  assert.throws(() => new VoteRoom('c'))
  assert.throws(() => new VoteRoom('b', new Set(['a', 'c'])))
  assert.throws(() => new VoteRoom('b', new Set(['unknown'])))
  const room = new VoteRoom()
  assert.deepEqual(room.guests, ['a'])
  for (const id of ['unknown', 'c']) {
    room.setPresent(id, true)
    assert.throws(() => room.frame(id))
  }
  assert.ok(!room.start())
  room.setPresent('a', true)
  assert.equal(room.frame('a').view, undefined)
  assert.ok(!room.play('a', 0, 'vote'))
  assert.ok(room.start())
  assert.ok(!room.start())
  assert.equal(room.frame('a').view!.seat, 0)
  assert.equal(room.frame('b').view!.seat, 1)
})

test('Версия считает принятые команды, даже если журнал пуст. Во время паузы ходы запрещены', () => {
  const room = new VoteRoom()
  room.setPresent('a', true)
  room.start()
  assert.ok(!room.play('b', 0, 'vote'))
  assert.ok(!room.play('a', 0, 'unknown'))
  assert.ok(room.play('a', 0, 'vote'))
  assert.ok(!room.play('b', 0, 'vote'))
  room.setPresent('a', false)
  assert.ok(!room.play('b', 1, 'vote'))
  room.setPresent('a', true)
  assert.ok(room.play('b', 1, 'vote'))
  assert.ok(!room.play('c', 2, 'vote'))
  assert.equal(room.frame('a').revision, 2)
  assert.deepEqual(room.frame('a').view, { log: [], seat: 0 })
  assert.ok(room.botTurn && room.playBot())
  assert.equal(room.frame('a').revision, 3)
  assert.deepEqual(room.save(), { host: 'b', started: true, party: { votes: [0, 1, 2] } })
})

test('Состав в кадре гостя проверяется по ограничениям конкретной игры', () => {
  const room = new VoteRoom()
  room.setPresent('a', true)
  const frame = room.frame('a')
  const valid = (value: unknown, min = 2, max = 4): boolean =>
    isRoomFrame(value, { min, max }, id => ['a', 'b', 'c'].includes(id))
  assert.ok(valid(frame))
  assert.ok(!valid(frame, 2, 2))
  assert.ok(!valid(frame, 4, 5))
  assert.ok(!valid(room.frame('b')))
  assert.ok(!valid({ ...frame, view: { log: [] } }))
  assert.ok(!valid({ ...frame, revision: 1 }))
  assert.ok(!valid({ ...frame, revision: 1.5 }))
  for (const bad of [
    { team: ['a', 'b', 'c', 'd'] }, { team: ['a', 'b', 'c', 'c'] }, { bots: ['a'] },
    { present: ['a'] }, { present: ['b'] }, { present: ['a', 'a', 'b'] }, { me: 'b' },
  ]) assert.ok(!valid({ ...frame, status: { ...frame.status, ...bad } }))
  room.start()
  const started = room.frame('a')
  assert.ok(valid(started))
  assert.ok(!valid({ ...started, view: { log: ['<b>'] } }))
  assert.ok(!valid({ ...started, view: { log: [1] } }))
})
