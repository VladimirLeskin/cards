import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inviteUrl, newInvite, newKey, parseInvitation, readInvite } from '../src/invites.js'

test('Для входа подходят целое приглашение, общая ссылка и код без адреса', () => {
  const token = newInvite(newKey())
  const url = 'https://example.org/game/?payload=join'
  assert.equal(parseInvitation(url + '_' + token), token)
  assert.equal(parseInvitation(url + '_' + token + '0'), undefined)
  for (const value of [token, '  ' + token, url + '  ' + token, url + '\n' + token, inviteUrl(url, token)])
    assert.equal(parseInvitation(value), token)
  for (const value of [url, url + token, '?payload=' + token, token + ' ' + token, url + '  ' + token + '&extra=1'])
    assert.equal(parseInvitation(value), undefined)
})

test('Общая ссылка хранит приглашение только во фрагменте и требует точного формата', () => {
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
