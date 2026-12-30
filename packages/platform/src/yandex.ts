import type { SDK } from 'ysdk'
import { type Bridge, type Entry, type Events, previewParent, timed } from './bridge.js'
import type { Cloud } from './saves.js'

type Client = Window & { YaGames?: typeof YaGames }

async function playerStorage(sdk: SDK | undefined, app: string): Promise<Cloud> {
  if (!sdk) throw Error('Player unavailable')
  const player = await timed(sdk.getPlayer(), 4000)
  const id = player.getUniqueID()
  return {
    scope: id ? 'yandex.' + app + '.' + id : undefined,
    async read(key) {
      const value = (await timed(player.getData([key]), 4000))[key]
      if (value === undefined) return null
      if (typeof value !== 'string') throw Error('Invalid player data')
      return value
    },
    async write(key, value) {
      const data = { [key]: value }
      if (new TextEncoder().encode(JSON.stringify(data)).length > 200_000) throw Error('Save too large')
      await timed(player.setData(data, true), 6000)
    },
  }
}

// Only the common lobby invitation goes into the URL. A guest's identity and
// their chosen character are managed separately by the multiplayer package.
export function invitation(id: string, previewUrl?: string) {
  const page = previewUrl ?? (/^[1-9]\d{0,15}$/.test(id) ? 'https://yandex.ru/games/app/' + id : '')
  return (token: string) => page ? page + '?payload=join_' + encodeURIComponent(token) : token
}

function invitationEntry(payload?: string | null): Entry | undefined {
  if (payload === 'join') return { kind: 'join' }
  if (typeof payload !== 'string' || !payload.startsWith('join_')) return
  const token = payload.slice(5)
  return /^[\w.-]{1,512}$/.test(token) ? { kind: 'guest', token } : { kind: 'join' }
}

function yandexBridge(sdk: SDK | undefined, events: Events, previewUrl?: string): Bridge {
  const env = sdk?.environment
  const pause = () => events.pause(true)
  const resume = () => events.pause(false)
  sdk?.on('game_api_pause', pause)
  sdk?.on('game_api_resume', resume)
  // @types/ysdk 1.2 declares these constants but omits their on/off overloads.
  const account = sdk as { on(event: string, handler: () => void): void; off(event: string, handler: () => void): void } | undefined
  const opened = sdk?.EVENTS?.ACCOUNT_SELECTION_DIALOG_OPENED
  const closed = sdk?.EVENTS?.ACCOUNT_SELECTION_DIALOG_CLOSED
  const selecting = () => events.selectingProfile(true)
  const selected = () => events.selectingProfile(false)
  if (opened && closed) {
    account?.on(opened, selecting)
    account?.on(closed, selected)
  }
  const key = 'deckforge.room.' + (previewUrl ?? env?.app.id ?? location.pathname)
  let entry: Entry | undefined
  try {
    const saved = sessionStorage.getItem(key)
    if (saved === 'host') entry = { kind: 'host' }
    else if (saved) entry = { kind: 'guest', token: saved }
  } catch { /* A room works without reload persistence. */ }
  const payload = env?.payload
  const incoming = invitationEntry(payload)
  let handled = false
  try { handled = window.history?.state?.inviteHandled === payload }
  catch { /* The embedding page may disable history access. */ }
  // Follow a new invitation instead of restoring an old guest session.
  // A host must explicitly leave before joining another room.
  if (incoming && !handled && (!entry || (entry.kind === 'guest' && incoming.kind === 'guest'))) entry = incoming

  return {
    cloud: () => playerStorage(sdk, previewUrl ?? env?.app.id ?? location.pathname),
    entry,
    language: env?.i18n.lang,
    invite: invitation(env?.app.id ?? '', previewUrl),
    remember(room) {
      try {
        if (room) sessionStorage.setItem(key, room.kind === 'host' ? 'host' : room.token)
        else sessionStorage.removeItem(key)
      } catch { /* Session storage may not be available in a WebView. */ }
      // The portal owns the outer URL. Only mark this particular navigation,
      // so reloading after cancelling does not reopen the input dialog.
      if (incoming && !handled && !room) {
        try { window.history.replaceState({ ...window.history.state, inviteHandled: payload }, '') }
        catch { /* The embedding page may disable history access. */ }
      }
      if (previewUrl) window.parent.postMessage({
        type: 'deckforge-route', location: room?.kind === 'host' ? 'host' : '',
      }, location.origin)
    },
    ready: () => sdk?.features.LoadingAPI?.ready(),
    playing: active => {
      const api = sdk?.features.GameplayAPI
      if (active) api?.start()
      else api?.stop()
    },
    async copy(text) {
      if (!sdk?.clipboard) throw Error('Clipboard unavailable')
      await sdk.clipboard.writeText(text)
    },
    dispose() {
      if (opened && closed) {
        account?.off(opened, selecting)
        account?.off(closed, selected)
      }
      sdk?.off('game_api_pause', pause)
      sdk?.off('game_api_resume', resume)
    },
  }
}

export async function yandex(url: URL, events: Events): Promise<Bridge | undefined> {
  const preview = url.searchParams.get('deckforge_preview') === 'yandex' && previewParent(url, 'yandex')
  const client: Client = preview ? window.parent : window
  if (!preview && !client.YaGames && !document.querySelector('script[src="/sdk.js"]')) return
  const previewUrl = preview ? new URL('../yandex/', url).href : undefined
  try {
    if (!client.YaGames) throw Error('SDK unavailable')
    return yandexBridge(await timed(client.YaGames.init(), 6000), events, previewUrl)
  } catch {
    events.warn('Не удалось подключиться к Яндекс Играм. Вставьте код комнаты через «По сети» → «Войти по приглашению».')
    return yandexBridge(undefined, events, previewUrl)
  }
}
