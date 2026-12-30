import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import type { SDK } from 'ysdk'
import { openPlatform } from '../src/index.js'
import { invitation } from '../src/yandex.js'

function setup(t: TestContext, payload: string | null = null, missing = false) {
  const calls: string[] = []
  const storage = new Map<string, string>()
  const handlers = new Map<string, () => void>()
  const sdk = {
    environment: { app: { id: '123' }, browser: { lang: 'ru' }, i18n: { lang: 'en', tld: 'com' }, payload },
    features: {
      LoadingAPI: { ready: () => calls.push('ready') },
      GameplayAPI: { start: () => calls.push('start'), stop: () => calls.push('stop') },
    },
    on(name, fn) {
      handlers.set(name, fn)
      return () => handlers.delete(name)
    },
    off(name: string, fn: () => void) { assert.equal(handlers.get(name), fn); handlers.delete(name) },
    clipboard: { async writeText(text: string) { calls.push('copy ' + text) } },
  } satisfies Pick<SDK, 'environment' | 'on' | 'off' | 'clipboard'> & {
    features: Pick<SDK['features'], 'LoadingAPI' | 'GameplayAPI'>
  }
  const doc = Object.assign(new EventTarget(), {
    hidden: false, documentElement: { lang: '' }, querySelector: () => missing,
  })
  const address = new URL('https://cdn.example.org/game/index.html?private=1')
  const history = {
    state: {} as Record<string, unknown>,
    replaceState(value: Record<string, unknown>) { this.state = value },
  }
  const globals = {
    location: address, document: doc,
    window: Object.assign(new EventTarget(), { history, isSecureContext: true, setTimeout, clearTimeout, YaGames: missing ? undefined : { init: async () => sdk } }),
    navigator: { language: 'ru', clipboard: { async writeText() { calls.push('web copy') } } },
    sessionStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
  }
  for (const [key, value] of Object.entries(globals)) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (old) Object.defineProperty(globalThis, key, old)
      else Reflect.deleteProperty(globalThis, key)
    })
  }
  const open = (languages: readonly [string, ...string[]] = ['ru']) => openPlatform({
    languages, onInvite: () => assert.fail('Unexpected invitation'),
    onRestore: () => calls.push('restore'), warn: () => calls.push('warn'),
  })
  return { calls, handlers, open, doc, storage, sdk, address, history }
}

test('Обычный запуск без приглашения использует поддерживаемый язык Яндекс Игр', async t => {
  const { open, doc } = setup(t)
  const platform = await open(['ru', 'en'])
  assert.equal(doc.documentElement.lang, 'en')
  assert.equal(platform.entry, undefined)
  platform.dispose()
})

test('Готовность и активная игра передаются только при смене состояния', async t => {
  const { open, calls, handlers, doc } = setup(t)
  const platform = await open()
  assert.equal(doc.documentElement.lang, 'ru')
  platform.setPlaying(true)
  assert.deepEqual(calls, [])
  platform.ready()
  platform.ready()
  platform.setPlaying(true)
  handlers.get('game_api_pause')!()
  assert.ok(platform.paused)
  handlers.get('game_api_resume')!()
  assert.equal(platform.paused, false)
  assert.deepEqual(calls, ['ready', 'start', 'restore'])
  doc.hidden = true
  doc.dispatchEvent(new Event('visibilitychange'))
  platform.setPlaying(false)
  doc.hidden = false
  doc.dispatchEvent(new Event('visibilitychange'))
  assert.deepEqual(calls, ['ready', 'start', 'restore', 'stop'])
  platform.dispose()
  platform.dispose()
  assert.equal(handlers.size, 0)
})

test('Одна ссылка Яндекс Игр открывает лобби и повторно действует после выхода', async t => {
  const token = 'a'.repeat(64) + '.' + 'b'.repeat(64)
  const { open, calls, storage, address, history } = setup(t, 'join_' + token)
  const platform = await open()
  platform.ready()
  assert.deepEqual(platform.entry, { kind: 'guest', token })
  const text = platform.invite(token)
  assert.equal(text, 'https://yandex.ru/games/app/123?payload=join_' + token)
  assert.equal(invitation('0', 'https://example.org/pr/12/yandex/')(token),
    'https://example.org/pr/12/yandex/?payload=join_' + token)
  await platform.copy(text)
  assert.deepEqual(calls, ['ready', 'copy ' + text])
  platform.rememberRoom({ kind: 'guest', token })
  assert.equal(address.href, 'https://cdn.example.org/game/index.html?private=1')
  platform.dispose()
  const restored = await open()
  assert.deepEqual(restored.entry, { kind: 'guest', token })
  restored.rememberRoom()
  assert.equal(storage.size, 0)
  restored.dispose()
  const cancelled = await open()
  assert.equal(cancelled.entry, undefined)
  cancelled.dispose()
  history.state = {}
  assert.deepEqual((await open()).entry, { kind: 'guest', token })
  assert.equal(invitation('123/redirect')(token), token)
})

test('Яндекс Игры открывают новое приглашение, сохраняя активную роль ведущего', async t => {
  const { open, sdk } = setup(t)
  const platform = await open()
  platform.rememberRoom({ kind: 'guest', token: 'first' })
  platform.dispose()
  sdk.environment.payload = 'join_second'
  const next = await open()
  assert.deepEqual(next.entry, { kind: 'guest', token: 'second' })
  next.rememberRoom({ kind: 'host' })
  next.dispose()
  assert.deepEqual((await open()).entry, { kind: 'host' })
})

test('Код комнаты из SDK работает и при запрете sessionStorage', async t => {
  const { open, sdk } = setup(t, 'join_room.code')
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true, get() { throw Error('Storage disabled') },
  })
  const platform = await open()
  assert.deepEqual(platform.entry, { kind: 'guest', token: 'room.code' })
  platform.rememberRoom()
  platform.dispose()
  sdk.environment.payload = 'join_other'
  assert.deepEqual((await open()).entry, { kind: 'guest', token: 'other' })
})

test('Некорректный параметр приглашения оставляет возможность ручного ввода', async t => {
  const { open, sdk } = setup(t)
  for (const payload of ['join_', 'join_bad&private=x', 'join_' + 'a'.repeat(513)]) {
    sdk.environment.payload = payload
    const platform = await open()
    assert.deepEqual(platform.entry, { kind: 'join' })
    platform.dispose()
  }
  sdk.environment.payload = 'promo'
  assert.equal((await open()).entry, undefined)
})

test('Нет загрузчика в архиве — игра остаётся доступной, адрес CDN не уходит гостю', async t => {
  const { calls, open } = setup(t, '', true)
  const platform = await open()
  platform.ready()
  assert.equal(platform.invite('room-code'), 'room-code')
  await platform.copy('room-code')
  assert.deepEqual(calls, ['warn', 'web copy'])
  platform.dispose()
})

test('Отмена входа действует до нового перехода по ссылке', async t => {
  const { open, history } = setup(t, 'join')
  const platform = await open()
  assert.equal(platform.entry?.kind, 'join')
  platform.rememberRoom()
  platform.dispose()
  const reloaded = await open()
  assert.equal(reloaded.entry, undefined)
  reloaded.dispose()
  history.state = {}
  assert.equal((await open()).entry?.kind, 'join')
})

test('Обычный браузер сохраняет приглашение, полученное до готовности интерфейса', async t => {
  const { address } = setup(t)
  const browser = Object.assign(new EventTarget(), { parent: {}, isSecureContext: true })
  browser.parent = browser
  Object.defineProperty(globalThis, 'window', { configurable: true, value: browser })
  const replaceState = (_state: unknown, _title: string, value: URL) => { address.href = value.href }
  Object.defineProperty(globalThis, 'history', { configurable: true, value: { replaceState } })
  t.after(() => { Reflect.deleteProperty(globalThis, 'history') })
  const invitations: string[] = []
  const platform = await openPlatform({
    languages: ['ru'], onInvite: value => invitations.push(value), onRestore() {}, warn() {},
  })
  assert.equal(platform.invite('code'), 'https://cdn.example.org/game/index.html#join=code')
  address.hash = 'join=code'
  browser.dispatchEvent(new Event('hashchange'))
  assert.deepEqual(invitations, [])
  platform.ready()
  platform.ready()
  assert.deepEqual(invitations, ['code'])
  platform.dispose()
  address.hash = 'join=another'
  browser.dispatchEvent(new Event('hashchange'))
  assert.deepEqual(invitations, ['code'])
})

test('Яндекс Игры открывают профиль только для личного прогресса и перечитывают его после выбора аккаунта', async t => {
  const { sdk, handlers, calls, storage } = setup(t)
  const changes: string[] = []
  const records = new Map<string, Record<string, string>>()
  const account = { current: 'first' }
  const events = {
    ACCOUNT_SELECTION_DIALOG_OPENED: 'ACCOUNT_SELECTION_DIALOG_OPENED',
    ACCOUNT_SELECTION_DIALOG_CLOSED: 'ACCOUNT_SELECTION_DIALOG_CLOSED',
  }
  Object.assign(sdk, {
    EVENTS: events,
    async getPlayer() {
      const id = account.current
      calls.push('player ' + id)
      return {
        getUniqueID: () => id,
        async getData(keys: string[]) {
          assert.deepEqual(keys, ['match'])
          return records.get(id) ?? {}
        },
        async setData(data: Record<string, string>, flush: boolean) {
          assert.equal(flush, true)
          records.set(id, data)
        },
      }
    },
  })
  const platform = await openPlatform({
    languages: ['ru'], onInvite: assert.fail, onRestore() {}, warn: assert.fail,
    onSavesChanged() { changes.push(account.current) },
  })
  platform.rememberRoom({ kind: 'host' })
  assert.deepEqual(calls, [])
  const first = platform.saves
  assert.equal(await first.load('match'), null)
  await first.save('match', { turn: 1 })
  await new Promise(resolve => setImmediate(resolve))
  await first.save('match', { turn: 2 })
  handlers.get(events.ACCOUNT_SELECTION_DIALOG_OPENED)!()
  assert.equal(platform.paused, true)
  await assert.rejects(first.save('match', { turn: 3 }))
  account.current = 'second'
  handlers.get(events.ACCOUNT_SELECTION_DIALOG_CLOSED)!()
  assert.equal(platform.paused, false)
  assert.deepEqual(changes, ['second'])
  assert.equal(await platform.saves.load('match'), null)
  assert.deepEqual(calls, ['player first', 'player second'])
  assert.deepEqual(JSON.parse(records.get('first')!.match!).data, { turn: 1 })
  assert.equal(records.has('second'), false)
  assert.deepEqual([...storage.values()], ['host'])
  platform.dispose()
  assert.equal(handlers.size, 0)
})
