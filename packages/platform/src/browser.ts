import type { Bridge, Events, Room } from './bridge.js'

export function roomRoute(value: string) {
  const path = value.replace(/^#?\/?/, '').replace(/^join%3d/i, 'join=')
  if (path === 'host') return '#host'
  if (path.startsWith('join=')) return /^join=[\w.-]{1,512}$/.test(path) ? '#' + path : '#join='
  return ''
}

export function publicUrl(url: URL) {
  const web = new URL(url.href)
  web.search = web.hash = web.username = web.password = ''
  if (!url.searchParams.has('vk_app_id') && !url.searchParams.has('api_id')) {
    for (const key of ['v', 'lang']) {
      const field = url.searchParams.get(key)
      if (field && /^[a-z0-9_-]{1,32}$/i.test(field)) web.searchParams.set(key, field)
    }
  }
  return web.href
}

function entry(route: string): Room | undefined {
  if (route === '#host') return { kind: 'host' }
  if (route.startsWith('#join=')) return { kind: 'guest', token: route.slice(6) }
}

export function browser(url: URL, events: Events, base = publicUrl(url), incoming = ''): Bridge {
  let route = roomRoute(url.hash) || incoming
  function replace(next: string) {
    route = next
    const address = new URL(location.href)
    if (incoming) address.searchParams.delete('hash')
    address.hash = route
    history.replaceState(null, '', address)
  }
  if (incoming || (route && url.hash !== route)) replace(route)
  function change() {
    const next = roomRoute(location.hash)
    if (next === route) return
    const request = entry(next)
    // Keep the address of the active game until the app accepts a new seat.
    if (route || request) replace(route)
    if (request?.kind === 'guest') events.invite(request.token)
  }
  window.addEventListener('hashchange', change)
  return {
    entry: entry(route),
    invite: token => base + '#join=' + token,
    remember: room => replace(!room ? '' : room.kind === 'host' ? '#host' : '#join=' + room.token),
    dispose: () => window.removeEventListener('hashchange', change),
  }
}
