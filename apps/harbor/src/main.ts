import { playerIdForSeat } from '@deckforge/engine'
import { parseInvitation } from '@deckforge/multiplayer'
import { openPlatform, type Platform } from '@deckforge/platform'
import { startGame, restoreGame, chooseBotMove, type GameMatch } from './game.js'
import { tokens, names, docks, type Move, type Token, type View } from './model.js'
import { reconcileBid, roomNetwork, type SealedBid } from './online.js'
import { scenery } from './scenery.js'
import { ship } from './art.js'
import {
  account,
  brand,
  btn,
  tool,
  home,
  setup,
  table,
  guide,
  details,
  standings,
  fleet,
  esc,
  join,
} from './ui.js'

const app = document.querySelector<HTMLElement>('#app')!
const panel = document.querySelector<HTMLDialogElement>('#panel')!
const toast = document.querySelector<HTMLElement>('#toast')!
document.querySelector<HTMLElement>('#vista')!.innerHTML = scenery
const slot = 'deckforge.harbor.local.1'
const first = playerIdForSeat(0)
const seed = () => crypto.getRandomValues(new Uint32Array(1))[0]!
let platform: Platform
const { Online, createHost, restoreHost } = roomNetwork((token) => platform.invite(token))
type Session = InstanceType<typeof Online>
let session: Session | undefined
let saved: GameMatch | undefined, local: GameMatch | undefined, view: View | undefined
let count = 3,
  chosen: Token = tokens[0]
let timer = 0,
  toastTimer = 0,
  receiptTimer = 0,
  request = 0
let busy = true
let bid: SealedBid | undefined

function message(text: string) {
  toast.textContent = text
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    toast.textContent = ''
  }, 4000)
}
function update() {
  clearTimeout(timer)
  const playing = !!view && !view.outcome && !panel.open && !busy
  platform.setPlaying(playing && (!session || session.display.connected))
  if (!playing || platform.paused || !local || !view || view.moves.length) return
  const match = local
  // During a sealed auction several seats can have a move at once.
  const bot = view.players
    .slice(1)
    .map((p) => match.getView(p.id))
    .find((p) => p.moves.length)
  if (!bot) return
  timer = window.setTimeout(
    () => {
      if (local !== match || panel.open || platform.paused) return
      playLocal(bot.viewerId, chooseBotMove(bot).id)
    },
    bot.phase === 'auction' ? 330 : 800,
  )
}
function show(title: string, html: string, kind = '') {
  panel.dataset.kind = kind
  panel.innerHTML = `<header><h2 id="heading">${esc(title)}</h2>${tool('close', 'Закрыть', 'close')}</header><div class="content">${html}</div>`
  if (!panel.open) panel.showModal()
  panel.scrollTop = 0
  update()
}
panel.addEventListener('close', () => {
  if (panel.open) return
  panel.replaceChildren()
  update()
})
function menu() {
  panel.close()
  local = view = bid = undefined
  document.body.className = 'start'
  app.innerHTML = home(count, saved?.getView(first))
  update()
}
async function load() {
  const id = ++request
  busy = true
  saved = undefined
  try {
    const raw = await platform.saves.load(slot)
    if (id !== request) return
    if (raw !== null) {
      const match = restoreGame(raw)
      const v = match.getView(first)
      if (!v.outcome) {
        saved = match
        count = v.players.length
        chosen = v.players[0]!.token
      }
    }
  } catch {
    if (id === request) message('Сохранение недоступно. Можно начать новую партию.')
  }
  if (id !== request) return
  busy = false
  if (!session) menu()
}

function configure(online: boolean) {
  if (online && !platform.canInvite)
    return show('Игра по сети', '<p>Для приглашений откройте игру по HTTPS на сайте Deckforge.</p>')
  show(online ? 'Игра по сети' : 'Игра с ботами', setup(count, chosen, online), online ? 'online' : 'solo')
}
function results() {
  if (!view?.outcome) return
  show(
    'Итоги партии',
    standings(view) +
      btn('log', 'Судовой журнал', 'log', 'link') +
      (session
        ? btn('leave', 'Выйти из комнаты', 'back', 'primary')
        : btn('exit', 'В главное меню', 'back', 'primary')),
    'results',
  )
}
function draw(next: View) {
  const prev = view
  const origin = new Map(
    [...app.querySelectorAll<HTMLElement>('[data-boat]')].map((e) => [
      e.dataset.boat,
      e.getBoundingClientRect(),
    ]),
  )
  view = next
  const waiting = session?.closed
    ? 'Комната закрыта'
    : session?.info ||
      (session && !session.display.connected
        ? 'Ждём подключения игроков…'
        : session?.pendingMove
          ? 'Отправляем ход…'
          : '')
  document.body.className = 'playing'
  const scroll = app.querySelector('.roster')?.scrollLeft ?? 0
  // Keep the last settlement visible on compact screens while the next captain rolls.
  const previousReceipt = app.querySelector('.receipt')?.textContent
  app.innerHTML = table(next, !!session, waiting)
  const receipt = app.querySelector<HTMLElement>('.receipt')!
  if (prev && next.phase === 'roll' && next.log.length > prev.log.length) {
    receipt.textContent = next.log.at(-1)!
    clearTimeout(receiptTimer)
    receiptTimer = window.setTimeout(() => app.querySelector('.receipt')?.replaceChildren(), 2600)
  } else if (previousReceipt) receipt.textContent = previousReceipt
  app.querySelector('.roster')!.scrollLeft = scroll
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    for (const boat of app.querySelectorAll<HTMLElement>('[data-boat]')) {
      const from = origin.get(boat.dataset.boat)
      if (!from) continue
      const to = boat.getBoundingClientRect()
      const x = from.left - to.left,
        y = from.top - to.top
      if (Math.abs(x) + Math.abs(y) < 20) continue
      boat.animate(
        [
          { transform: `translate(${x}px,${y}px)` },
          { transform: `translate(${x * 0.45}px,${y * 0.5 - 18}px) rotate(9deg)` },
          { transform: 'none' },
        ],
        { duration: 500, easing: 'ease-in-out' },
      )
    }
  }
  if (next.outcome && !prev?.outcome) results()
  update()
}
function saveAndDraw() {
  const match = local!,
    next = match.getView(first)
  saved = next.outcome ? undefined : match
  const write = next.outcome ? platform.saves.clear(slot) : platform.saves.save(slot, match.save())
  void write.catch(() => message('Не удалось записать прогресс. Партия продолжается.'))
  draw(next)
}
function newGame() {
  panel.close()
  const team = [chosen, ...tokens.filter((t) => t !== chosen)].slice(0, count)
  local = startGame(team, seed())
  saveAndDraw()
}
function playLocal(id: string, moveId: string) {
  if (!local?.submit(id, moveId)) return message('Ход уже недоступен.')
  saveAndDraw()
}

function roomContent(s: Session) {
  const lobby = s.lobby
  const status = s.frame?.status
  const team = lobby?.slots ?? status?.team ?? []
  const here = lobby?.present ?? status?.present ?? []
  const me = lobby?.me ?? status?.me
  const roster = team
    .map((t) =>
      t
        ? `<span class="guest${here.includes(t) ? '' : ' away'}">${ship(t as Token)}${names[t as Token]}${me === t ? ' · вы' : ''}</span>`
        : '<span class="guest away">Свободно</span>',
    )
    .join('')
  const prompt =
    s.info ||
    (s.closed
      ? 'Комната закрыта'
      : lobby
        ? lobby.ready
          ? s.hosting
            ? 'Все на борту. Можно начинать!'
            : 'Ведущий скоро начнёт партию.'
          : s.hosting
            ? 'Отправьте одну ссылку всем гостям.'
            : s.picking
              ? 'Подтверждаем выбор…'
              : lobby.me
                ? 'Ожидаем остальных капитанов.'
                : team.includes(null)
                  ? 'Выберите свободный корабль.'
                  : 'Все места заняты.'
        : status
          ? s.display.connected
            ? 'Все капитаны на связи.'
            : 'Ждём возвращения игроков…'
          : 'Подключаемся…')
  return `<div class="room-view">
    ${team.length ? `<p class="overline">За столом ${here.length} из ${team.length}</p><div class="guests">${roster}</div>` : ''}
    <p role="status">${esc(prompt)}</p>
    ${
      lobby && !s.closed
        ? s.hosting
          ? `
      <input id="share-url" aria-label="Приглашение" readonly value="${esc(s.invite)}">
      ${btn('copy', 'Скопировать ссылку', 'copy', lobby.ready ? 'secondary' : 'primary')}
      ${btn('start', 'Начать партию', 'play', lobby.ready ? 'primary' : 'secondary', !lobby.ready || !!s.info)}
      <small>Держите вкладку открытой до конца игры.</small>`
          : fleet(lobby.me as Token | null, team, !!s.picking || (!lobby.me && !team.includes(null)))
        : ''
    }
    ${!s.closed && (s.info || (status && !s.display.connected)) ? btn('reconnect', 'Обновить соединение', 'globe') : ''}
    ${btn('exit', s.hosting && !s.closed ? 'Закрыть комнату' : 'Выйти из комнаты', 'back', 'link')}
  </div>`
}

function refresh(s: Session) {
  if (s !== session || busy) return
  if (s.closed) platform.rememberRoom()
  const frame = s.frame
  if (frame?.view) {
    if (!view || panel.dataset.kind === 'dock' || panel.dataset.kind === 'account') panel.close()
    bid = reconcileBid(bid, s, frame)
    draw(frame.view)
    if (panel.open && panel.dataset.kind === 'room') show('Комната', roomContent(s), 'room')
  } else {
    document.body.className = 'start'
    app.innerHTML = `<section class="landing"><article class="ticket lobby">${brand}<h2>Игра по сети</h2>${roomContent(s)}</article></section>`
    update()
  }
}
function connect(source: ReturnType<typeof createHost> | string) {
  panel.close()
  ++request
  busy = false
  local = view = bid = undefined
  const s: Session = new Online(source, () => queueMicrotask(() => refresh(s)), message)
  session = s
  refresh(s)
  s.connect()
}
function accept(input: string) {
  if (session) return message('Сначала выйдите из текущей комнаты.')
  const token = parseInvitation(input)
  if (!token) return showJoin(true)
  platform.rememberRoom({ kind: 'guest', token })
  connect(token)
}
function showJoin(invalid = false) {
  show('Войти по ссылке', join)
  panel.querySelector<HTMLElement>('.error')!.hidden = !invalid
  panel.querySelector<HTMLInputElement>('#invitation')!.focus()
}
async function leave() {
  if (!session || busy) return
  busy = true
  panel.close()
  const s = session
  session = undefined
  view = undefined
  platform.rememberRoom()
  try {
    await s.leave()
  } finally {
    await load()
  }
}
function submit(m: Move) {
  if (!view) return
  panel.close()
  if (!session) return playLocal(view.viewerId, m.id)
  if (session.pendingMove || !session.display.connected) return
  if (!session.hosting && m.kind === 'bid' && m.bid !== undefined)
    bid = {
      round: view.round,
      player: view.activeId,
      dock: view.players.find((p) => p.id === view!.activeId)!.position,
      amount: m.bid,
      revision: session.frame!.revision,
    }
  session.play(m.id)
}

function controls(ui: string) {
  switch (ui) {
    case 'close':
      return panel.close()
    case 'rules':
      return show('Как играть', guide)
    case 'log':
      if (view)
        show(
          'Судовой журнал',
          view.log.length
            ? `<ol reversed>${[...view.log]
                .reverse()
                .map((t) => `<li>${esc(t)}</li>`)
                .join('')}</ol>`
            : '<p>В гавани пока тихо.</p>',
        )
      return
    case 'solo':
      return configure(false)
    case 'online':
      return configure(true)
    case 'resume':
      if (!saved) return
      panel.close()
      local = saved
      return draw(local.getView(first))
    case 'begin':
      if (saved)
        return show(
          'Начать заново?',
          `<p>Новая партия заменит сохранённую игру с ботами.</p>
        ${btn('replace', 'Начать заново', 'play', 'primary')}${btn('resume', 'Продолжить прежнюю игру', 'back')}`,
        )
      return newGame()
    case 'replace':
      return newGame()
    case 'join':
      return showJoin()
    case 'host': {
      if (session || !platform.canInvite) return
      const team = [chosen, ...tokens.filter((t) => t !== chosen)].slice(0, count)
      const source = createHost({ team, host: chosen, settings: {}, seed: seed() })
      platform.rememberRoom({ kind: 'host' })
      return connect(source)
    }
    case 'start':
      return session?.start()
    case 'copy':
      if (session)
        void platform.copy(session.invite).then(
          () => message('Ссылка скопирована'),
          () => {
            app.querySelector<HTMLInputElement>('#share-url')?.select()
            message('Скопируйте выделенную ссылку')
          },
        )
      return
    case 'reconnect':
      session?.retry()
      if (view) panel.close()
      return
    case 'room':
      if (session) show('Комната', roomContent(session), 'room')
      return
    case 'results':
      return results()
    case 'exit':
      if (!session) return menu()
      if (session.closed || !view || view.outcome) return leave()
      return show(
        'Покинуть комнату?',
        `<p>${session.hosting ? 'Комната закроется для всех.' : 'Другие игроки будут ждать вашего возвращения.'}</p>
         ${btn('leave', 'Покинуть комнату', 'back', 'primary')}${btn('close', 'Остаться за столом')}`,
      )
    case 'leave':
      return leave()
  }
}

document.addEventListener('click', (e) => {
  if (!platform || busy || platform.paused) return
  if (e.target === panel) {
    const rect = panel.getBoundingClientRect()
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)
      panel.close()
    return
  }
  const b = (e.target as Element).closest('button')
  if (!b || b.disabled) return
  const data = b.dataset
  if (data.ui) return controls(data.ui)
  if (data.count) {
    count = Number(data.count)
    app.innerHTML = home(count, saved?.getView(first))
    if (panel.open) configure(panel.dataset.kind === 'online')
    return
  }
  if (data.token) {
    if (session) return session.pick(data.token)
    chosen = data.token as Token
    return configure(panel.dataset.kind === 'online')
  }
  if (data.account && view) {
    const player = view.players.find((p) => p.token === data.account)!
    return show(names[player.token], account(view, player.token), 'account')
  }
  if (data.dock !== undefined && view) {
    const index = Number(data.dock)
    return show(
      docks[index]!.name,
      details(view, index, !session || (session.display.connected && !session.pendingMove)),
      'dock',
    )
  }
  if (data.move) {
    const m = view?.moves.find((m) => m.id === data.move)
    if (m) submit(m)
  }
})
panel.addEventListener('submit', (e) => {
  e.preventDefault()
  const v = panel.querySelector<HTMLInputElement>('#invitation')!.value
  if (parseInvitation(v)) accept(v)
  else panel.querySelector<HTMLElement>('.error')!.hidden = false
})
document.addEventListener('visibilitychange', () => {
  if (platform) update()
})
window.addEventListener('pagehide', (e) => {
  session?.dispose()
  if (!e.persisted) platform?.dispose()
})
window.addEventListener('pageshow', (e) => {
  if (e.persisted && session) location.reload()
})

async function launch() {
  platform = await openPlatform({
    languages: ['ru'],
    warn: message,
    onInvite: accept,
    onRestore() {
      session?.resume()
      update()
    },
    onSavesChanged() {
      if (!session) void load()
    },
  })
  const entry = platform.entry
  if (entry?.kind === 'host' || entry?.kind === 'guest') {
    try {
      const source = entry.kind === 'host' ? restoreHost() : parseInvitation(entry.token)
      if (!source) throw Error()
      connect(source)
    } catch {
      platform.rememberRoom()
      await load()
      message('Проверьте ссылку или создайте новую комнату.')
    }
  } else {
    await load()
    if (entry?.kind === 'join') {
      platform.rememberRoom()
      showJoin()
    }
  }
  platform.ready()
}
void launch()
