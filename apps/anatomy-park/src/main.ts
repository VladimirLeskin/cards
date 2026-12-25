import { Game, playerIdForSeat, type Match } from '@deckforge/engine'
import { parkConfig, type ParkState } from './park.js'
import { cards, type Hero, type ParkView } from './park-model.js'
import { crew, icon } from './graphics.js'
import { board, contents, details, escape, header, rules, selection, target, type Command } from './screens.js'
import { cardArt } from './card-art.js'

const game = new Game<ParkState>(parkConfig)
const key = 'deckforge.park.v1'
const find = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!
const app = find('#app'), bar = find('#bar'), panel = find<HTMLDialogElement>('#panel'), toast = find('#toast')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let match: Match<ParkState> | undefined
let frame: { v: ParkView; id: string; moves: readonly Command[] }
let team: Hero[] = ['rick', 'summer', 'beth']
let log: string[] = []
let sound = true
let audio: AudioContext | undefined
let toastTimer: number

function pop(kind = '') {
  if (!sound || !window.AudioContext) return
  try {
    audio ??= new AudioContext()
    const ctx = audio, t = ctx.currentTime
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
    const wave = ctx.createOscillator(), gain = ctx.createGain()
    const hit = kind === 'attack'
    wave.type = hit ? 'triangle' : 'sine'
    wave.frequency.setValueAtTime(hit ? 205 : 440, t)
    wave.frequency.exponentialRampToValueAtTime(hit ? 42 : kind === 'heal' ? 940 : 640, t + .1)
    gain.gain.setValueAtTime(.001, t)
    gain.gain.exponentialRampToValueAtTime(.09, t + .008)
    gain.gain.exponentialRampToValueAtTime(.001, t + .12)
    wave.connect(gain).connect(ctx.destination)
    wave.start(t)
    wave.stop(t + .13)
  } catch { /* Audio is optional. */ }
}

function notice(message: string) {
  clearTimeout(toastTimer)
  toast.textContent = message
  toastTimer = window.setTimeout(() => { toast.textContent = '' }, 2200)
}

function save() {
  try { localStorage.setItem(key, JSON.stringify({ match: match!.save(), log })) }
  catch { notice('Хранилище недоступно. Партия сохранится только до закрытия страницы.') }
}

function dialog(title: string, text: string) {
  panel.innerHTML = `<div class="row"><h2 id="heading">${title}</h2><button data-ui="close" aria-label="Закрыть">${icon('close')}</button></div>${text}`
  if (!panel.open) panel.showModal()
  panel.scrollTop = 0
}

const confirm = (what: string, title: string, text: string, label: string) =>
  dialog(title, `<p>${text}</p><div class="buttons"><button class="secondary" data-ui="close">Отмена</button>
    <button class="primary" data-ui="${what}">${label}</button></div>`)

function menu() {
  panel.close()
  bar.innerHTML = header(sound)
  app.innerHTML = selection(team, !!match)
  window.scrollTo(0, 0)
}

function refresh(viewer = playerIdForSeat(0)) {
  const first = match!.getView(viewer)
  const id = first.turn.playerIds[0]!
  const v = id === first.viewerId ? first : match!.getView(id)
  frame = { v, id, moves: match!.getAvailableActions(id) }
}

function render() {
  const { v, moves } = frame
  bar.innerHTML = header(sound, v)
  app.innerHTML = board(v, moves)
  if (v.outcome) outcome(v)
}

function enterTurn(v: ParkView) {
  const hero = v.players.find(p => p.id === v.turn.playerIds[0])!.heroId
  const events = v.zones.events.map(c => cards[c.definitionId]!.name.toLowerCase())
  log.push('Ход ' + v.turn.number + ' · ' + crew[hero].name + (events.length ? ' — ' + events.join(', ') : ''))
}

function start() {
  if (!team.length) return
  const seed = crypto.getRandomValues(new Uint32Array(1))[0]!
  match = game.createMatch({ seed, players: team.map(heroId => ({ name: crew[heroId].name, heroId })) })
  log = []
  refresh()
  enterTurn(frame.v)
  save()
  panel.close()
  render()
  window.scrollTo(0, 0)
}

function outcome(v: ParkView) {
  if (!v.outcome) return
  const win = v.outcome.kind === 'victory'
  const why: Record<string, string> = {
    coreCleared: 'Ядро уничтожено. Вся команда спасла парк!',
    'locations-overrun': 'Четвёртый паразит захватил ядро аттракциона.',
    'all-stunned': 'Вся команда оглушена одновременно.',
    'turn-limit': 'Закончился 18-й круг. Ядро ещё работает.',
  }
  dialog(win ? 'Парк спасён!' : 'Экспедиция окончена', `
    <div class="result">${cardArt(win ? 'ap-intern' : 'ap-mite')}
    <p>${why[v.outcome.reason]}</p>
    <p>Круг ${v.round} · Ход ${v.turn.number} · Побеждено паразитов — ${v.history.filter(e => e.kind === 'enemyDefeated').length}</p></div>
    <div class="buttons"><button class="secondary" data-ui="log">Журнал</button>
    <button class="primary" data-ui="menu">Новая игра ${icon('arrow')}</button></div>`)
}

function describe(v: ParkView, a: Command) {
  const q = v.players.find(p => p.id === v.turn.playerIds[0])!
  const name = crew[q.heroId].name
  const label = (id: string) => {
    const card = [...q.hand, ...v.zones.market, ...v.zones.parasites, v.zones.sector].find(c => c?.id === id)
    return card ? cards[card.definitionId]!.name : ''
  }
  switch (a.kind) {
    case 'attack': return name + ' · Удар по цели «' + label(a.cardId) + '»'
    case 'heal': return name + ' · Лечение +1 для ' + crew[v.players.find(p => p.id === a.targetId)!.heroId].name
    case 'buy': return name + ' · Покупка «' + label(a.cardId) + '»'
    case 'playCard': return name + ' · ' + label(a.cardId)
    case 'choose': {
      const option = v.decision?.status === 'choose' && v.decision.options.find(o => o.id === a.optionId)
      return name + ' · Сброс' + (option ? ' «' + option.label + '»' : '')
    }
    case 'useGun': return name + ' · Портальная пушка'
    case 'useHero': return name + ' · ' + crew[q.heroId].power
    case 'spendSample': return name + ' · Жетон обменян на атаку'
    case 'endTurn': return name + ' · Ход завершён'
  }
}

// Only animate public cards. The saved position is already final if the tab closes mid-flight.
function animate(source: HTMLElement, a: Command) {
  if (reduced.matches || panel.open) return
  const { left, top, width, height } = source.getBoundingClientRect()
  if (a.kind === 'playCard' || a.kind === 'buy' || a.kind === 'choose') {
    const ghost = source.cloneNode(true) as HTMLElement
    ghost.removeAttribute('data-action')
    ghost.setAttribute('aria-hidden', 'true')
    ghost.tabIndex = -1
    Object.assign(ghost.style, { position:'fixed', zIndex:5, pointerEvents:'none', left:left+'px', top:top+'px', width:width+'px', height:height+'px' })
    document.body.append(ghost)
    const to = find(a.kind === 'playCard' ? '.wallet' : '.bin').getBoundingClientRect()
    const x = to.left + to.width / 2 - left - width / 2, y = to.top + to.height / 2 - top - height / 2
    ghost.animate([
      { transform: 'none' }, { transform: 'translateY(-20px) rotate(3deg) scale(1.06)', offset: .24 },
      { transform: `translate(${x}px,${y}px) rotate(-8deg) scale(.24)`, opacity: 0 },
    ], { duration: 355, easing: 'ease-in-out' }).onfinish = () => ghost.remove()
  }
  if (a.kind === 'attack' || a.kind === 'heal') {
    const label = document.createElement('span')
    label.className = 'float ' + a.kind
    label.textContent = a.kind === 'attack' ? '−1' : '+1'
    Object.assign(label.style, { left: left + width / 2 + 'px', top: top + height / 2 + 'px' })
    document.body.append(label)
    label.animate([{ transform:'translate(-50%, -40%) scale(.6)' }, { transform:'translate(-50%, -110%) scale(1.25)', offset:.35 },
      { transform:'translate(-50%, -200%)', opacity:0 }], { duration:530 }).onfinish = () => label.remove()
  }
}

function run(kind: string, id = '', source?: HTMLElement, batch = false) {
  const before = frame
  const a = before.moves.find(m => m.kind === kind && target(m) === id)
  if (!a || !match!.submit(before.id, a).ok) {
    notice('Выберите доступное действие.')
    return false
  }
  log.push(describe(before.v, a))
  refresh(before.id)
  const { v } = frame
  const next = v.turn.number !== before.v.turn.number
  if (next) {
    const skipped = v.turn.number - before.v.turn.number - 1
    if (skipped) log.push('Ходов пропущено из-за оглушения — ' + skipped)
    enterTurn(v)
  }
  const lines: string[] = []
  const damage = new Map<string, number>()
  for (const e of v.history.slice(before.v.history.length)) {
    if (e.kind === 'sectorClosed') lines.push(e.result === 'done' ? 'Сектор пройден' : 'Паразиты захватили сектор')
    if (e.kind === 'enemyDefeated') lines.push('Паразит побеждён')
    if (e.kind === 'hurt') damage.set(e.playerId, (damage.get(e.playerId) ?? 0) + e.amount)
  }
  for (const [playerId, amount] of damage) {
    const player = v.players.find(p => p.id === playerId)!
    lines.push(crew[player.heroId].name + ' −' + amount + (!player.resources.health ? ' (оглушение)' : ''))
  }
  if (lines.length) log.push(lines.join(' · '))
  if (v.decision?.status === 'choose') notice('Отказ системы · сбросьте одну карту')
  else if (lines.length && !v.outcome) notice(lines.join(' · '))
  if (source) animate(source, a)
  if (batch) return true
  pop(a.kind)
  save()
  render()
  if (next && !v.decision) window.scrollTo(0, 0)
  if (v.decision) find('.desk').scrollIntoView({ block: 'nearest' })
  return true
}

function control(button: HTMLButtonElement) {
  const { hero, ui, member, card, action, target: id } = button.dataset
  if (hero) {
    const h = hero as Hero
    team = team.includes(h) ? team.filter(p => p !== h) : [...team, h]
    button.setAttribute('aria-pressed', String(team.includes(h)))
    find<HTMLButtonElement>('[data-ui="start"]').disabled = !team.length
    pop()
    return
  }
  if (ui === 'sound') {
    sound = !sound
    button.title = sound ? 'Выключить звук' : 'Включить звук'
    button.setAttribute('aria-label', button.title)
    button.innerHTML = icon(sound ? 'sound' : 'mute')
    pop()
    return
  }
  if (ui === 'close') return panel.close()
  if (ui === 'rules') return dialog('Как играть', rules)
  if (ui === 'start') {
    if (match && !match.outcome) return confirm('confirm-start', 'Начать заново?', 'Новая партия заменит текущее сохранение.', 'Начать игру')
    return start()
  }
  if (ui === 'confirm-start') return start()
  if (!match) return
  const { v, moves } = frame
  if (ui === 'menu') {
    team = v.players.map(q => q.heroId)
    return menu()
  }
  if (ui === 'resume') return render()
  if (ui === 'outcome') return outcome(v)
  if (ui === 'log') return dialog('Журнал партии', '<ol class="log">' + log.slice().reverse().map(line => '<li>' + escape(line) + '</li>').join('') + '</ol>')
  if (ui === 'confirm-end') {
    panel.close()
    run('endTurn')
    return
  }
  if (ui === 'all') {
    // Re-read actions after each play because the intern can draw another card.
    const hand = [...app.querySelectorAll<HTMLButtonElement>('[data-action="playCard"]')]
    while (true) {
      const a = frame.moves.find(m => m.kind === 'playCard')
      if (!a || !('cardId' in a)) break
      const card = hand.find(button => button.dataset.target === a.cardId)
      if (!run(a.kind, a.cardId, card, true)) break
    }
    pop()
    save()
    render()
    return
  }
  if (member) {
    const p = v.players.find(q => q.id === member)!
    return dialog(crew[p.heroId].name, contents(p) + '<p>Жетонов в общем запасе — ' + v.supply + '</p>')
  }
  if (card) return dialog(cards[card]!.name, details(card))
  if (action === 'endTurn' && moves.some(m => ['attack', 'buy', 'playCard', 'heal'].includes(m.kind)))
    return confirm('confirm-end', 'Завершить ход?', 'Есть неиспользованные действия. Оставшиеся карты уйдут в сброс, а временные ресурсы сгорят.', 'Завершить ход')
  if (action) run(action, id, button)
}

document.addEventListener('click', event => {
  const button = event.target instanceof Element && event.target.closest('button')
  if (button && !button.disabled) control(button)
})
panel.addEventListener('click', e => {
  const r = panel.getBoundingClientRect()
  if (e.target === panel && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) panel.close()
})

try {
  const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
  if (saved) {
    match = game.restoreMatch(saved.match)
    if (Array.isArray(saved.log)) log = saved.log.filter((line: unknown) => typeof line === 'string')
  }
} catch { notice('Сохранение недоступно. Можно начать новую игру.') }
if (match) {
  refresh()
  render()
} else menu()
