import type { VKBridge } from '@vkontakte/vk-bridge'
import { timed } from './bridge.js'

// Keep each value under 4 KiB even when the container URL-encodes JSON.
const partSize = 4000
const maxParts = 100
const timeout = 4000

function base64url(bytes: Uint8Array) {
  const raw = Array.from(bytes, byte => String.fromCharCode(byte)).join('')
  return btoa(raw).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

async function checksum(bytes: Uint8Array<ArrayBuffer>) {
  return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
}

function partKeys(key: string, bank: string, count: number) {
  if (!Number.isInteger(count) || count < 2 || count > maxParts) throw Error('Invalid VK save size')
  return Array.from({ length: count }, (_, i) => bank + i + '_' + key)
}

export function vkStorage(sdk: Pick<VKBridge, 'send'>) {
  async function get(keys: string[]) {
    const result = await timed(sdk.send('VKWebAppStorageGet', { keys }), timeout)
    if (!Array.isArray(result?.keys)) throw Error('VK storage unavailable')
    const data = new Map(result.keys.map(row => [row.key, row.value]))
    return keys.map(key => data.get(key) ?? '')
  }

  async function set(key: string, value: string) {
    const result = await timed(sdk.send('VKWebAppStorageSet', { key, value }), timeout)
    if (result?.result !== true) throw Error('VK storage write failed')
  }

  return {
    async read(key: string) {
      const [head] = await get(['save_' + key])
      if (!head) return null
      const header = /^([sab])\.([\w-]+)\.([\w-]*)$/.exec(head)
      if (!header) throw Error('Invalid VK save header')
      const [, bank, check, body] = header
      const data = bank === 's' ? body! : (await get(partKeys(key, bank!, Number(body)))).join('')
      if (bank === 's' && String(data.length) !== check) throw Error('Truncated VK save')
      const raw = atob(data.replaceAll('-', '+').replaceAll('_', '/'))
      const bytes = Uint8Array.from(raw, char => char.charCodeAt(0))
      if (bank !== 's' && await checksum(bytes) !== check) throw Error('Incomplete VK save')
      return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
    },

    async write(key: string, value: string) {
      const bytes = new TextEncoder().encode(value)
      const data = base64url(bytes)
      const root = 'save_' + key
      if (data.length <= partSize) return set(root, 's.' + data.length + '.' + data)

      // Reuse two banks. A failed write must leave the published one untouched.
      const hash = await checksum(bytes)
      const [head] = await get([root])
      const bank = head?.startsWith('a.') ? 'b' : 'a'
      const keys = partKeys(key, bank, Math.ceil(data.length / partSize))
      for (const [i, name] of keys.entries()) {
        await set(name, data.slice(i * partSize, (i + 1) * partSize))
      }
      await set(root, bank + '.' + hash + '.' + keys.length)
    },
  }
}
