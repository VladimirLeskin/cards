import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { setImmediate as settled } from 'node:timers/promises'
import { createSaves, type Cloud } from '../src/saves.js'

function storage(t: TestContext) {
  const local = new Map<string, string>()
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (key: string) => local.get(key) ?? null,
    setItem: (key: string, value: string) => local.set(key, value),
    removeItem: (key: string) => local.delete(key),
  } })
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'localStorage', old)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  const warnings: string[] = []
  const remote = new Map<string, string>()
  const writes: unknown[] = []
  const cloud: Cloud = {
    scope: 'player',
    read: async key => remote.get(key) ?? null,
    async write(key, value) { writes.push(JSON.parse(value).data); remote.set(key, value) },
  }
  function open(provider = async () => cloud) {
    const s = createSaves(provider, msg => warnings.push(msg))
    t.after(() => s.stop())
    return s
  }
  return { local, remote, writes, warnings, cloud, open }
}

test('В браузере читается прежний JSON, запись сразу доступна, очистка удаляет ключ', async t => {
  const { local } = storage(t)
  const { api } = createSaves(undefined, assert.fail)
  local.set('game.1', '{"legacy":true}')
  assert.deepEqual(await api.load('game.1'), { legacy: true })
  await api.save('game.1', { turn: 1 })
  assert.equal(local.get('game.1'), '{"turn":1}')
  await api.clear('game.1')
  assert.equal(await api.load('game.1'), null)
  assert.equal(local.size, 0)
})

test('Одна запись за раз, последняя команда и очистка не теряются даже при задержке SDK', async t => {
  const { cloud, open, writes, local } = storage(t)
  const save = cloud.write
  let release!: () => void
  const waiting = new Promise<void>(resolve => { release = resolve })
  cloud.write = async (k, v) => { await waiting; await save(k, v) }
  const store = open()
  const data = { turn: 1 }
  await store.api.save('game.1', data)
  await settled()
  data.turn++
  await store.api.save('game.1', data)
  data.turn++
  await store.api.save('game.1', data)
  data.turn++
  assert.deepEqual(await store.api.load('game.1'), { turn: 3 })
  assert.deepEqual(writes, [])
  store.flush()
  release()
  await settled()
  assert.deepEqual(writes, [{ turn: 1 }, { turn: 3 }])
  await store.api.save('game.1', { turn: 4 })
  await store.api.clear('game.1')
  await settled()
  assert.deepEqual(writes, [{ turn: 1 }, { turn: 3 }, null])
  local.clear()
  assert.equal(await open().api.load('game.1'), null)
})

test('Локальная копия переживает сбой и возвращается в облако после перезапуска', async t => {
  const { cloud, open, warnings, writes, local } = storage(t)
  const write = cloud.write
  cloud.write = async () => { throw Error('Offline') }
  await open().api.save('game', 1)
  await settled()
  assert.equal(warnings.length, 1)
  const read = cloud.read
  cloud.read = async () => { throw Error('Offline') }
  const offline = open()
  assert.equal(await offline.api.load('game'), 1)
  await offline.api.save('game', 2)
  await settled()
  assert.deepEqual(writes, [])
  cloud.read = read
  cloud.write = write
  const restored = open()
  assert.equal(await restored.api.load('game'), 2)
  await settled()
  assert.deepEqual(writes, [2])
  local.clear()
  assert.equal(await open().api.load('game'), 2)
  assert.equal(await open(async () => ({ ...cloud, scope: 'second', read: async () => { throw Error() } })).api.load('game'), null)
})

test('Задержка начального чтения не запускает параллельную отправку при возврате сети', async t => {
  const { cloud, open, writes } = storage(t)
  const write = cloud.write
  cloud.write = async () => { throw Error('Offline') }
  await open().api.save('game', 42)
  await settled()
  cloud.write = write
  let resolve!: () => void
  let calls = 0
  const wait = new Promise<void>(done => { resolve = done })
  cloud.read = async () => { calls++; await wait; return null }
  const next = open()
  const first = next.api.load('game')
  await settled()
  next.flush()
  assert.equal(calls, 1)
  resolve()
  assert.equal(await first, 42)
  await settled()
  assert.deepEqual(writes, [42])
})

test('Старая вкладка не возвращает партию после удаления с другого устройства', async t => {
  const { cloud, open, writes, warnings } = storage(t)
  const before = open()
  await before.api.save('game', 1)
  await settled()
  const stale = open(async () => ({ ...cloud, scope: 'another-device' }))
  assert.equal(await stale.api.load('game'), 1)
  await before.api.clear('game')
  await settled()
  await stale.api.save('game', 2)
  await settled()
  assert.deepEqual(writes, [1, null])
  assert.equal(warnings.length, 1)
  assert.equal(await open(async () => ({ ...cloud, scope: 'another-device' })).api.load('game'), null)
})

test('Сбой определения профиля не блокирует повтор, ранее не прочитанная партия защищена', async t => {
  const { cloud, open, writes } = storage(t)
  await open().api.save('game', 'existing')
  await settled()
  let failed = false
  const changed = open(async () => {
    if (!failed) { failed = true; throw Error('Player unavailable') }
    return cloud
  })
  await assert.rejects(changed.api.load('game'))
  await assert.rejects(changed.api.save('game', 'new'))
  assert.deepEqual(writes, ['existing'])
  assert.equal(await changed.api.load('game'), 'existing')
})

test('Запрет localStorage не мешает чтению и записи через SDK', async t => {
  const { open } = storage(t)
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw Error('Disabled') } })
  await open().api.save('game', 1)
  await settled()
  assert.equal(await open().api.load('game'), 1)
})
