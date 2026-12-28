import { generateSecretKey, getPublicKey } from 'nostr-tools/pure'
import { bytesToHex, hexToBytes } from 'nostr-tools/utils'

// Each room creates fresh, unrelated identities, never a user's account.
// The static site and the relays never receive the guest's secret.
export const newKey = () => bytesToHex(generateSecretKey())
export const guestAddress = (token: string) => getPublicKey(hexToBytes(token.slice(65)))
export function newInvite(hostKey: string) {
  return getPublicKey(hexToBytes(hostKey)) + '.' + newKey()
}
export function readInvite(hash: string) {
  return /^#join=([a-f0-9]{64}\.[a-f0-9]{64})$/.exec(hash)?.[1]
}

export function inviteUrl(base: string, token: string) {
  const url = new URL(base)
  url.hash = 'join=' + token
  return url.href
}
