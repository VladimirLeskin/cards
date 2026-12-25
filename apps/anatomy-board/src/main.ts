import { heroes, reactions, tiles } from './catalog.js'
import { boardGame, startGame, type BoardMatch, type View } from './game.js'
import { tileAt } from './geometry.js'
import { about, button, cmd, finished, help, heroInfo, lobby, passScreen, planInfo, prize,
  short, tileInfo, tool, topbar, variant } from './screens.js'
import { table, targets, type Selection } from './table.js'

const app = document.querySelector<HTMLElement>('#app')!
const bar = document.querySelector<HTMLElement>('#bar')!
const dialog = document.querySelector<HTMLDialogElement>('#panel')!
const toast = document.querySelector<HTMLElement>('#toast')!
const key = 'deckforge.anatomy-board.1'
let team = ['rick', 'morty'], advanced = false, hidden = true
let match: BoardMatch | undefined, state: View | undefined, selected: Selection = {}
let timer = 0

function say(text: string) {
  toast.textContent = text
  window.clearTimeout(timer)
  timer = window.setTimeout(() => { toast.textContent = '' }, 3000)
}
function panel(title: string, html: string) {
  dialog.innerHTML = `<header><h2 id="heading">${title}</h2>${tool('close','Закрыть','close')}</header><div class="content">${html}</div>`
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
}
function showResult() {
  if (state?.result) panel('Итоги партии', finished(state))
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
function draw() {
  observer.disconnect()
  const v = state
  const scroll = app.querySelector('.cards')?.scrollLeft ?? 0
  bar.innerHTML = topbar(!!v, !!v && !hidden)
  app.innerHTML = v ? (hidden ? passScreen(v) : table(v, selected)) : lobby(team, advanced)
  const box = app.querySelector('.map')
  if (box) { observer.observe(box); fit() }
  const hand = app.querySelector('.cards')
  if (hand) hand.scrollLeft = scroll
}

function sync(cover: boolean) {
  const data = match!.save()
  state = match!.getView(data.turn.playerIds[0]!)
  hidden = cover && !state.result
  selected = {}
  resetMap()
  draw()
  if (hidden) window.scrollTo(0,0)
  if (state.result) showResult()
  try { localStorage.setItem(key, JSON.stringify(data)) }
  catch { say('Хранилище недоступно. Игра продолжится без автосохранения.') }
}
function submit(id: string) {
  if (!state || !match || hidden) return
  const who = state.viewerId
  const motion = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const before = new Map(Array.from(app.querySelectorAll<HTMLElement>('[data-piece]'), el =>
    [el.dataset.piece, el.getBoundingClientRect()] as const))
  const result = match.submit(who, { kind: 'move', id })
  if (!result.ok) return say('Ход недоступен. Выберите другой вариант.')
  dialog.close()
  const current = match.getView(who)
  sync(current.turn.playerIds[0] !== who)
  if (hidden || !motion) return
  for (const el of app.querySelectorAll<HTMLElement>('[data-piece]')) {
    const start = before.get(el.dataset.piece)
    if (!start) continue
    const end = el.getBoundingClientRect()
    const dx = start.left - end.left, dy = start.top - end.top
    if (Math.hypot(dx, dy) < 3) continue
    el.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'translate(0,0)' }],
      { duration: 280, easing: 'cubic-bezier(.2,.8,.3,1)' })
  }
}
function chooseTile(id: string) {
  const v = state!, t = tiles[id]!
  const options = v.moves.filter(m => m.kind !== 'build' && m.tile === id)
  if (options.length) {
    const words: Record<string,string> = { reveal: 'Показать · +1 ПО', passTile: 'Передать соседу', return: 'Под стопку', discard: 'Сбросить' }
    return panel(t.name, tileInfo(t) + cmd(options[0]!.id, words[options[0]!.kind]!, 'primary wide'))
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
    return panel(heroes[h]!.name, heroInfo(h, v))
  }
  switch (ui) {
    case 'help': return panel('Как играть', help)
    case 'about': return panel('Об адаптации', about)
    case 'close': return dialog.close()
    case 'start':
      match = startGame(team, advanced, crypto.getRandomValues(new Uint32Array(1))[0]!)
      return sync(true)
    case 'open': hidden = false; break
    case 'hide': hidden = !v?.result; selected = {}; break
    case 'restart':
      if (!v?.result) return panel('Новая партия', '<p>Завершить текущую партию? Её сохранение будет удалено.</p>' +
        button('clear','Завершить и выбрать героев','primary wide') + button('close', 'Продолжить игру', 'btn wide'))
      return controls('clear')
    case 'clear':
      dialog.close()
      try { localStorage.removeItem(key) } catch { /* Storage is optional. */ }
      team = v!.players.map(p => p.hero)
      advanced = v!.advanced
      state = match = undefined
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
    case 'plan': return panel('Секретный план', planInfo(v!, v!.players[v!.active]!.plan!))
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
  if (!el || (el.dataset.cell && dragged && e.detail)) return
  const { ui, hero, mode, move, tile, cell } = el.dataset
  if (ui) return controls(ui)
  if (hero) {
    if (team.includes(hero)) team = team.filter(id => id !== hero)
    else if (team.length < 4) team.push(hero)
    else return say('Максимум четыре игрока. Сначала снимите выбор с одного героя.')
    draw()
  } else if (mode) { advanced = mode === '1'; draw() }
  else if (move) submit(move)
  else if (tile) chooseTile(tile)
  else if (cell) chooseCell(cell)
})
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !dialog.open && state && !hidden) controls('cancel')
})
function load() {
  let data
  try { data = localStorage.getItem(key) } catch { say('В этом браузере автосохранение недоступно.') }
  if (data) {
    try {
      const snapshot = JSON.parse(data)
      match = boardGame(snapshot.park.advanced).restoreMatch(snapshot)
      return sync(true)
    } catch { say('Сохранение не удалось прочитать. Можно начать новую партию.') }
  }
  draw()
}
load()
