import { playerIdForSeat, type Match } from '@deckforge/engine'
import { back, cardName, face, mark } from './cards.js'
import { decorate, icon } from './decoration.js'
import { createDrunkard, type DrunkardState, type Face } from './game.js'
import { collect, fly } from './motion.js'

type Mode = 'solo' | 'local'
type View = ReturnType<Match<DrunkardState>['getView']>
const seats = [playerIdForSeat(0), playerIdForSeat(1)] as const
const game = createDrunkard()
const key = 'deckforge.drunkard.v1'
const find = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!
const modal = find<HTMLDialogElement>('#modal')
const play = find<HTMLButtonElement>('#play')
const settings = find<HTMLFormElement>('#settings')
const piles = [0, 1].map(i => find<HTMLButtonElement>('#pile' + i))
const slots = [0, 1].map(i => find('#slot' + i))
const names = (mode: Mode) => mode === 'solo' ? ['Вы', 'Компьютер'] : ['Игрок 1', 'Игрок 2']

function start(mode: Mode) {
  const seed = crypto.getRandomValues(new Uint32Array(1))[0]!
  return game.createMatch({ seed, players: names(mode).map(name => ({ name })) })
}

function load(): { mode: Mode; match: Match<DrunkardState> } {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (saved && (saved.mode === 'solo' || saved.mode === 'local')) {
      return { mode: saved.mode, match: game.restoreMatch(saved.match) }
    }
  } catch { /* Missing storage or an incompatible snapshot starts a fresh game. */ }
  return { mode: 'solo', match: start('solo') }
}

let { mode, match } = load()
let autoplay = false
let speed = 1
let timer: number | undefined
let sound = true
let audio: AudioContext | undefined
let view = match.getView(seats[0])
// The engine already awarded these cards. Keep them on the felt until they land.
let trick: { winner: number; table: Face[] } | undefined

function save() {
  try { localStorage.setItem(key, JSON.stringify({ mode, match: match.save() })) }
  catch { /* File previews and private windows may disable persistent storage. */ }
}

// A short brush of filtered noise simulates sliding a card across the felt.
function rustle() {
  if (!sound || !window.AudioContext) return
  try {
    audio ??= new AudioContext()
    const ctx = audio
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
    const duration = .105
    const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * duration), ctx.sampleRate)
    const samples = noise.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
    const source = ctx.createBufferSource(), gain = ctx.createGain(), filter = ctx.createBiquadFilter()
    source.buffer = noise
    filter.type = 'bandpass'
    filter.frequency.value = 1800
    const t = ctx.currentTime
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(.14, t + .015)
    gain.gain.exponentialRampToValueAtTime(.001, t + duration)
    source.connect(filter).connect(gain).connect(ctx.destination)
    source.start()
  } catch { /* Sound is optional. */ }
}

function soundIcon() {
  const button = find('#sound')
  button.title = sound ? 'Выключить звук' : 'Включить звук'
  button.setAttribute('aria-label', button.title)
  button.innerHTML = icon(sound ? 'sound' : 'mute')
}

function cards(n: number) {
  const end = n % 10
  const word = n >= 11 && n <= 14 ? 'карт' : end === 1 ? 'карта' : end >= 2 && end <= 4 ? 'карты' : 'карт'
  return n + ' ' + word
}

function botTurn() {
  return mode === 'solo' && view.activePlayerId === seats[1]
}

function schedule() {
  clearTimeout(timer)
  if (trick || view.outcome || modal.open || document.hidden || (!autoplay && !botTurn())) return
  const delay = view.activePlayerId === seats[1] ? 700 : view.zones.table.length ? 1200 : 140
  timer = window.setTimeout(reveal, autoplay ? delay / speed : delay)
}

async function reveal() {
  const actor = view.activePlayerId
  if (trick || !actor || modal.open) return
  const [action] = match.getAvailableActions(actor)
  if (!action || !match.submit(actor, action).ok) {
    autoplay = false
    render()
    find('#status').textContent = 'Ход не выполнен. Попробуйте ещё раз.'
    clearTimeout(timer)
    return
  }
  rustle()
  save()
  const before = view
  view = match.getView(seats[0])
  const winner = view.players.findIndex((player, i) => player.count > before.players[i]!.count)
  if (winner !== -1) trick = { winner, table: [...before.zones.table, view.history.at(-1)!.card] }
  const rate = autoplay ? speed : 1
  const side = actor === seats[0] ? 0 : 1
  render()
  fly(piles[side]!, slots[side]!, rate)
  if (trick) {
    const pending = trick
    await collect(slots, piles, pending.winner, rate)
    if (pending !== trick) return // A new game replaced the table during the flight.
    trick = undefined
    render()
  }
}

function pair(v: View, index: number) {
  const a = v.history[index * 2]?.card, b = v.history[index * 2 + 1]?.card
  let winner: number | undefined
  if (a && b) {
    if (a.rank !== b.rank) winner = a.rank > b.rank ? 0 : 1
    else if (index * 2 + 2 === v.history.length && v.outcome?.kind === 'victory') {
      winner = v.outcome.winnerIds[0] === seats[0] ? 0 : 1
    }
  }
  return { faces: [a, b], winner }
}

function message(winner: number | undefined) {
  if (view.outcome?.kind === 'draw') {
    return view.outcome.reason === 'roundLimit' ? 'Ничья после 500 раундов' : 'Ничья · карты закончились у обоих'
  }
  if (view.outcome?.kind === 'victory') {
    const left = view.outcome.winnerIds[0] === seats[0]
    if (mode === 'solo') return left ? 'Вы победили!' : 'Компьютер победил'
    return 'Победил ' + (left ? 'игрок 1' : 'игрок 2')
  }
  if (botTurn()) return 'Ход компьютера'
  if (view.activePlayerId === seats[1]) return 'Ход игрока 2'
  if (view.zones.table.length) return 'Спор · на столе ' + cards(view.zones.table.length)
  if (winner !== undefined) {
    if (mode === 'local') return names(mode)[winner] + ' забирает карты'
    return winner === 0 ? 'Вы забираете карты' : 'Компьютер забирает карты'
  }
  return mode === 'solo' ? 'Ваш ход' : 'Ход игрока 1'
}

function renderStack(slot: HTMLElement, stack: Face[], name: string) {
  const label = stack.map(cardName).join(', ') || 'Место для карты'
  slot.setAttribute('aria-label', name + ' · ' + label)
  // Changing speed or pausing must leave the cards in flight intact.
  if (slot.dataset.cards === label) return
  slot.querySelectorAll('.played').forEach(card => card.remove())
  for (const [n, card] of stack.entries()) {
    const printed = document.createElement('div')
    printed.className = 'played'
    printed.style.setProperty('--depth', String(Math.min(3, stack.length - n - 1)))
    printed.innerHTML = face(card)
    slot.append(printed)
  }
  slot.dataset.cards = label
}

function render() {
  if (view.outcome) autoplay = false
  const round = Math.max(1, Math.ceil(view.history.length / 2))
  const table = trick?.table ?? view.zones.table
  find('#round').textContent = 'Раунд ' + round
  for (const [i, player] of view.players.entries()) {
    const pile = piles[i]!, slot = slots[i]!
    const active = !trick && player.id === view.activePlayerId
    const count = player.count - (trick?.winner === i ? table.length : 0)
    find('#name' + i).textContent = names(mode)[i]!
    find('#count' + i).textContent = cards(count)
    pile.parentElement!.classList.toggle('current', active)
    pile.disabled = !active || botTurn() || autoplay
    pile.style.setProperty('--layers', Math.min(12, Math.ceil(count * .45)) + 'px')
    pile.classList.toggle('empty', !count)
    slot.classList.toggle('won', i === trick?.winner)
    renderStack(slot, table.filter((_, n) => n % 2 === i), names(mode)[i]!)
  }
  find('#status').textContent = message(trick?.winner)
  find('#auto').setAttribute('aria-checked', String(autoplay))
  find<HTMLButtonElement>('#auto').disabled = !!view.outcome
  find('#speed').textContent = speed + '×'
  find('#speed').setAttribute('aria-label', 'Скорость автоигры ' + speed + '×')
  play.disabled = !autoplay && (!!trick || botTurn())
  const mainAction = view.outcome ? 'Сыграть ещё' : autoplay ? 'Пауза' : botTurn() ? 'Соперник ходит'
    : view.zones.table.length >= 2 ? 'Продолжить спор' : 'Открыть карту'
  find('#verb').textContent = mainAction
  find('#play [data-icon]').innerHTML = icon(view.outcome ? 'restart' : autoplay ? 'pause' : 'draw')
  find('.hint').style.visibility = play.disabled ? 'hidden' : 'visible'
  const badge = find('.badge')
  badge.textContent = String(Math.floor(view.history.length / 2))
  badge.hidden = view.history.length < 2
  schedule()
}

function newMatch(selected: Mode) {
  mode = selected
  match = start(mode)
  view = match.getView(seats[0])
  trick = undefined
  autoplay = false
  save()
  render()
}

function turn() {
  if (modal.open || (trick && !autoplay)) return
  if (view.outcome) newMatch(mode)
  else if (autoplay) {
    autoplay = false
    render()
  } else if (!botTurn()) reveal()
}

function show(id: string, title: string) {
  for (const panel of ['instructions', 'settings', 'log']) find('#' + panel).hidden = panel !== id
  find('#modal-heading').textContent = title
  clearTimeout(timer)
  modal.showModal()
  modal.scrollTop = 0
}

function mini(card: Face) {
  const rank = ['6', '7', '8', '9', '10', 'В', 'Д', 'К', 'Т'][card.rank - 6]
  return `<span aria-label="${cardName(card)}" class="mini ${['hearts','diamonds'].includes(card.suit) ? 'red' : ''}">${rank}${mark(card.suit)}</span>`
}

function log() {
  const rows: string[] = []
  for (let i = Math.ceil(view.history.length / 2) - 1; i >= 0; i--) {
    const { faces: [a, b], winner } = pair(view, i)
    const result = b ? winner === undefined ? 'Спор' : names(mode)[winner] : 'Идёт ход'
    rows.push(`<div class="record"><small>№ ${i + 1}</small>${mini(a!)}${b ? mini(b) : '<span>—</span>'}<span>${result}</span></div>`)
  }
  find('#log').innerHTML = rows.join('') || '<p>Здесь появятся открытые карты и результаты раундов.</p>'
  show('log', 'История')
}

decorate()
for (const [i, pile] of piles.entries()) {
  pile.innerHTML = back(i === 0)
  pile.querySelector('.print')!.id = 'back' + i
  pile.onclick = turn
  slots[i]!.querySelector('.underlay')!.innerHTML = mark(i === 0 ? 'hearts' : 'spades')
}
find('.suits').innerHTML = mark('spades') + mark('hearts') + mark('diamonds') + mark('clubs')
play.onclick = turn
find('#rules').onclick = () => show('instructions', 'Правила')
find('#history').onclick = log
find('#new').onclick = () => {
  find<HTMLInputElement>('input[value="' + mode + '"]').checked = true
  find('#overwrite').hidden = !!view.outcome || view.history.length === 0
  show('settings', 'Новая игра')
}
find('#close').onclick = () => modal.close()
modal.onclose = schedule
modal.onclick = e => {
  const box = modal.getBoundingClientRect()
  if (e.target === modal && (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom))
    modal.close()
}
settings.onsubmit = e => {
  e.preventDefault()
  modal.close()
  newMatch(new FormData(settings).get('mode') === 'local' ? 'local' : 'solo')
}
find('#auto').onclick = () => {
  autoplay = !autoplay
  render()
  if (autoplay) reveal()
}
find('#speed').onclick = () => {
  speed = speed === 4 ? 1 : speed * 2
  render()
}
find('#sound').onclick = () => {
  sound = !sound
  soundIcon()
  if (sound) rustle()
}
document.addEventListener('keydown', e => {
  if (e.code !== 'Space' || modal.open || e.altKey || e.ctrlKey || e.metaKey) return
  if (e.target instanceof HTMLButtonElement && e.target.matches(':focus-visible') && e.target !== play) return
  e.preventDefault()
  if (!e.repeat) turn()
})
document.addEventListener('visibilitychange', schedule)
soundIcon()
render()
