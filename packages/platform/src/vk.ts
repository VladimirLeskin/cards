import type { VKBridgeSubscribeHandler } from '@vkontakte/vk-bridge'
import { type Bridge, type Events, previewParent, timed } from './bridge.js'
import { browser, publicUrl, roomRoute } from './browser.js'
import { vkStorage } from './vk-storage.js'

type Container = 'browser' | 'vk' | 'preview'
export function launchContext(url: URL, container: Container) {
  const params = url.searchParams
  const app = params.get('vk_app_id') ?? params.get('api_id')
  const preview = container === 'preview' && app === '0' && params.get('deckforge_preview') === '1'
  const vk = container === 'vk' && !!app && /^[1-9]\d{0,11}$/.test(app)
  const embedded = preview || vk
  const incoming = embedded ? roomRoute(params.get('hash') ?? '') : ''
  const inviteBase = preview ? new URL('../vk/', url).href : vk ? 'https://vk.ru/app' + app : publicUrl(url)
  return { embedded, inviteBase, route: roomRoute(url.hash) || incoming, incoming }
}

function container(url: URL): Container {
  if (window.parent === window) {
    const ios = (window as Window & { webkit?: { messageHandlers?: { VKWebAppClose?: unknown } } }).webkit
    return 'AndroidBridge' in window || 'ReactNativeWebView' in window || ios?.messageHandlers?.VKWebAppClose ? 'vk' : 'browser'
  }
  if (previewParent(url, 'vk')) return 'preview'
  const parent = location.ancestorOrigins?.[0] || document.referrer
  if (parent && !/^https:\/\/([a-z0-9-]+\.)*(vk|vk-apps)\.(com|ru)(\/|$)/i.test(parent)) return 'browser'
  return 'vk'
}

export async function vk(url: URL, events: Events): Promise<Bridge | undefined> {
  const launch = launchContext(url, container(url))
  if (!launch.embedded) return
  const web = browser(url, events, launch.inviteBase, launch.incoming)
  const user = url.searchParams.get('vk_user_id')
  const scope = user && /^[1-9]\d*$/.test(user) ? 'vk.' + launch.inviteBase + '.' + user : undefined
  const handle: VKBridgeSubscribeHandler = event => {
    const { type, data } = event.detail
    if (type === 'VKWebAppViewHide') events.pause(true)
    if (type === 'VKWebAppViewRestore') events.pause(false)
    if (type === 'VKWebAppChangeFragment' && typeof data?.location === 'string') {
      const next = roomRoute(data.location)
      if (next.startsWith('#join=') && next.length > 6 && next !== location.hash) events.invite(next.slice(6))
    }
    if ((type === 'VKWebAppUpdateConfig' || type === 'VKWebAppUpdateInsets') && data && 'insets' in data) {
      for (const side of ['top', 'left', 'right', 'bottom'] as const) {
        const value = data.insets?.[side]
        if (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 200)
          document.documentElement.style.setProperty('--safe-' + side, value + 'px')
      }
    }
  }
  const sdk = (await import('@vkontakte/vk-bridge')).default
  sdk.subscribe(handle)
  try { await timed(sdk.send('VKWebAppInit'), 4000) }
  catch {
    events.warn('Нет ответа от VK. Если приглашение не копируется, выделите его вручную.')
    sdk.unsubscribe(handle)
    // Keep an embedded game's cache separate from the ordinary browser slot.
    const unavailable = async () => { throw Error('VK unavailable') }
    return { ...web, cloud: async () => ({ scope, read: unavailable, write: unavailable }) }
  }
  return {
    ...web,
    cloud: async () => ({ scope, ...vkStorage(sdk) }),
    remember(room) {
      web.remember(room)
      if (room?.kind !== 'guest') void sdk.send('VKWebAppSetLocation', {
        location: room ? 'host' : '', replace_state: true,
      }).catch(() => {})
    },
    async copy(text) {
      const result = await sdk.send('VKWebAppCopyText', { text })
      if (!result?.result) throw Error('Copy failed')
    },
    dispose() { sdk.unsubscribe(handle); web.dispose?.() },
  }
}
