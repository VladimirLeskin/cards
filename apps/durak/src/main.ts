import { parseInvitation } from '@deckforge/multiplayer'
import { openPlatform, type Platform } from '@deckforge/platform'
import { frame, icon } from './art.js'
import { maxPlayers, startGame, restoreGame, chooseBotMove, type GameMatch, type View, type DeckSize } from './game.js'
import { roomNetwork, seats } from './online.js'
import { button, curtain, deckSwitch, escape, first, header, joinForm, menu, people,
  quantity, playerName, resultTitle, rules, table, tool, type Mode } from './ui.js'
import { capture, animate, silence, sound, unlock } from './motion.js'
import { projectPending } from './preview.js'

const app = document.querySelector<HTMLElement>('#app')!
const bar = document.querySelector<HTMLElement>('#bar')!
const panel = document.querySelector<HTMLDialogElement>('#panel')!
const toast = document.querySelector<HTMLElement>('#toast')!
document.querySelector<HTMLElement>('#frame')!.innerHTML = frame

const slot = 'deckforge.durak.1'
type LocalMode = Exclude<Mode, 'online'>
type Local = { mode:LocalMode; size:DeckSize; count:number; game:GameMatch }
let platform: Platform
const { Online, createHost, restoreHost } = roomNetwork(token => platform.invite(token))
type Session = InstanceType<typeof Online>
let online: Session | undefined
let saved: Local | undefined
let local: Local | undefined
let view: View | undefined
let size: DeckSize = 36
let playerCount = 2
let passing = false, loading = true, leaving = false, loadId = 0
let muted = false, toastTimer = 0, botTimer = 0
let renderedRevision = -1
const seed = () => crypto.getRandomValues(new Uint32Array(1))[0]!
const mode = ():Mode => local?.mode ?? 'online'

function message(text:string) {
  toast.textContent = text
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => { toast.textContent='' }, 4400)
}
function updateBar() {
  bar.innerHTML = header(!muted, view?.size ?? local?.size, view ? mode() : undefined, !!view)
}
function activity() {
  platform.setPlaying(!!view && !view.outcome && !passing && !panel.open && (!online || online.display.connected))
  clearTimeout(botTimer)
  const actor=view?.actorId
  if (local?.mode==='bot' && actor && actor!==first && !panel.open && !platform.paused) {
    const current=local.game
    botTimer=window.setTimeout(() => {
      if (local?.game!==current || panel.open || platform.paused) return
      const bot=current.getView(actor)
      if (bot.actorId===actor) playLocal(actor, chooseBotMove(bot).id)
    }, view!.table.length ? 1100 : 920)
  }
}
function show(title:string, contents:string, name='') {
  panel.dataset.name=name
  panel.innerHTML=`<header><h2 id="heading">${title}</h2>${tool('close','Закрыть','close')}</header><div class="content">${contents}</div>`
  if (!panel.open) panel.showModal()
  panel.scrollTop=0
  activity()
}
function close() { panel.close(); panel.dataset.name='' }
panel.addEventListener('close', () => {
  if (panel.open) return
  panel.replaceChildren()
  activity()
})

function home() {
  close()
  online=undefined
  view=local=undefined
  renderedRevision=-1
  passing=loading=leaving=false
  updateBar()
  app.innerHTML=menu(size,playerCount,saved)
  activity()
}
async function loadPersonal() {
  const request = ++loadId
  loading=true
  saved=undefined
  try {
    const raw=await platform.saves.load(slot)
    if (request!==loadId) return
    if (raw!==null) {
      if (!raw || typeof raw!=='object' || !('mode' in raw) || (raw.mode!=='pair' && raw.mode!=='bot') || !('game' in raw))
        throw Error('Некорректная запись')
      const game=restoreGame(raw.game)
      const v=game.getView(first)
      if (!v.outcome) saved={mode:raw.mode,size:v.size,count:v.players.length,game}
    }
  } catch {
    if(request===loadId) message('Сохранение недоступно. Можно начать новую партию.')
  }
  if (request!==loadId) return
  loading=false
  if (!online) {
    size=saved?.size ?? size
    playerCount=saved?.count ?? playerCount
    home()
  }
}
function saveLocal() {
  const { mode, game }=local!
  if (view?.outcome) {
    saved=undefined
    void platform.saves.clear(slot).catch(()=>message('Не удалось удалить сохранение.'))
  } else {
    saved=local
    void platform.saves.save(slot,{mode,game:game.save()})
      .catch(()=>message('Партия продолжается без автосохранения.'))
  }
}

function showResults() {
  if (!view?.outcome) return
  const loser=view.players.find(p=>p.count>0)
  const reason=!loser?'У всех закончились карты.':
    view.players.length>2||mode()==='pair'?playerName(loser.id)+' остался с картами.':
    loser.id===view.viewerId?'Соперник избавился от всех карт.':'Вы избавились от всех карт.'
  show(resultTitle(view,mode()),`<p>${reason}</p>
    <p class="meta">Колода · ${quantity(view.size)} &nbsp; / &nbsp; Ходов · ${view.turn}</p>
    ${online?button('leave','Выйти из комнаты','back','gold'):button('again','Сыграть ещё','again','gold')}
    ${button('log','История ходов','log')}${online?'':button('menu','В главное меню','back','plain')}`, 'results')
}
function render(next:View, fresh=false, transition=true) {
  const previous = view
  const origin=transition && !platform.paused && !passing && !panel.open ? capture(app) : undefined
  const offset = app.querySelector('.hand-scroll')?.scrollLeft ?? 0
  const disconnected = !!online && !online.display.connected
  const waiting = online?.closed?'Комната закрыта':online?.info || (disconnected?'Ждём соперника…':
    online?.pendingMove?'Подтверждаем ход…':'')
  view=next
  updateBar()
  app.innerHTML=table(next, mode(), waiting, disconnected, !!online?.hosting)
  const hand=app.querySelector('.hand-scroll')!
  if(!fresh) hand.scrollLeft=offset
  if (origin && (fresh || previous)) animate(app,origin,previous,next,fresh)
  if (next.outcome && !previous?.outcome) showResults()
  activity()
}
function localTurn(initial=false) {
  const game=local!.game
  const v=game.getView(first)
  if(local!.mode==='pair' && !v.outcome && v.actorId && (initial || v.actorId!==view?.viewerId)) {
    passing=true
    view=undefined
    updateBar()
    app.innerHTML=curtain(v.actorId, game.revision===0)
    activity()
  } else {
    // The final screen stays with the player who just acted.
    render(local!.mode==='pair' ? game.getView(v.actorId ?? view?.viewerId ?? first) : v,initial)
  }
}
function startLocal(which:LocalMode) {
  close()
  view=undefined
  passing=false
  local={mode:which, size, count:playerCount, game:startGame(size,seed(),playerCount)}
  localTurn(true)
  saveLocal()
}
function playLocal(playerId:string, id:string) {
  if (!local?.game.submit(playerId,id)) return message('Это действие уже недоступно.')
  sound('card')
  localTurn()
  saveLocal()
}
function roomDetails(s:Session) {
  const lobby=s.lobby
  const table=s.frame?.status
  const total=lobby?.slots.length ?? table?.team.length
  const present=lobby?.present ?? table?.present ?? []
  const status=s.info || (s.closed?'Комната закрыта':lobby?
    lobby.ready ? (s.hosting?'Все за столом. Можно начинать.':'Вы за столом. Ведущий начнёт партию.')
      :s.hosting?'Отправьте одну ссылку всем участникам.':s.picking?'Занимаем место…':
      !lobby.me&&!lobby.slots.includes(null)?'В комнате нет свободных мест.':'Ждём остальных игроков…'
    :table ? s.display.connected?'Все действующие игроки на связи.':'Ждём возвращения игроков…':'Подключаемся…')
  const count=lobby?.settings.size ?? table?.size
  const me=lobby?.me ?? table?.me
  const roster=total?seats.slice(0,total).map((id,i)=>{
    const label='Игрок '+(i+1)+(id===me?' (вы)':'')+(present.includes(id)?' за столом':' не подключён')
    return `<span aria-label="${label}" class="${present.includes(id)?'joined':''} ${id===me?'self':''}">${i+1}</span>`
  }).join(''):''
  return `<div class="room-details">
    ${count&&total?`<p class="meta">Подкидной · ${quantity(count)} · За столом ${present.length} из ${total}</p>
      <div class="roster">${roster}</div>`:''}
    <p role="status">${escape(status)}</p>
    ${s.hosting&&lobby&&!s.closed?`<input id="invite-link" aria-label="Ссылка на комнату" readonly value="${escape(s.invite)}">
      ${button('copy','Скопировать ссылку','copy',lobby.ready?'outline':'gold')}
      ${button('start-room','Начать партию','play',lobby.ready?'gold':'outline',!lobby.ready||!!s.info)}
      <small>Оставьте вкладку открытой до конца партии.</small>`:''}
    ${!s.closed&&(s.info||s.frame&&!s.display.connected)?button('retry','Обновить соединение','again'):''}
    ${button('exit-room',s.hosting&&!s.closed?'Закрыть комнату':'Выйти из комнаты','back','plain')}
  </div>`
}
function refresh(s:Session) {
  if (s!==online || leaving) return
  if (s.closed) platform.rememberRoom()
  if (!s.hosting && !s.closed && !s.info && !s.picking && s.lobby?.me===null && s.lobby.slots.includes(null))
    return s.pick(seats[s.lobby.slots.indexOf(null)]!)
  if (s.frame?.view) {
    const fresh=renderedRevision===-1
    if(fresh) close()
    const updated=s.frame.revision!==renderedRevision
    renderedRevision=s.frame.revision
    const next=projectPending(s.frame.view,s.pendingMove?.id)
    render(next,fresh,updated || !!s.pendingMove || view?.table.length!==next.table.length)
    if(updated && !fresh) sound('card')
    if (panel.open && panel.dataset.name==='room') show('Комната',roomDetails(s),'room')
  } else {
    updateBar()
    app.innerHTML=`<section class="center lobby"><div class="room-icon">${icon('online')}</div><h2>Игра по сети</h2>${roomDetails(s)}</section>`
    activity()
  }
}
function enterRoom(source:ReturnType<typeof createHost>|string) {
  close()
  passing=loading=false
  local=view=undefined
  renderedRevision=-1
  const s:Session=new Online(source,()=>queueMicrotask(()=>refresh(s)),message)
  online=s
  refresh(s)
  s.connect()
}
function accept(token:string) {
  if (online) return message('Сначала выйдите из текущей комнаты.')
  const invite=parseInvitation(token)
  if (!invite) return showJoin(true)
  platform.rememberRoom({kind:'guest',token:invite})
  enterRoom(invite)
}
function showJoin(invalid=false) {
  show('Войти по ссылке',joinForm,'join')
  if(invalid) panel.querySelector<HTMLElement>('#invite-error')!.hidden=false
  panel.querySelector<HTMLInputElement>('#invitation')!.focus()
}
function openOnline() {
  if (!platform.canInvite) return show('Игра по сети','<p>Для игры по ссылке откройте «Дурака» на сайте Deckforge по HTTPS.</p>')
  show('Игра по сети',`${deckSwitch(size,playerCount)}<p>За столом будет ${people(playerCount)}. Для всех гостей действует одна ссылка.</p>
    ${button('host','Создать комнату','online','gold')}
    ${button('join','Войти по ссылке','link')}`,'online')
}
async function leaveRoom() {
  if (!online || leaving) return
  leaving=true
  const s=online
  platform.rememberRoom()
  close()
  app.innerHTML='<section class="center">Выходим из комнаты…</section>'
  await s.leave()
  online=undefined
  leaving=false
  await loadPersonal()
}
function exitRoom() {
  if (!online) return
  const spectator=!online.hosting && view?.players.some(p=>p.id===view?.viewerId && p.out)
  if (spectator || online.closed || view?.outcome || !online.frame) return leaveRoom()
  show(online.hosting?'Закрыть комнату?':'Выйти из комнаты?',
    '<p>Партия прервётся для всех игроков.</p>'+button('leave','Подтвердить выход','back','gold')+button('close','Продолжить игру'))
}
function controls(id:string) {
  if (id.startsWith('seats-') || id.startsWith('deck-')) {
    if (id.startsWith('deck-')) size=id==='deck-36'?36:52
    else playerCount=Number(id.slice(6))
    playerCount=Math.min(playerCount,maxPlayers(size))
    app.querySelector('.settings')!.outerHTML=deckSwitch(size,playerCount)
    const pair=app.querySelector('[data-ui=pair]')!
    pair.innerHTML=icon('people')+(playerCount===2?'Вдвоём':'За столом')
    if (panel.open && panel.dataset.name==='online') openOnline()
    return
  }
  switch(id) {
    case 'close': return close()
    case 'sound':
      muted=!muted
      silence(muted)
      if (!muted) sound('card')
      return updateBar()
    case 'rules': return show('Как играть',rules)
    case 'bot': case 'pair':
      if (saved) return show('Новая партия?',`<p>Текущая игра сохранена. Новая раздача заменит это сохранение.</p>
        ${button('new-'+id,'Начать заново','again','gold')}${button('continue','Продолжить прежнюю игру','play')}`)
      return startLocal(id)
    case 'new-bot': return startLocal('bot')
    case 'new-pair': return startLocal('pair')
    case 'again': if(local) startLocal(local.mode); return
    case 'continue':
      if (!saved) return
      close()
      local=saved
      size=local.size
      playerCount=local.count
      return localTurn(true)
    case 'reveal': {
      if(!local||!passing) return
      const actor=local.game.getView(first).actorId!
      passing=false
      return render(local.game.getView(actor),true)
    }
    case 'log': {
      if(!view) return
      const me=playerName(view.viewerId)
      const lines=view.log.map(line=>mode()==='pair'?line:line.replace(me,me+' (вы)'))
      return show('История ходов',lines.length?
        `<ol reversed>${lines.reverse().map(line=>`<li>${escape(line)}</li>`).join('')}</ol>`:'<p>Пока сделана только раздача.</p>')
    }
    case 'results': return showResults()
    case 'menu': return home()
    case 'exit':
      if (online) return exitRoom()
      return home()
    case 'online': return openOnline()
    case 'join': return showJoin()
    case 'host':
      if (online || !platform.canInvite) return
      platform.rememberRoom({kind:'host'})
      return enterRoom(createHost({team:seats.slice(0,playerCount),host:'first',settings:{size},seed:seed()}))
    case 'room': if(online) show('Комната',roomDetails(online),'room'); return
    case 'start-room': return online?.start()
    case 'copy':
      if (online?.invite) {
        const input=app.querySelector<HTMLInputElement>('#invite-link')
        void platform.copy(online.invite).then(()=>message('Ссылка скопирована'),()=>{
          input?.select()
          message('Скопируйте выделенную ссылку')
        })
      }
      break
    case 'retry': online?.retry(); if(view) close(); return message('Восстанавливаем соединение…')
    case 'exit-room': return exitRoom()
    case 'leave': return leaveRoom()
  }
}
document.addEventListener('click', e=>{
  if (!platform || platform.paused || loading || leaving) return
  const el=(e.target as Element).closest('button')
  if(!el || el.disabled) return
  unlock()
  const {ui,move}=el.dataset
  if (ui) return controls(ui)
  if (!move || !view || passing || !view.moves.some(m=>m.id===move)) return
  if (online) online.play(move)
  else playLocal(view.viewerId,move)
})
panel.addEventListener('submit',e=>{
  e.preventDefault()
  const token=parseInvitation(panel.querySelector<HTMLInputElement>('#invitation')!.value)
  if (token) accept(token)
  else panel.querySelector<HTMLElement>('#invite-error')!.hidden=false
})
panel.addEventListener('click',e=>{
  if(e.target!==panel) return
  const b=panel.getBoundingClientRect()
  if (e.clientX<b.left || e.clientX>b.right || e.clientY<b.top || e.clientY>b.bottom) close()
})
document.addEventListener('visibilitychange',()=>{
  if (!platform) return
  if (document.hidden && local?.mode==='pair' && view && !view.outcome) {
    close()
    localTurn(true)
  }
  activity()
})
window.addEventListener('pagehide',e=>{
  online?.dispose()
  if(!e.persisted) platform?.dispose()
})
window.addEventListener('pageshow',e=>{ if(e.persisted && online) location.reload() })

async function launch() {
  platform=await openPlatform({
    languages:['ru'], warn:message, onInvite:accept,
    onRestore(){ online?.resume(); activity() },
    onSavesChanged(){ if (!online) void loadPersonal() },
  })
  const entry=platform.entry
  if (entry?.kind==='host' || entry?.kind==='guest') {
    try {
      const source=entry.kind==='host'?restoreHost():parseInvitation(entry.token)
      if (!source) throw Error()
      enterRoom(source)
    } catch {
      platform.rememberRoom()
      await loadPersonal()
      message('Комната недоступна. Проверьте приглашение или создайте новую.')
    }
  } else {
    await loadPersonal()
    if (entry?.kind==='join') { platform.rememberRoom(); showJoin() }
  }
  platform.ready()
}
void launch()
