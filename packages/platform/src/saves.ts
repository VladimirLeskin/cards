// A provider owns one player's namespace. Its values are opaque JSON strings.
export type Cloud = {
  scope: string | undefined
  read(key: string): Promise<string | null>
  write(key: string, value: string): Promise<void>
}

export type Saves = {
  load<T = unknown>(key: string): Promise<T | null>
  save<T>(key: string, data: T): Promise<void>
  clear(key: string): Promise<void>
}

const browser: Saves = {
  async load(key) { return JSON.parse(localStorage.getItem(key) ?? 'null') },
  async save(key, data) { localStorage.setItem(key, JSON.stringify(data)) },
  async clear(key) { localStorage.removeItem(key) },
}

// A deletion has its own revision so a stale offline copy can't resurrect it.
type Entry = { id: string; data: unknown }
type Cache = { entry: Entry | null; base: string | null; sending?: string }
const revision = (entry: Entry | null) => entry?.id ?? null
function parseEntry(raw: unknown): Entry | null {
  if (raw === null) return null
  if (typeof raw !== 'object' || !('id' in raw) || typeof raw.id !== 'string' || !('data' in raw))
    throw Error('Invalid save')
  return { id: raw.id, data: raw.data }
}

function cloudKey(key: string) {
  const name = key.replaceAll('_', '__').replaceAll('.', '_d').replaceAll('-', '_h')
  if (!/^[a-zA-Z0-9_]{1,50}$/.test(name)) throw Error('Invalid save key')
  return name
}

const interval = 4000

function slot(cloud: Cloud, key: string, warn: (message: string) => void) {
  const name = cloudKey(key)
  const local = cloud.scope && 'deckforge.cache.' + cloud.scope + '.' + name
  let cache: Cache = { entry: null, base: null }
  let timer: ReturnType<typeof setTimeout> | undefined
  let active: Promise<void> | undefined
  let next = 0
  let stopped = false
  let initialized = false
  let conflict = false
  let warned = false

  function persist() {
    if (!local || stopped) return false
    try { localStorage.setItem(local, JSON.stringify(cache)); return true }
    catch { return false }
  }
  function offline() {
    if (stopped || warned) return
    warned = true
    warn(persist() ? 'Облако недоступно. Сохранения временно остаются на этом устройстве.'
      : 'Не удалось сохранить партию в облаке или на устройстве. Не закрывайте игру.')
  }
  function dirty() { return revision(cache.entry) !== cache.base }

  async function check(initial: boolean) {
    const raw = await cloud.read(name)
    if (stopped) return
    const remote = raw === null ? null : parseEntry(JSON.parse(raw))
    const id = revision(remote)
    // An interrupted write may have reached the server before its acknowledgement.
    const changed = id !== cache.base && id !== cache.sending && id !== revision(cache.entry)
    if (changed && dirty()) {
      if (!initial) {
        conflict = true
        warn('На другом устройстве есть другая партия. Отправка приостановлена. Перезагрузите игру, чтобы открыть облачную копию.')
        return
      }
      warn('Сохранения разошлись. Открыта партия из облака.')
    }
    if (!dirty() || changed || id === revision(cache.entry)) cache.entry = remote
    cache.base = id
    delete cache.sending
    persist()
  }

  async function init() {
    try {
      const raw = local && localStorage.getItem(local)
      if (raw) {
        const saved = JSON.parse(raw)
        if (saved.base === null || typeof saved.base === 'string') {
          cache = { entry: parseEntry(saved.entry), base: saved.base }
          if (typeof saved.sending === 'string') cache.sending = saved.sending
        }
      }
    } catch { /* The cloud works even if the device cache is unavailable. */ }
    try { await check(true) } catch { offline() }
    initialized = true
    if (dirty() && !warned) schedule()
  }

  async function send() {
    next = Date.now() + interval
    try {
      // Another device may have advanced or cleared the slot since launch.
      await check(false)
      if (stopped || conflict || !cache.entry || !dirty()) return
      const entry = cache.entry
      cache.sending = entry.id
      persist()
      await cloud.write(name, JSON.stringify(entry))
      if (stopped) return
      cache.base = entry.id
      delete cache.sending
      warned = false
      persist()
    } catch { offline() }
  }

  function flush(): void | Promise<void> {
    clearTimeout(timer)
    timer = undefined
    if (!initialized || stopped || conflict || !dirty()) return
    if (active) return cache.sending === revision(cache.entry) ? active : active.then(flush)
    const current = revision(cache.entry)
    active = send().finally(() => {
      active = undefined
      if (current !== revision(cache.entry) && dirty()) schedule()
    })
    return active
  }
  function schedule() {
    if (timer || active || stopped || conflict) return
    const delay = next - Date.now()
    if (delay > 0) timer = setTimeout(flush, delay)
    else void flush()
  }

  return {
    init,
    load: () => structuredClone(cache.entry?.data ?? null),
    set(data: unknown) {
      if (stopped) throw Error('Profile changed')
      cache.entry = { id: crypto.getRandomValues(new Uint32Array(4)).join('-'), data }
      persist()
      if (data === null) void flush()
      else schedule()
    },
    flush,
    stop() { stopped = true; clearTimeout(timer) },
  }
}

export function createSaves(connect: (() => Promise<Cloud>) | undefined, warn: (message: string) => void) {
  type Slot = ReturnType<typeof slot>
  const slots = new Map<string, Slot>()
  const loading = new Map<string, Promise<Slot>>()
  const unread = new Set<string>()
  let connection: Promise<Cloud> | undefined
  let stopped = false
  function open(key: string) {
    if (stopped) return Promise.reject<Slot>(Error('Profile changed'))
    const existing = loading.get(key)
    if (existing) return existing
    connection ??= connect!().catch(error => {
      connection = undefined
      throw error
    })
    const result = connection.then(async cloud => {
      if (stopped) throw Error('Profile changed')
      const target = slot(cloud, key, warn)
      slots.set(key, target)
      await target.init()
      if (stopped) throw Error('Profile changed')
      return target
    }).catch(error => {
      loading.delete(key)
      unread.add(key)
      throw error
    })
    loading.set(key, result)
    return result
  }
  async function set(key: string, data: unknown) {
    const target = await open(key)
    // A profile may become available after an unsuccessful launch. Do not
    // overwrite a game the player has never seen in this session.
    if (unread.has(key) && target.load() !== null) throw Error('Reload profile before saving')
    unread.delete(key)
    target.set(data)
  }
  const api: Saves = !connect ? browser : {
    async load<T>(key: string) {
      const target = await open(key)
      unread.delete(key)
      return target.load() as T | null
    },
    async save(key, value) {
      await set(key, JSON.parse(JSON.stringify(value)))
    },
    clear: key => set(key, null),
  }

  return {
    api,
    flush() { for (const target of slots.values()) void target.flush() },
    stop() {
      stopped = true
      for (const target of slots.values()) target.stop()
    },
  }
}
