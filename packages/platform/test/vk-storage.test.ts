import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import type { VKBridge } from '@vkontakte/vk-bridge'
import { vkStorage } from '../src/vk-storage.js'

function setup(t: TestContext) {
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { setTimeout, clearTimeout } })
  t.after(() => { Reflect.deleteProperty(globalThis, 'window') })
  const rows = new Map<string, string>()
  const calls: string[] = []
  const fault = { failKey: '', unavailable: false }
  const sdk = {
    async send(method: string, args: { keys: string[]; key: string; value: string }) {
      calls.push(method)
      if (fault.unavailable) return
      if (method === 'VKWebAppStorageGet') {
        // The VK response order need not match the query.
        return { keys: args.keys.map(key => ({ key, value: rows.get(key) ?? '' })).reverse() }
      }
      assert.equal(method, 'VKWebAppStorageSet')
      assert.match(args.key, /^\w{1,100}$/)
      assert.ok(Buffer.byteLength(encodeURIComponent(args.value)) <= 4096)
      if (fault.failKey === args.key) return { result: false }
      rows.set(args.key, args.value)
      return { result: true }
    },
  } as Pick<VKBridge, 'send'>
  return { store: vkStorage(sdk), rows, calls, fault }
}

test('VK сохраняет короткие строки одним вызовом даже без Web Crypto', async t => {
  const { store, rows, calls } = setup(t)
  const crypto = Object.getOwnPropertyDescriptor(globalThis, 'crypto')!
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: {} })
  t.after(() => { Object.defineProperty(globalThis, 'crypto', crypto) })
  assert.equal(await store.read('game'), null)
  for (const text of ['', 'Ход 🃁 + / =', 'я'.repeat(1500)]) {
    calls.length = 0
    await store.write('game', text)
    assert.deepEqual(calls, ['VKWebAppStorageSet'])
    assert.equal(await store.read('game'), text)
  }
  rows.set('save_game', rows.get('save_game')!.slice(0, -4))
  await assert.rejects(store.read('game'))
})

const long = '{"ход":"🃁","герои":["Гарри","Рон"]}'.repeat(250)

test('VK восстанавливает части по ключам и обнаруживает потерю и подмену частей', async t => {
  const { store, rows } = setup(t)
  await store.write('game', long)
  assert.equal(await store.read('game'), long)
  const part = rows.get('a0_game')!
  rows.set('a0_game', 'X'.repeat(part.length))
  await assert.rejects(store.read('game'))
  rows.delete('a0_game')
  await assert.rejects(store.read('game'))
  rows.set('save_game', 'a.hash.999999999')
  await assert.rejects(store.read('game'))
})

test('Срыв записи части или публикации оставляет прежнее сохранение доступным', async t => {
  const { store, rows, fault } = setup(t)
  await store.write('game', long)
  await store.write('game', long + '2')
  const size = rows.size
  for (const key of ['a1_game', 'save_game']) {
    fault.failKey = key
    await assert.rejects(store.write('game', long + '3'))
    assert.equal(await store.read('game'), long + '2')
  }
  fault.failKey = ''
  await store.write('game', long + '4')
  assert.equal(await store.read('game'), long + '4')
  assert.equal(rows.size, size)
  await store.write('game', 'удалено')
  assert.equal(await store.read('game'), 'удалено')
})

test('Отсутствие результата VK не считается успехом или пустым хранилищем', async t => {
  const { store, fault } = setup(t)
  fault.unavailable = true
  await assert.rejects(store.write('game', 'test'))
  await assert.rejects(store.read('game'))
})
