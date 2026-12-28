import { icon } from './graphics.js'
import { pawn, tileArt } from './art.js'
import { heroes, reactions, symbols, tiles } from './catalog.js'
import { markers, neighbors, tileAt } from './geometry.js'
import { activeEffects, type feedback } from './feedback.js'
import type { View } from './game.js'
import { computerTurn } from './participants.js'
import type { Preview } from './preview.js'
import { avatar, button, cellTitle, cmd, face, picture, prize, short, tint, tool, variant } from './screens.js'

export type Notice = ReturnType<typeof feedback>
export type OnlineDisplay = { host: boolean; connected: boolean; sending: boolean }

export function onlineCanAct(v: View, online: OnlineDisplay) {
  return online.connected && !online.sending && !v.result && v.players[v.active]?.id === v.viewerId
}

type Display = {
  coach?: string; notice?: Notice; bounds?: string[]; height?: number; online?: OnlineDisplay; preview?: Preview
  bots?: ReadonlySet<string>; fast?: boolean; paused?: boolean
}
export type Selection = { tile?: string; focus?: string; shifting?: boolean; from?: string }
const sliding = (v: View, s: Selection) => s.shifting || v.moves.some(m => m.kind === 'slide')
export function targets(v: View, s: Selection) {
  if (sliding(v, s)) return v.moves.filter(m => m.from && m.from === s.from)
  return v.moves.filter(m => m.cell && !m.from &&
    (m.kind === 'build' ? m.tile === s.tile && m.focus === s.focus : !s.tile && !s.focus))
}

function players(v: View, { bots, online }: Display) {
  return `<div class="players">${v.players.map((p, i) => {
    const effects = activeEffects(v, i)
    const bot = bots?.has(p.hero)
    return `<button data-seat="${i}" data-ui="hero/${p.hero}" class="player ${i === v.active ? 'current' : ''}" style="--tint:${tint(p.hero)}">
      ${bot ? `<span class="bot-avatar">${avatar(p.hero)}<span role="img" aria-label="Компьютер" title="Компьютер">${icon('robot')}</span></span>` : avatar(p.hero)}
      <span><b>${short(p.hero)}</b><small>${p.pos === null ? 'Вышел' :
        icon('cards') + ' ' + p.count + ' ' + icon('token') + ' ' + (5 - markers(v.board, i).length)}</small></span>
      ${effects.length ? `<span class="affected" title="${effects.map(e => reactions[e.id]!.name).join(', ')}">${icon('bolt')}</span>` : ''}
      ${online && p.id === v.viewerId ? '<span class="my-seat">Вы</span>' : ''}
      <strong data-score="${i}">${p.points}<small> ПО</small></strong></button>`
  }).join('')}</div>`
}

const pos = (key: string) => key.split(',').map(Number) as [number, number]
function map(v: View, s: Selection, bounds?: string[], waiting = false) {
  const who = v.players[v.active]!, choices = targets(v, s)
  const src = sliding(v, s) && !s.from
  const allowed = new Set(src ? v.moves.flatMap(m => m.from ? [m.from] : []) : choices.map(m => m.cell!))
  const active = s.tile && tiles[s.tile]
  const open = !waiting && !bounds && !v.result && who.pos && !s.from && !src && !allowed.size && ['action','move'].includes(v.phase)
    ? neighbors(who.pos).filter(c => !v.board[c]) : []
  const cells = [...new Set([...Object.keys(v.board), ...allowed, ...open])]
  const coords = [...cells, ...(bounds ?? [])].map(pos)
  const xs = coords.map(([x]) => x), ys = coords.map(([,y]) => y)
  const left = Math.min(...xs), top = Math.min(...ys), right = Math.max(...xs), bottom = Math.max(...ys)
  const w = right - left + 1, h = bottom - top + 1
  const body = cells.map(key => {
    const [x,y] = pos(key), tile = tileAt(v.board, key), mark = v.board[key]?.owner, hot = allowed.has(key)
    const group = v.players.filter(p => p.pos === key)
    const insects = v.diseases.filter(b => b.pos === key)
    const classes = ['cell', tile?.color ?? 'empty', hot ? 'hot' : '', who.pos === key ? 'here' : '',
      key === s.from ? 'source' : '', group.length + insects.length > 4 ? 'many' : group.length + insects.length > 2 ? 'crowd' : ''].join(' ')
    const title = [cellTitle(v, key), ...group.map(p => p.name), ...insects.map(b => reactions[b.id]!.name),
      ...(src && hot ? ['Выбрать для сдвига'] : choices.filter(m => m.cell === key).map(m => m.label))].join(' · ')
    const inside = tile ? `<span class="zone-art">${picture(tile)}</span>
      <span class="zone-name">${symbols[tile.color]} ${tile.name}${variant(tile.variant)}</span>
      ${mark !== undefined ? `<span class="control" data-marker="${key}" style="--tint:${tint(v.players[mark]!.hero)}">${pawn(v.players[mark]!.hero)}</span>` : ''}
      <span class="pieces">${group.map(p => `<span data-piece="${p.hero}" class="piece ${p.id === who.id ? 'mine' : ''}">${pawn(p.hero)}</span>`).join('')}
      ${insects.map(b => `<span data-bug="${b.id}" class="piece bug" title="${reactions[b.id]!.name}">${pawn('bug')}</span>`).join('')}</span>` :
      `${hot && active ? '<span class="preview">' + picture(active) + '</span>' : ''}${hot ? icon('plus') : '<i></i>'}`
    const style = `--x:${x - left};--y:${y - top}`
    return tile || hot ? `<button data-cell="${key}" aria-label="${title}" title="${title}" class="${classes}" style="${style}">${inside}</button>`
      : `<span class="${classes}" style="${style}">${inside}</span>`
  }).join('')
  return `<div class="map" data-w="${w}" data-h="${h}" data-bounds="${left},${top} ${right},${bottom}">
    <div class="grid" style="--w:${w};--h:${h}">${body}</div>
    <div class="zoom"><button data-ui="minus" aria-label="Уменьшить">−</button>${tool('fit', 'Вместить парк', 'stack')}${tool('plus', 'Увеличить', 'plus')}</div>
    ${v.countdown !== null ? `<div class="warning">${icon('heart')} Ходов до конца · ${v.countdown}</div>` : ''}</div>`
}

function hand(v: View, s: Selection, backs = 0) {
  const who = v.players.find(p => p.id === v.viewerId)
  if (v.result || !who) return ''
  const pending = Array.from({ length: backs }, (_, i) =>
    `<span class="card pending-back" data-back="${i}" role="img" aria-label="Закрытый квадрат">${tileArt('back')}</span>`).join('')
  return `<section class="hand"><div class="hand-head"><h3>Ваша рука <small>${who.hand.length + backs} / 5</small></h3>
    ${who.plan ? button('plan', 'Секретный план', 'plan', 'book') : '<small>Базовая игра</small>'}</div>
    <div class="cards">${who.hand.map(id => {
      const t = tiles[id]!
      const legal = v.moves.some(m => m.focus === id || (m.tile === id && (!s.focus || m.focus === s.focus)))
      return `<button class="card ${t.color} ${s.tile === id || s.focus === id ? 'chosen' : ''} ${legal ? 'legal' : ''}"
        data-tile="${id}" title="${t.text}">${face(t)}</button>`
    }).join('') + pending || '<p class="note">Рука пуста. В фазе действия можно взять два квадрата.</p>'}</div></section>`
}

function guide(v: View, s: Selection) {
  if (sliding(v, s)) return s.from ? 'Выберите соседнюю пустую клетку для сдвига.' : (s.shifting ? 'Укажите квадрат, который нужно сдвинуть.' : v.prompt)
  if (s.tile) return 'Постройте на подсвеченной клетке.'
  if (s.focus) return 'Выберите квадрат для постройки вместе с фокус-группой.'
  if (v.phase === 'move') return v.moves.some(m => m.kind === 'walk') ?
    'Нажмите на подсвеченный квадрат или выберите другое перемещение.' : 'Дальше пока идти некуда. Останьтесь здесь, чтобы перейти к действию.'
  if (v.phase === 'action') return v.moves.some(m => m.kind === 'build') ?
    'Выберите квадрат в руке и место для него или выполните другое действие.' : 'Сейчас строить нечего. Возьмите квадраты или выберите другое действие.'
  return v.prompt
}

const stepName = { start: 'Начало хода', move: 'Перемещение', action: 'Действие', discard: 'Конец хода', choice: 'Сделайте выбор', finished: 'Партия окончена' }
function piles(v: View) {
  const stack = (id: string, label: string, n: number, image: 'stack' | 'cards' | 'heart') =>
    `<button class="pile" data-ui="stock" data-pile="${id}" title="${label} · ${n}">
      <span class="pile-art">${icon(image)}</span><span>${label}<b>${n}</b></span></button>`
  return `<div class="summary">${stack('deck','Стопка',v.left,'stack')}${stack('discard','Сброс',v.discarded,'cards')}
    ${stack('reactions','Реакции',v.reactionsLeft,'heart')}</div>`
}
function recap(n: Notice) {
  return `<button class="last" data-ui="last"><span>${icon('history')} Последнее действие</span>
    <strong>${n.title}</strong><small>${n.detail}</small></button>`
}
function computerControls(v: View, display: Display) {
  const label = v.phase === 'move' ? 'выбирает маршрут' : v.phase === 'action' ? 'выбирает действие' :
    v.transferTo !== undefined ? 'выбирает квадрат для передачи' : v.reaction ? 'применяет реакцию' :
    v.phase === 'start' || v.phase === 'discard' ? 'выбирает квадрат для сброса' : 'выбирает цель'
  return `<div class="bot-status" role="status">${icon('robot')}<span>${display.paused ? 'Ход компьютера приостановлен' : 'Компьютер ' + label}</span></div>
    <div class="actions bot-controls">
      ${button('bot-pause', display.paused ? 'Продолжить' : 'Пауза', 'btn')}
      <button class="btn" data-ui="bot-speed" aria-pressed="${!!display.fast}" title="Изменить скорость компьютера">Скорость ${display.fast ? '4' : '1'}×</button>
    </div>`
}

function humanControls(v: View, s: Selection) {
  const selected = (s.tile || s.focus) && tiles[(s.tile || s.focus)!]
  const event = v.reaction && reactions[v.reaction]
  const actions = v.moves.filter(m => !m.cell && !m.tile && m.kind !== 'power')
  const shooting = v.moves.filter(m => m.kind === 'shoot')
  const shifting = v.moves.some(m => m.kind === 'shift')
  return `<p class="prompt">${guide(v,s)}</p>
    ${event && event.kind === 'disease' ? `<p class="note">Награда за попадание — ${prize(event)}.</p>` : ''}
    ${selected ? `<div class="detail"><b>${selected.name}${variant(selected.variant)}</b>
      <p>${selected.text}</p>${s.focus && s.tile ? '<small>Вместе с фокус-группой</small>' : ''}</div>` : ''}
    <div class="actions">
      ${s.tile || s.focus || s.shifting || s.from ? button('cancel', 'Отменить выбор', 'btn', 'close') : `
        ${actions.map((m,i) => cmd(m.id, m.label, i === 0 && !shooting.length ? 'primary' : 'btn')).join('')}
        ${shifting ? button('shift', 'Сдвинуть квадрат', 'btn', 'stack') : ''}
        ${shooting.map(m => cmd(m.id, icon('attack') + ' Стрелять · ' + reactions[m.disease!]!.name)).join('')}
      `}
    </div>`
}

function waitingFor(v: View, online: OnlineDisplay, computer: boolean, preview?: Preview) {
  const name = short(v.players[v.active]!.hero)
  const retry = !online.connected && online.sending
  const status = retry ? 'Ведущий ещё не подтвердил ход. Повторяем отправку…' :
    !online.connected ? 'Связь прервана. Ждём подключения.' :
    online.sending ? (preview ? 'Ждём подтверждения' : 'Отправляем ваш ход…') :
    computer ? 'Играет компьютер · ' + name :
    (v.phase === 'choice' ? 'Сейчас отвечает ' : 'Сейчас ходит ') + name
  return `<p class="prompt waiting" role="status">${preview ? `<span>${preview.label}<small>${status}</small></span>` : status}</p>
    ${retry ? button('room-retry', 'Восстановить связь', 'btn') :
      online.connected ? '' : button('room', 'Комната', 'btn')}`
}

function sidebar(v: View, s: Selection, display: Display, computer: boolean, waiting?: OnlineDisplay) {
  const p = v.players[v.active]!, h = heroes[p.hero]!, { move, dice, range } = v.stats
  const event = v.reaction && reactions[v.reaction]
  const roll = display.preview ? '' : v.roll.map(n => `<b class="dice">${'⚀⚁⚂⚃⚄⚅'[n - 1]}</b>`).join('')
  return `<aside>
    ${piles(v)}
    ${display.coach ?? ''}
    <div class="step"><div class="eyebrow">Ход ${v.turn.number} · ${short(h.id)}</div><h2>${(computer || waiting) && v.phase === 'choice' ? 'Выбор' : stepName[v.phase]}</h2>
      ${v.result ? button('result', 'Итоги партии', 'primary') :
        `<div class="stats"><span>Шаги <b>${move}</b></span><span>Бой <b>${dice}</b></span><span>Дальность <b>${range}</b></span></div>
        ${event ? `<div class="reaction">${tileArt(event.kind === 'event' ? 'reaction' : event.kind)}
        <strong>${event.name}${variant(event.variant)}</strong></div>` : ''}
        ${waiting ? waitingFor(v, waiting, computer, display.preview) : computer ? computerControls(v, display) : humanControls(v, s)}`}
      </div>
    ${display.notice && !display.preview ? recap(display.notice) : ''}
    <div class="extra">
      ${!v.result && !event && !s.tile && !s.focus ? `<button data-ui="hero/${h.id}" class="power" style="--tint:${tint(h.id)}">
        ${avatar(h.id)}<span><b>${short(h.id)}${variant(h.variant)} ${v.usePower ? '' : '· бонус отключён'}</b>${h.text}</span></button>` : ''}
      ${roll ? `<div class="last-roll"><small>Бросок</small>${roll}</div>` : ''}
      ${v.diseases.length + v.effects.length ? button('stock', 'Болезни и эффекты · ' + (v.diseases.length + v.effects.length), 'effects', 'bolt') : ''}
      ${!display.online && (display.notice || computer) ? '' : `<button data-ui="log" class="journal">${icon('history')}<span>${v.log.at(-1) ?? 'Журнал партии'}</span></button>`}
    </div></aside>`
}

export function table(view: View, selection: Selection, display: Display = {}) {
  const waiting = display.online && !view.result && !onlineCanAct(view, display.online) ? display.online : undefined
  // A move may still be selected when the connection drops or the server is replying.
  const preview = waiting?.sending && !waiting.host ? display.preview : undefined
  const v = preview?.view ?? (waiting ? { ...view, moves: [] } : view)
  const s = waiting ? {} : selection
  const style = display.height ? `style="--board-height:${display.height}px"` : ''
  const computer = !!display.bots && computerTurn(v, display.bots)
  return `<section class="table${preview ? ' pending-move' : ''}${computer ? ' computer-turn' : ''}${display.coach ? ' training' : ''}${display.height ? ' resolving' : ''}" ${style}>
    ${players(v, display)}${map(v,s,display.bounds,!!waiting)}${sidebar(v,s,display,computer,waiting)}${computer && !display.online ? '' : hand(v,s,preview?.backs)}</section>`
}
