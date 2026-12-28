import { heroes, reactions, tiles } from './catalog.js'
import { startGame, type BoardMatch, type View } from './game.js'
import { playerCount, validPlayerCount } from './rules.js'
import { chooseBotMove } from './bot.js'
import { computerTurn, handoff, loadParty, saveParty, spectator } from './participants.js'
import { tileAt } from './geometry.js'
import { about, button, cmd, finished, help, heroInfo, lobby, passScreen, planInfo, prize,
  short, tileInfo, tool, topbar, variant } from './screens.js'
import { feedback } from './feedback.js'
import { animateMove, measure } from './motion.js'
import { flights, spectatorFlights } from './transitions.js'
import { coach, highlight, lessonAt, type Practice } from './coach.js'
import { lessonMove, lessonSummary } from './tutorial.js'
import { onlineCanAct, table, targets, type Notice, type Selection } from './table.js'
import { createHost, Online, restoreHost } from './online.js'
import { previewMove, remainingFlights, type Preview } from './preview.js'
import { readInvite } from '@deckforge/multiplayer'
import { Room, type RoomFrame } from './room.js'
import { roomPanel, roomScreen, roomSetup } from './room-ui.js'

const app = document.querySelector<HTMLElement>('#app')!
const bar = document.querySelector<HTMLElement>('#bar')!
const dialog = document.querySelector<HTMLDialogElement>('#panel')!
dialog.addEventListener('close', () => {
  if (!dialog.open) {
    dialog.replaceChildren()
    scheduleBot()
  }
})
const toast = document.querySelector<HTMLElement>('#toast')!
const key = 'deckforge.anatomy-board.2'
let team = ['rick', 'morty'], advanced = false, hidden = true
let bots = new Set<string>(), fast = false, paused = false
let botTimer: number | undefined
let match: BoardMatch | undefined, state: View | undefined, selected: Selection = {}
let online: Online | undefined
// Only the guest's rendering uses this projection. State and the journal
// always refer to the last frame received from the host.
let pendingVisual: { move: NonNullable<Online['pendingMove']>; preview: Preview } | undefined
let timer = 0

function say(text: string) {
  toast.textContent = text
  window.clearTimeout(timer)
  timer = window.setTimeout(() => { toast.textContent = '' }, 3000)
}
function panel(title: string, html: string) {
  window.clearTimeout(botTimer)
  dialog.innerHTML = `<header><h2 id="heading">${title}</h2>${tool('close','Закрыть','close')}</header><div class="content">${html}</div>`
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
}
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
let practice: Practice | undefined
let notice: Notice | undefined
let playing: ReturnType<typeof animateMove> | undefined
function isComputer(v = state) {
  return !practice && !online && !!v && computerTurn(v, bots)
}

function scheduleBot() {
  window.clearTimeout(botTimer)
  if (!isComputer() || paused || playing || dialog.open || document.hidden) return
  const expected = state
  botTimer = window.setTimeout(() => {
    if (expected !== state || dialog.open || document.hidden || paused) return
    void submit()
  }, fast ? 250 : 1000)
}
const motionKey = 'deckforge.anatomy-board.motion'
let motion = !reduced.matches
try { motion = localStorage.getItem(motionKey) !== 'off' && !reduced.matches } catch { /* Optional setting. */ }
function setMotion(value: boolean) {
  motion = value
  document.body.classList.toggle('static', !value)
}
setMotion(motion)
reduced.addEventListener('change', () => {
  if (reduced.matches) { setMotion(false); playing?.stop() }
})

function showResult() {
  if (state?.result) panel(practice ? 'Обучение завершено' : 'Итоги партии',
    finished(state, practice ? { text: lessonSummary.text, resume: !!practice.original } : undefined, !!online))
}
function rulesPanel() {
  panel('Как играть', `<div class="options">
    ${!practice && !online ? button('lesson', 'Пройти обучение', 'btn', 'book') : ''}
    <button class="btn" data-ui="motion" aria-pressed="${motion}">Анимации ${motion ? 'включены' : 'выключены'}</button>
    </div>${!practice && !online && state ? '<small>Обучение проходит отдельно. Ваша партия сохранится.</small>' : ''}
    <p>В «Стопке» лежат квадраты для добора. «Сброс» пополняется при сбросе с руки и розыгрыше фокус-групп. Морти возвращает лишний квадрат под стопку. Реакции организма берутся из отдельной колоды.</p>
    ${help}`)
}
let scale = 1, panX = 0, panY = 0
function fit() {
  const box = app.querySelector<HTMLElement>('.map')
  if (!box) return
  const w = Number(box.dataset.w), h = Number(box.dataset.h)
  const width = box.clientWidth, height = box.clientHeight
  const size = Math.min(163, (width - 22) / w, (height - 22) / h) * scale
  const limit = (p: number, gridSize: number, viewport: number) => {
    const max = Math.max(0, (gridSize - viewport) / 2 + size * .5)
    return Math.max(-max, Math.min(max, p))
  }
  panX = limit(panX, size * w, width)
  panY = limit(panY, size * h, height)
  box.style.setProperty('--size', size + 'px')
  box.style.setProperty('--pan-x', panX + 'px')
  box.style.setProperty('--pan-y', panY + 'px')
}
function resetMap() { scale = 1; panX = 0; panY = 0 }
const observer = new ResizeObserver(fit)
function draw(resolution?: View) {
  observer.disconnect()
  const v = resolution ?? state
  const scroll = app.querySelector('.cards')?.scrollLeft ?? 0
  const tip = practice && v && !v.result && !resolution ? coach(v, practice.index, selected) : undefined
  bar.innerHTML = resolution ? `<div class="brand">DECKFORGE</div><nav>${button('skip-animation','Пропустить','btn','arrow')}</nav>` :
    topbar(!!v, !!v && !hidden && !isComputer(v), !!practice, !!online)
  app.inert = !!resolution
  // Hold the previous viewport during a flight, even when the controls below
  // the board collapse. A new track may extend beyond these bounds.
  const previous = resolution && app.querySelector<HTMLElement>('.map')
  const display = { ...(!practice ? { bots, fast, paused } : {}),
    ...(online ? { online: online.display } : {}),
    ...(pendingVisual ? { preview: pendingVisual.preview } : {}),
    ...(tip ? { coach: tip.html } : {}), ...(notice ? { notice } : {}),
    ...(previous ? { bounds: previous.dataset.bounds!.split(' '), height: previous.offsetHeight } : {}) }
  // On reload there is no public notice. Never use private log entries as a handoff recap.
  app.innerHTML = v ? (hidden ? passScreen({ ...v, log: [] }, notice) : table(v, selected, display)) :
    online ? roomScreen(roomContent()) : lobby(team, advanced, bots)
  const box = app.querySelector('.map')
  if (box) { observer.observe(box); fit() }
  const hand = app.querySelector('.cards')
  if (hand) hand.scrollLeft = scroll
  if (tip) highlight(app, tip)
}

function roomContent() {
  const session = online!
  return roomPanel(session.frame?.status, session.info, session.hosting, session.invites, session.closed)
}

function enterRoom(source: ReturnType<typeof createHost> | string) {
  dialog.close()
  hidden = false
  // Let the transport flush its WebSocket sends before rebuilding the board.
  const session: Online = new Online(source, (frame, accepted) => queueMicrotask(() => {
    if (online === session) refreshRoom(frame, accepted)
  }), say)
  online = session
  refreshRoom(online.frame)
  online.connect()
}

function showPending(view: View, move: NonNullable<Online['pendingMove']>) {
  const first = pendingVisual?.move !== move
  if (first) {
    const preview = previewMove(view, move.id)
    pendingVisual = preview ? { move, preview } : undefined
  }
  const plan = pendingVisual?.preview.flights
  const before = first && plan?.length && motion && !document.hidden && !dialog.open &&
    typeof Element.prototype.animate === 'function' ? measure(app) : undefined
  draw()
  const hand = app.querySelector('.cards')
  if (first && hand && pendingVisual?.preview.backs) hand.scrollLeft = hand.scrollWidth
  if (!before || !plan) return
  const effect = playing = animateMove(app, before, plan, undefined, 2)
  void effect.done.then(() => {
    if (playing !== effect) return
    effect.stop()
    playing = undefined
  })
}

function refreshRoom(frame?: RoomFrame, accepted?: Online['pendingMove']) {
  const session = online!
  const shown = pendingVisual
  const confirmed = shown && shown.move === accepted ? shown.preview : undefined
  // A fast reply can arrive in mid-flight. Finish the gesture once, unless
  // a newer frame, a refusal or a closed room supersedes it in the meantime.
  if (confirmed && playing) {
    void playing.done.then(() => {
      if (online === session && session.frame === frame && pendingVisual === shown) refreshRoom(frame, accepted)
    })
    return
  }
  const previous = state
  playing?.stop()
  playing = undefined
  if (frame) {
    state = frame.view
    bots = new Set(frame.status.bots)
    if (frame.notice) notice = frame.notice
  }
  selected = {}
  const started = !previous && !!state
  if (started || session.closed || dialog.querySelector('[data-move]')) dialog.close()
  if (started) window.scrollTo(0, 0)
  if ((dialog.open && dialog.querySelector('.room-panel')) || (session.closed && state))
    panel('Сетевая комната', roomContent())
  const pending = session.pendingMove
  if (state && pending && pending.revision === session.frame?.revision) return showPending(state, pending)
  pendingVisual = undefined
  const finish = () => {
    draw()
    if (!previous?.result && state?.result) showResult()
  }
  const plan = confirmed ? remainingFlights(confirmed, frame?.flights ?? []) : shown ? [] : frame?.flights
  if (!previous || !state || !plan?.length || !notice || dialog.open || !motion ||
    document.hidden || !Element.prototype.animate) return finish()
  // A newer position can arrive before a flight ends. Only the current
  // animation may restore the controls, and it never submits a command.
  const before = measure(app)
  draw({ ...state, active: previous.active, moves: [], prompt: '', result: null })
  const ownMove = previous.players[previous.active]?.id === previous.viewerId
  const effect = playing = animateMove(app, before, plan, notice, ownMove ? 2 : 1)
  void effect.done.then(() => {
    if (playing !== effect) return
    effect.stop()
    playing = undefined
    finish()
  })
}

async function copyLink(hero: string) {
  const url = online?.invites[hero]
  if (!url) return
  try {
    await navigator.clipboard.writeText(url)
    say('Ссылка для героя ' + short(hero) + ' скопирована')
  } catch {
    const root = dialog.open ? dialog : app
    root.querySelector('details')?.setAttribute('open', '')
    const input = [...root.querySelectorAll('input')].find(field => field.value === url)
    input?.focus()
    input?.select()
    say('Скопируйте выделенную ссылку')
  }
}

async function leaveRoom() {
  await online?.leave()
  history.replaceState(null, '', location.pathname + location.search)
  location.reload()
}

function save() {
  if (!practice) {
    try { localStorage.setItem(key, JSON.stringify(saveParty(match!, bots))) }
    catch { say('Хранилище недоступно. Игра продолжится без автосохранения.') }
  }
  // A reaction may ask a player other than the turn owner to answer.
  return match!.actorId
}
function sync(cover: boolean, viewer = save()) {
  const view = match!.getView(viewer)
  state = isComputer(view) ? spectator(view) : view
  hidden = cover && !practice && handoff(view, bots)
  // The dialog's close event can arrive after the next player's handoff.
  if (hidden || isComputer()) dialog.replaceChildren()
  selected = {}
  resetMap()
  draw()
  if (hidden || (cover && isComputer())) window.scrollTo(0,0)
  if (state.result) showResult()
  scheduleBot()
}

function runLesson(index = 0) {
  dialog.close()
  practice = { index, original: practice ? practice.original : match }
  notice = undefined
  match = lessonAt(index)
  window.scrollTo(0,0)
  sync(false)
}
function leaveLesson() {
  dialog.close()
  match = practice!.original
  practice = state = notice = undefined
  selected = {}
  window.scrollTo(0,0)
  if (match) sync(true, match.actorId)
  else draw()
}

async function submit(id?: string) {
  if (online) {
    if (id && state && !playing && onlineCanAct(state, online.display)) {
      dialog.close()
      online.play(id)
    }
    return
  }
  if (!state || !match || hidden || playing) return
  const computer = isComputer()
  if (computer !== (id === undefined)) return
  const who = match.actorId
  const before = computer ? match.getView(who) : state
  const move = computer ? chooseBotMove(before) : before.moves.find(m => m.id === id)
  if (!move || (practice && lessonMove(before, practice.index).id !== id)) return
  const frames = motion && typeof Element.prototype.animate === 'function' ? measure(app) : undefined
  const result = match.submit(who, move.action)
  if (!result.ok) {
    if (computer) {
      paused = true
      draw()
      return say('Не удалось выполнить ход компьютера. Партия приостановлена.')
    }
    return say('Ход недоступен. Выберите другой вариант.')
  }
  dialog.close()
  // Persist the committed position before the first frame. Motion never submits commands.
  const next = save()
  const after = match.getView(who)
  notice = feedback(before, move, after)
  if (practice) practice.index++
  selected = {}
  resetMap()
  try {
    const plan = frames && flights(before, move, after)
    if (frames && plan?.length) {
      // Retain this player's perspective through the last flight. The next hand
      // is only rendered after the privacy screen has been dismissed.
      const frame = { ...after, active: before.active, result: null, moves: [], prompt: '' }
      draw(computer ? spectator(frame) : frame)
      const cards = app.querySelector('.cards')
      if (cards && plan.some(f => f.to.startsWith('tile:'))) cards.scrollLeft = cards.scrollWidth
      const visible = computer ? spectatorFlights(plan, before.active) : plan
      playing = animateMove(app, frames, visible, notice, computer && fast ? 4 : 1)
      await playing.done
    }
  } finally {
    playing?.stop()
    playing = undefined
    sync(next !== who, next)
  }
}
window.addEventListener('resize', () => playing?.stop())
document.addEventListener('visibilitychange', () => {
  if (document.hidden) playing?.stop()
  scheduleBot()
})
function chooseTile(id: string) {
  const v = state!, t = tiles[id]!
  if (online && !onlineCanAct(v, online.display)) return panel(t.name, tileInfo(t))
  const options = v.moves.filter(m => m.kind !== 'build' && m.tile === id)
  if (options.length) {
    const words: Record<string,string> = { reveal: 'Показать · +1 ПО', passTile: 'Передать соседу', return: 'Под стопку', discard: 'Сбросить' }
    const option = options[0]!
    const destination = option.kind === 'discard' ? 'Квадрат уйдёт в сброс.' :
      option.kind === 'return' ? 'Квадрат ляжет под стопку, откуда его можно будет взять снова.' : v.prompt
    return panel(t.name, tileInfo(t) + `<p>${destination}</p>` +
      cmd(option.id, words[option.kind]!, 'primary wide' + (practice ? ' guide-target' : '')))
  }
  if (id === selected.focus || id === selected.tile) { selected = {}; draw(); return }
  if (v.moves.some(m => m.focus === id)) { selected = { focus: id }; draw(); return }
  const focus = selected.focus
  if (v.moves.some(m => m.kind === 'build' && m.tile === id && m.focus === focus)) {
    selected = focus ? { focus, tile: id } : { tile: id }
    draw()
    return
  }
  const reason = v.phase === 'action' ? (focus ? 'Этот квадрат не подходит к выбранной фокус-группе.' :
    'Сейчас нет подходящего места для этого квадрата.') : 'Строить можно в фазе действия.'
  panel(t.name, tileInfo(t) + `<p class="note">${reason}</p>`)
}
function chooseCell(key: string) {
  const v = state!, here = tileAt(v.board, key)
  if (online && !onlineCanAct(v, online.display)) {
    if (here) panel(here.name, tileInfo(here, v, key))
    return
  }
  if ((selected.shifting || v.moves.some(m => m.kind === 'slide')) && v.moves.some(m => m.from === key)) {
    if (selected.from === key) delete selected.from
    else selected.from = key
    draw()
    return
  }
  const options = targets(v, selected).filter(m => m.cell === key)
  if (options.length === 1) return submit(options[0]!.id)
  if (here) panel(here.name, tileInfo(here, v, key) + options.map(m => cmd(m.id, m.label, 'btn wide')).join(''))
}

function controls(ui: string) {
  const v = state
  if (ui.startsWith('hero/')) {
    const h = ui.slice(5)
    return panel(heroes[h]!.name, heroInfo(h, v && (practice || online && !onlineCanAct(v, online.display)) ?
      { ...v, moves: [] } : v))
  }
  if (ui.startsWith('host/') && !online && !match) {
    const hero = ui.slice(5)
    const room = new Room(team, bots, advanced, hero, crypto.getRandomValues(new Uint32Array(1))[0]!)
    history.replaceState(null, '', '#host')
    return enterRoom(createHost(room))
  }
  if (ui.startsWith('copy/') && online) return copyLink(ui.slice(5))
  switch (ui) {
    case 'online':
      if (!validPlayerCount(team.length)) return say(`Выберите от ${playerCount.min} до ${playerCount.max} героев.`)
      if (team.length - bots.size < 2) return say('Выберите хотя бы двух героев под управлением людей.')
      if (location.protocol === 'file:' || !window.isSecureContext)
        return panel('Игра по сети', '<p>Для приглашения по ссылке откройте онлайн-версию игры по HTTPS.</p>')
      return panel('Кем будете играть?', roomSetup(team, bots, advanced))
    case 'room': return panel('Сетевая комната', roomContent())
    case 'room-start': return online?.start()
    case 'room-retry':
      online?.retry()
      if (state) dialog.close()
      return say('Восстанавливаем связь…')
    case 'room-leave':
      if (online?.hosting && !state?.result) return panel('Закрыть комнату?',
        '<p>Партия завершится для всех, а ссылки перестанут действовать.</p>' +
        button('room-confirm','Закрыть комнату','primary wide') + button('close', 'Отмена', 'btn wide'))
      return leaveRoom()
    case 'room-confirm': return leaveRoom()
    case 'help': return rulesPanel()
    case 'motion':
      setMotion(!motion)
      try { localStorage.setItem(motionKey, motion ? 'on' : 'off') } catch { /* Optional setting. */ }
      return rulesPanel()
    case 'lesson': return runLesson()
    case 'leave-lesson': return leaveLesson()
    case 'previous':
      if (selected.tile) { selected = {}; break }
      if (practice) return runLesson(Math.max(0, practice.index - 1))
      return
    case 'skip-animation': return playing?.stop()
    case 'bot-pause':
    case 'bot-speed':
      if (!isComputer()) return
      if (ui === 'bot-speed') fast = !fast
      else paused = !paused
      draw()
      scheduleBot()
      return
    case 'last':
      if (!notice) return
      return panel('Последнее действие', `<h3>${notice.title}</h3><p>${notice.detail}</p>
        <p>Участники · ${notice.seats.map(i => v!.players[i]!.name).join(', ')}</p>
        ${notice.cells.flatMap(cell => {
          const t = tileAt(v!.board, cell)
          return t ? [tileInfo(t, v, cell)] : []
        }).join('')}`)
    case 'about': return panel('Об адаптации', about)
    case 'close': return dialog.close()
    case 'start':
      if (!validPlayerCount(team.length) || team.every(id => bots.has(id))) return
      paused = false
      notice = undefined
      match = startGame(team, advanced, crypto.getRandomValues(new Uint32Array(1))[0]!)
      return sync(true)
    case 'open': hidden = false; break
    case 'hide': hidden = !v?.result; selected = {}; break
    case 'restart':
      if (!v?.result) return panel('Новая партия', '<p>Завершить текущую партию? Её сохранение будет удалено.</p>' +
        button('clear','Завершить и выбрать героев','primary wide') + button('close', 'Продолжить игру', 'btn wide'))
      return controls('clear')
    case 'clear':
      window.clearTimeout(botTimer)
      dialog.close()
      try { localStorage.removeItem(key) } catch { /* Storage is optional. */ }
      team = v!.players.map(p => p.hero)
      advanced = v!.advanced
      state = match = notice = undefined
      selected = {}
      window.scrollTo(0, 0)
      break
    case 'log': return panel('Журнал партии', '<ol class="log">' + [...v!.log].reverse()
      .map(line => `<li class="${line.startsWith('Ход ') ? 'turn-log' : ''}">${line}</li>`).join('') + '</ol>')
    case 'stock': {
      const current = v!
      return panel('Парк и организм', `<p>В стопке осталось ${current.left}, в сбросе — ${current.discarded}.
        ${current.recycled ? 'Стопка уже обновлена. Когда она опустеет, игра закончится.' : 'Сброс вернётся в игру один раз.'}</p>
        <p>Осталось реакций — ${current.reactionsLeft}. ${current.countdown === null ? 'Инфарктов ещё не было.' : 'До конца осталось ходов — ' + current.countdown + '.'}</p>
        <h3>Болезни на поле</h3>${current.diseases.map(d => {
          const r = reactions[d.id]!
          return `<p><b>${r.name}${variant(r.variant)}</b> · ${tileAt(current.board, d.pos)!.name}<br>${r.text} Награда — ${prize(r)}.</p>`
        }).join('') || '<p>Болезней нет.</p>'}
        <h3>Временные эффекты</h3>${current.effects.map(e => `<p>${short(current.players[e.seat]!.hero)} · ${reactions[e.id]!.name}${variant(reactions[e.id]!.variant)}<br>${reactions[e.id]!.text}</p>`).join('') || '<p>Активных эффектов нет.</p>'}`)
    }
    case 'plan': {
      const plan = v?.players.find(p => p.id === v.viewerId)?.plan
      if (v && plan) panel('Секретный план', planInfo(v, plan))
      return
    }
    case 'shift': selected = { shifting: true }; break
    case 'cancel': selected = {}; break
    case 'result': return showResult()
    case 'fit': resetMap(); return fit()
    case 'plus': scale = Math.min(15, scale * 1.4); return fit()
    case 'minus': scale = Math.max(.6, scale / 1.4); return fit()
  }
  draw()
}

let start: { x:number; y:number; ox:number; oy:number } | undefined, dragged = false
app.addEventListener('pointerdown', e => {
  dragged = false
  const target = e.target as Element
  if (target.closest('.map') && !target.closest('.zoom')) start = { x:e.clientX, y:e.clientY, ox:panX, oy:panY }
})
app.addEventListener('pointermove', e => {
  if (!start) return
  const x = e.clientX - start.x, y = e.clientY - start.y
  if (Math.hypot(x, y) < 6 && !dragged) return
  dragged = true
  app.setPointerCapture(e.pointerId)
  panX = start.ox + x; panY = start.oy + y; fit()
})
for (const name of ['pointerup','pointercancel']) document.addEventListener(name, () => { start = undefined })
document.addEventListener('click', e => {
  if (e.target === dialog) {
    const r = dialog.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close()
    return
  }
  const el = (e.target as Element).closest('button')
  if (!el || el.disabled || (el.dataset.cell && dragged && e.detail)) return
  if (playing && el.dataset.ui !== 'skip-animation') return
  const { ui, hero, mode, move, tile, cell, bot } = el.dataset
  if (ui) return controls(ui)
  if (online?.display.sending) return
  if (bot && !match && team.includes(bot)) {
    if (bots.has(bot)) bots.delete(bot)
    else bots.add(bot)
    draw()
    app.querySelector<HTMLButtonElement>(`[data-bot="${bot}"]`)?.focus({ preventScroll: true })
  } else if (hero) {
    if (team.includes(hero)) {
      team = team.filter(id => id !== hero)
      bots.delete(hero)
    } else if (team.length < playerCount.max) team.push(hero)
    else return say(`В партии до ${playerCount.max} игроков. Чтобы заменить героя, снимите выбор с другого.`)
    draw()
  } else if (mode) { advanced = mode === '1'; draw() }
  else if (move) submit(move)
  else if (tile) chooseTile(tile)
  else if (cell) chooseCell(cell)
})
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || dialog.open || !state || hidden) return
  if (playing) playing.stop()
  else controls('cancel')
})
function load() {
  if (location.hash === '#host' || location.hash.startsWith('#join=')) {
    try {
      const source = location.hash === '#host' ? restoreHost() : readInvite(location.hash)
      if (source) return enterRoom(source)
    } catch {
      online?.dispose()
      online = undefined
      bar.replaceChildren()
    }
    app.innerHTML = roomScreen(roomPanel(undefined, 'Комната не найдена. Проверьте ссылку или вернитесь к выбору героев.', false, {}, true))
    return
  }
  let data
  try { data = localStorage.getItem(key) } catch { say('В этом браузере автосохранение недоступно.') }
  if (data) {
    try {
      const party = loadParty(JSON.parse(data))
      match = party.match
      bots = party.bots
      return sync(true, match.actorId)
    } catch { say('Сохранение не удалось прочитать. Можно начать новую партию.') }
  }
  draw()
}
window.addEventListener('pagehide', () => online?.dispose())
window.addEventListener('pageshow', event => { if (event.persisted && online) location.reload() })
window.addEventListener('hashchange', () => location.reload())
load()
