import type { Cloud } from './saves.js'

export type Room = { kind: 'host' } | { kind: 'guest'; token: string }
export type Entry = Room | { kind: 'join' }

export type Events = {
  pause: (value: boolean) => void
  invite: (token: string) => void
  warn: (message: string) => void
  selectingProfile: (active: boolean) => void
}

// The game validates invitations and the contents of personal saves.
export type Bridge = {
  cloud?: () => Promise<Cloud>
  entry?: Entry | undefined
  language?: string | undefined
  invite: (token: string) => string
  remember: (room?: Room) => void
  ready?: () => void
  playing?: (active: boolean) => void
  copy?: (text: string) => Promise<void>
  dispose?: () => void
}

export function previewParent(url: URL, name: string) {
  try {
    return window.parent !== window && new URL('./', window.parent.location.href).href === new URL('../' + name + '/', url).href
  } catch { return false }
}

export async function timed<T>(task: Promise<T>, ms: number) {
  let timer = 0
  try {
    return await Promise.race([task, new Promise<never>((_, reject) => {
      timer = window.setTimeout(() => reject(Error('Platform timeout')), ms)
    })])
  } finally { window.clearTimeout(timer) }
}
