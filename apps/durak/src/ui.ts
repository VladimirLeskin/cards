import { playerIdForSeat } from '@deckforge/engine'
import type { DeckSize, Face, View } from './game.js'
import { backSvg, faceSvg } from './cards.js'
import { icon, mark, masthead, type Icon } from './art.js'

export const first = playerIdForSeat(0), second = playerIdForSeat(1)
export type Mode = 'bot' | 'pair' | 'online'
export const modeTitle = { bot:'С компьютером', pair:'За одним экраном', online:'По сети' }
export const playerName = (id: string) => id === first ? 'Игрок 1' : 'Игрок 2'
const suits = { clubs:'♣', diamonds:'♦', hearts:'♥', spades:'♠' }
const suitName = { clubs:'трефы', diamonds:'бубны', hearts:'червы', spades:'пики' }
const ranks = ['','','Двойка','Тройка','Четвёрка','Пятёрка','Шестёрка','Семёрка','Восьмёрка','Девятка','Десятка','Валет','Дама','Король','Туз']
const cardName = (c: Face) => ranks[c.rank] + ', ' + suitName[c.suit]
export const quantity = (n: number) => n + (n%100>=11 && n%100<=14 ? ' карт' : n%10===1 ? ' карта' : n%10>=2 && n%10<=4 ? ' карты' : ' карт')
export const escape = (s: string) => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export const button = (action:string, text:string, symbol?:Icon, type='outline', disabled=false) =>
  `<button type="button" class="btn ${type}" data-ui="${action}" ${disabled?'disabled':''}>${symbol?icon(symbol):''}${text}</button>`
export const tool = (id:string,label:string,symbol:Icon,caption='') =>
  `<button type="button" class="tool" aria-label="${label}" title="${label}" data-ui="${id}">${icon(symbol)}${caption?`<span>${caption}</span>`:''}</button>`

export function header(sound:boolean, size?:DeckSize, mode?:Mode, showLog=!!size) {
  return `${size?`<div class="brand">${tool('exit','В меню','back')}<strong>Дурак</strong><small>${quantity(size)}</small></div>`
    : `<div class="brand">${mark}<strong>Deckforge</strong></div>`}
    <nav>${mode==='online'?tool('room','Комната','online','Комната'):''}
      ${showLog?tool('log','История ходов','log'):''}
      ${tool('sound',sound?'Выключить звук':'Включить звук',sound?'sound':'muted')}
      ${tool('rules','Правила','book','Правила')}</nav>`
}

export function deckSwitch(size:DeckSize) {
  return `<div class="deck-choice" role="group" aria-label="Размер колоды">
    ${[36,52].map(n=>`<button type="button" data-ui="deck-${n}" aria-pressed="${n===size}">${quantity(n)}${n===size?icon('check'):''}</button>`).join('')}
  </div>`
}

export function menu(size:DeckSize, saved?: {mode:Mode; size:DeckSize}) {
  return `<div class="home${saved?' saved':''}">${masthead()}
    <section class="choices" aria-label="Новая партия">
      ${saved?`<button type="button" data-ui="continue" class="btn gold resume">${icon('play')}<span>Продолжить<small>${modeTitle[saved.mode]} · ${quantity(saved.size)}</small></span></button>`:''}
      <div class="divider"><span>${saved?'Новая партия':'Колода'}</span></div>
      ${deckSwitch(size)}
      ${button('bot','С компьютером','bot',saved?'outline':'gold')}
      <div class="two">${button('pair','Вдвоём','people')}${button('online','По сети','online')}</div>
    </section>
  </div>`
}

export const rules = `<div class="guide">
  <p>Первым избавьтесь от всех карт, когда колода опустеет. Если обе руки опустели одновременно, это ничья.</p>
  <h3>Раздача</h3><p>По 6 карт каждому. В колоде на 36 карт младшая — шестёрка, на 52 карты — двойка. Старшая — туз. Открытая карта под колодой задаёт козырь и добирается последней.</p>
  <h3>Атака и защита</h3><p>Первым ходит обладатель младшего козыря на руках. Если козырей нет, начинает случайный игрок. Нажмите на подсвеченную карту, чтобы ею пойти.</p>
  <p>Бейте старшей картой той же масти или козырем. Козырь можно побить только старшим козырем. Чтобы забрать все карты со стола, нажмите «Беру». Это сразу завершит атаку.</p>
  <h3>Подкидывание</h3><p>После каждого ответа можно подкинуть одну карту того же достоинства, что любая из лежащих на столе. Предел — 6 пар и не больше карт, чем было у защитника в начале атаки. Перевода нет.</p>
  <h3>Следующий ход</h3><p>После «Бито» заходит бывший защитник, после «Беру» — прежний нападающий. Сначала нападающий, затем защитник добирают до шести карт.</p>
  </div>`
export const joinForm = `<form id="join-form"><label for="invitation">Ссылка или код комнаты</label>
  <input id="invitation" autocomplete="off" autocapitalize="off" spellcheck="false" required maxlength="2048" placeholder="Вставьте приглашение">
  <p class="error" id="invite-error" hidden>Проверьте ссылку или код приглашения.</p>
  <button class="btn gold" type="submit">${icon('online')}Войти в комнату</button></form>`

const back = backSvg()
const chip = (n:number) => `<span class="count">${n}</span>`
const silhouette = `<div class="card reverse">${back}</div>`
export function curtain(actor: string, initial=false) {
  return `<section class="center"><div class="pass-cards" aria-hidden="true">${silhouette.repeat(3)}</div>
    <p class="overline">${initial?'Первый ход':'Передайте устройство'}</p><h2>${playerName(actor)}</h2>
    <p>Откройте руку, когда экран видите только вы.</p>
    ${button('reveal','Показать мои карты','cards','gold')}</section>`
}

function stock(v:View) {
  const exposed = v.bottom
  return `<div class="stock">
    <div class="draw-pile" data-pile="deck" aria-label="В колоде ${quantity(v.deckCount)}">
      ${exposed?`<div class="card exposed" aria-label="${cardName(exposed)}">${faceSvg(exposed)}</div>`:''}
      ${v.deckCount>1?`<div class="card stack">${back}</div>`:'<div class="card ghost"></div>'}
      ${chip(v.deckCount)}
    </div>
    <div class="suit"><span class="${v.trump}">${suits[v.trump]}</span> Козырь</div>
  </div>`
}
function pile(v:View) {
  return `<div class="discard">
    <div class="card ${v.discardCount?'stack':'ghost'}" data-pile="discard" aria-label="В отбое ${quantity(v.discardCount)}">${v.discardCount?back:''}${chip(v.discardCount)}</div>
    <div class="pile-title">Отбой</div></div>`
}
function pairs(v:View) {
  const n = Math.ceil(v.table.length/2)
  if (!n) return `<div class="empty" aria-hidden="true"><div>♠</div></div>`
  return `<div class="pairs" data-pairs="${n}" style="--cols:${Math.min(n,3)}">${Array.from({length:n},(_,i)=>
    `<div class="pair">${v.table.slice(i*2,i*2+2).map(c=>
      `<div class="card played" data-face="${escape(c.id)}" aria-label="${cardName(c)}">${faceSvg(c)}</div>`).join('')}</div>`).join('')}</div>`
}
function hand(v:View, enabled:boolean) {
  const n = v.hand.length
  return `<div class="hand-scroll"><div class="hand" data-pile="me" style="--count:${n};--gaps:${Math.max(1,n-1)}">
    ${v.hand.map((c,i)=>{
      const move = v.moves.find(m=>m.cardId===c.id)
      const tilt = n===1?0:i/(n-1)*2-1
      const label = move?.kind==='defend'?'Побить':v.phase==='throwIn'?'Подкинуть':'Пойти'
      return `<button type="button" class="card held${enabled&&move?' legal':''}${enabled&&!move?' dim':''}"
        style="--angle:${tilt*7}deg;--dip:${tilt*tilt*15}px" data-face="${escape(c.id)}"
        aria-label="${move&&enabled?label+' · ':''}${cardName(c)}"
        ${enabled&&move?`data-move="${escape(move.id)}"`:'disabled'}>${faceSvg(c)}</button>`
    }).join('')}
  </div></div>`
}

export function resultTitle(v:View, mode:Mode) {
  const result=v.outcome
  if (result?.kind!=='victory') return 'Ничья'
  const id=result.winnerIds[0]
  return mode==='pair' ? playerName(id)+' победил' : id===v.viewerId?'Вы победили!':'Вы проиграли'
}
function command(v:View,mode:Mode, waiting:string, disconnected:boolean) {
  const mine = v.viewerId===v.actorId
  const pass = v.moves.find(m=>!m.cardId)
  const canPlay = v.moves.some(m=>m.cardId)
  const title = waiting || (v.outcome ? resultTitle(v,mode) : !mine ? mode==='bot'?'Компьютер думает…':'Ход соперника'
    : v.phase==='lead'?'Ваш ход': v.phase==='defend'?canPlay?'Побейте карту':'Нечем побить':canPlay?'Подкиньте карту':'Можно завершить атаку')
  const hint = waiting||v.outcome||!mine?'':v.phase==='lead'?'Выберите карту для атаки':
    v.phase==='defend'?canPlay?'Или заберите со стола':'Заберите карты со стола':canPlay?'Или отправьте карты в отбой':'Нажмите «Бито»'
  const action = disconnected ? button('room','Комната','online'):
    v.outcome ? button('results','Итог партии','next','gold'):
    !waiting&&pass ? `<button type="button" class="btn gold" data-move="${escape(pass.id)}">${pass.kind==='finish'?'Бито':'Беру'}</button>`:''
  return `<div class="command"><div aria-live="polite"><strong>${escape(title)}</strong>${hint?`<small>${hint}</small>`:''}</div>${action}</div>`
}

export function table(v:View,mode:Mode, waiting='',disconnected=false) {
  const n=Math.min(12,v.opponentCount)
  const opponent=mode==='bot'?'Компьютер':mode==='online'?'Соперник':playerName(v.viewerId===first?second:first)
  const cards=Array.from({length:n},(_,i)=>{
    const x=n===1?0:i/(n-1)*2-1
    return `<div class="card down" style="--angle:${x*8}deg;--dip:${x*x*10}px">${back}</div>`
  }).join('')
  return `<div class="board">
    <div class="opponent">
      <div class="seat-name">${icon(mode==='bot'?'bot':'people')}${opponent}${chip(v.opponentCount)}</div>
      <div class="op-hand" data-pile="them" style="--count:${n};--gaps:${Math.max(1,n-1)}">${cards}</div>
    </div>
    <div class="field">${stock(v)}${pairs(v)}${pile(v)}</div>
    ${command(v,mode,waiting,disconnected)}
    ${hand(v, !waiting && !v.outcome && v.actorId===v.viewerId)}
    <div class="player-name">${mode==='pair'?playerName(v.viewerId):'Вы'}${chip(v.hand.length)}<i></i>Ход ${v.turn}</div>
  </div>`
}
