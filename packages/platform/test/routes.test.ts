import assert from 'node:assert/strict'
import { test } from 'node:test'
import { launchContext } from '../src/vk.js'
import { roomRoute } from '../src/browser.js'

const game = 'https://example.org/cards/pr/12/hogwarts/'
const route = '#join=' + 'a'.repeat(64) + '.' + 'b'.repeat(64)

test('Ссылка VK содержит только адрес приложения, даже если в запуске переданы данные ведущего', () => {
  const url = new URL(game + '?vk_app_id=123&vk_user_id=456&sign=private&v=1&lang=ru#host')
  const launch = launchContext(url, 'vk')
  assert.equal(launch.inviteBase, 'https://vk.ru/app123')
  assert.equal(launch.route, '#host')
  assert.ok(launch.embedded)
})

test('Игра принимает приглашение из hash и отдаёт приоритет текущему фрагменту', () => {
  const url = new URL(game + '?api_id=234&access_token=private')
  url.searchParams.set('hash', route.slice(1))
  const launch = launchContext(url, 'vk')
  assert.equal(launch.route, route)
  assert.equal(launch.inviteBase, 'https://vk.ru/app234')
  url.hash = 'host'
  assert.equal(launchContext(url, 'vk').route, '#host')
  assert.equal(roomRoute(encodeURIComponent(route.slice(1))), route)
  assert.equal(roomRoute(route + '&other=1'), '#join=')
  assert.equal(roomRoute('outside'), '')
})

test('Параметры адреса сами по себе не включают VK и не меняют адрес стенда', () => {
  const url = new URL(game + '?vk_app_id=0&vk_platform=desktop_web&deckforge_preview=1&hash=host' + route)
  const preview = launchContext(url, 'preview')
  assert.equal(preview.inviteBase, 'https://example.org/cards/pr/12/vk/')
  assert.equal(preview.route, route)
  assert.ok(preview.embedded)
  url.hash = ''
  for (const id of ['0', '123', '1/path', '']) {
    url.searchParams.set('vk_app_id', id)
    const web = launchContext(url, 'browser')
    assert.equal(web.route, '')
    assert.equal(web.inviteBase, game)
    assert.equal(web.embedded, false)
    if (id !== '123') assert.equal(launchContext(url, 'vk').embedded, false)
  }
})

test('Обычная веб-ссылка сохраняет версию и язык без посторонних параметров', () => {
  const url = new URL(game + '?v=pr-12&lang=ru&sign=private&access_token=private' + route)
  const web = launchContext(url, 'browser')
  assert.equal(web.inviteBase, game + '?v=pr-12&lang=ru')
  assert.equal(web.route, route)
})
