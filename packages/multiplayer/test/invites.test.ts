import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inviteUrl, newInvite, newKey, readInvite } from '../src/invites.js'

test('Личная ссылка хранит приглашение только во фрагменте и требует точного формата', () => {
  const hostKey = newKey(), token = newInvite(hostKey)
  assert.match(token, /^[a-f0-9]{64}\.[a-f0-9]{64}$/)
  assert.ok(!token.includes(hostKey))
  assert.notEqual(newInvite(hostKey), token)
  const base = 'https://example.org/game/?lang=ru'
  const url = new URL(inviteUrl(base + '#host', token))
  assert.equal(readInvite(url.hash), token)
  url.hash = ''
  assert.equal(url.href, base)
  for (const hash of ['', '#host', '?join=' + token, '#join=' + token.slice(1), '#join=' + token + '0',
    '#join=' + 'x'.repeat(64), '#join=' + token + '&extra=1']) assert.equal(readInvite(hash), undefined)
})
