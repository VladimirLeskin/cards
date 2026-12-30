import { type Bridge, type Events, type Room, timed } from './bridge.js'
import { browser } from './browser.js'
import { vk } from './vk.js'
import { yandex } from './yandex.js'
import { createSaves } from './saves.js'

export type { Entry, Room } from './bridge.js'
export type { Saves } from './saves.js'
export type Platform = Awaited<ReturnType<typeof openPlatform>>

type Options = {
  languages: readonly [string, ...string[]]
  onInvite: (token: string) => void
  onRestore: () => void
  onSavesChanged?: () => void
  warn: (message: string) => void
}

export async function openPlatform(options: Options) {
  const url = new URL(location.href)
  let paused = false
  let selecting = false
  let saves: ReturnType<typeof createSaves>
  let disposed = false
  let pendingInvite: string | undefined
  let bridge: Bridge
  let ready = false
  let playing = false
  let reported = false

  function sync() {
    // The SDK handles its own pause/resume pair. Only send changes from the game.
    if (!ready || paused || selecting) return
    const active = playing && !document.hidden
    if (active === reported) return
    reported = active
    bridge.playing?.(active)
  }
  const events: Events = {
    selectingProfile(active) {
      if (selecting === active) return
      selecting = active
      if (active) saves?.stop()
      else if (bridge) {
        saves = createSaves(bridge.cloud, options.warn)
        options.onSavesChanged?.()
        sync()
      }
    },
    pause(value) {
      paused = value
      if (paused && !selecting) saves?.flush()
      if (!paused && ready) {
        sync()
        options.onRestore()
      }
    },
    invite(token) {
      if (ready) options.onInvite(token)
      else pendingInvite = token
    },
    warn: options.warn,
  }
  bridge = await yandex(url, events) ?? await vk(url, events) ?? browser(url, events)
  saves = createSaves(bridge.cloud, options.warn)
  const preferred = bridge.language ?? navigator.language.split('-')[0]
  document.documentElement.lang = preferred && options.languages.includes(preferred) ? preferred : options.languages[0]
  function flush() { if (!selecting) saves.flush() }
  function visibility() {
    if (document.hidden) flush()
    sync()
  }
  document.addEventListener('visibilitychange', visibility)
  window.addEventListener('pagehide', flush)
  window.addEventListener('online', flush)

  return {
    entry: bridge.entry,
    get saves() { return saves.api },
    canInvite: location.protocol !== 'file:' && window.isSecureContext,
    get paused() { return paused || selecting || document.hidden },
    ready() {
      if (ready || disposed) return
      ready = true
      bridge.ready?.()
      if (pendingInvite !== undefined) {
        options.onInvite(pendingInvite)
        pendingInvite = undefined
      }
      sync()
    },
    setPlaying(active: boolean) { playing = active; sync() },
    invite: bridge.invite,
    rememberRoom(room?: Room) { bridge.remember(room) },
    async copy(text: string) {
      if (bridge.copy) {
        try { await timed(bridge.copy(text), 1500); return }
        catch { /* Try the browser before falling back to manual selection. */ }
      }
      await navigator.clipboard.writeText(text)
    },
    dispose() {
      if (disposed) return
      disposed = true
      playing = false
      sync()
      ready = false
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', flush)
      window.removeEventListener('online', flush)
      flush()
      bridge.dispose?.()
    },
  }
}
