import { type Bridge, type Events, type Room, timed } from './bridge.js'
import { browser } from './browser.js'
import { vk } from './vk.js'
import { yandex } from './yandex.js'

export type { Entry, Room } from './bridge.js'
export type Platform = Awaited<ReturnType<typeof openPlatform>>

type Options = {
  languages: readonly [string, ...string[]]
  onInvite: (token: string) => void
  onRestore: () => void
  warn: (message: string) => void
}

export async function openPlatform(options: Options) {
  const url = new URL(location.href)
  let paused = false
  let disposed = false
  let pendingInvite: string | undefined
  let bridge: Bridge
  let ready = false
  let playing = false
  let reported = false

  function sync() {
    // The SDK handles its own pause/resume pair. Only send changes from the game.
    if (!ready || paused) return
    const active = playing && !document.hidden
    if (active === reported) return
    reported = active
    bridge.playing?.(active)
  }
  const events: Events = {
    pause(value) {
      paused = value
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
  const preferred = bridge.language ?? navigator.language.split('-')[0]
  document.documentElement.lang = preferred && options.languages.includes(preferred) ? preferred : options.languages[0]
  document.addEventListener('visibilitychange', sync)

  return {
    entry: bridge.entry,
    canInvite: location.protocol !== 'file:' && window.isSecureContext,
    get paused() { return paused || document.hidden },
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
      document.removeEventListener('visibilitychange', sync)
      bridge.dispose?.()
    },
  }
}
