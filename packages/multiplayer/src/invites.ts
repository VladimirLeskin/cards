import { generateSecretKey, getPublicKey } from 'nostr-tools/pure'
import { bytesToHex, hexToBytes } from 'nostr-tools/utils'

// Each room creates fresh, unrelated identities, never a user's account.
// The static site and the relays never receive the guest's secret.
export const newKey = () => bytesToHex(generateSecretKey())
export const publicId = (key: string) => getPublicKey(hexToBytes(key))
export const guestAddress = (token: string) => getPublicKey(hexToBytes(token.slice(65)))
export function newInvite(hostKey: string) {
  return getPublicKey(hexToBytes(hostKey)) + '.' + newKey()
}
export function readInvite(hash: string) {
  return /^#join=([a-f0-9]{64}\.[a-f0-9]{64})$/.exec(hash)?.[1]
}

// Accept a pasted room code or a link to the room.
// The supplied URL is never navigated to or fetched.
export function parseInvitation(value: string) {
  const text = value.trim()
  if (!text || text.length > 2048) return
  if (/^https?:\/\/\S+$/.test(text)) {
    try {
      return readInvite(new URL(text).hash)
    } catch { return }
  }
  return readInvite('#join=' + text)
}

export function inviteUrl(base: string, token: string) {
  const url = new URL(base)
  url.hash = 'join=' + token
  return url.href
}
