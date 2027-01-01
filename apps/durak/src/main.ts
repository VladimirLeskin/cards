import { parseInvitation } from '@deckforge/multiplayer'
import { openPlatform, type Platform } from '@deckforge/platform'
import { frame, icon } from './art.js'
import { startGame, restoreGame, chooseBotMove, type GameMatch, type View, type DeckSize } from './game.js'
import { roomNetwork } from './online.js'
import { button, curtain, deckSwitch, escape, first, header, joinForm, menu, modeTitle,
  quantity, playerName, resultTitle, rules, second, table, tool, type Mode } from './ui.js'
import { capture, animate, silence, sound, unlock } from './motion.js'
import { projectPending } from './preview.js'

const app = document.querySelector<HTMLElement>('#app')!
const bar = document.querySelector<HTMLElement>('#bar')!
const panel = document.querySelector<HTMLDialogElement>('#panel')!
const toast = document.querySelector<HTMLElement>('#toast')!
document.querySelector<HTMLElement>('#frame')!.innerHTML = frame

const slot = 'deckforge.durak.1'
type LocalMode = Exclude<Mode, 'online'>
type Local = { mode:LocalMode; size:DeckSize; game:GameMatch }
let platform: Platform
const { Online, createHost, restoreHost } = roomNetwork(token => platform.invite(token))
type Session = InstanceType<typeof Online>
let online: Session | undefined
let saved: Local | undefined
let local: Local | undefined
let view: View | undefined
let size: DeckSize = 36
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
  if (local?.mode==='bot' && view?.actorId===second && !panel.open && !platform.paused) {
    const current=local.game
    botTimer=window.setTimeout(() => {
      if (local?.game!==current || panel.open || platform.paused) return
      const bot=current.getView(second)
      if (bot.actorId===second) playLocal(second, chooseBotMove(bot).id)
    }, view.table.length ? 1100 : 920)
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
  app.innerHTML=menu(size,saved)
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
      if (!game.getView(first).outcome) saved={mode:raw.mode,size:game.save().size,game}
    }
  } catch {
    if(request===loadId) message('Сохранение недоступно. Можно начать новую партию.')
  }
  if (request!==loadId) return
  loading=false
  if (!online) {
    size=saved?.size ?? size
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
  const winner=view.outcome.kind==='victory'?view.outcome.winnerIds[0]:undefined
  const reason=!winner?'Оба игрока остались без карт.':
    mode()==='pair'?playerName(winner)+' первым избавился от всех карт.':
    winner===view.viewerId?'Вы первым избавились от всех карт.':'Соперник первым избавился от всех карт.'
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
  app.innerHTML=table(next, mode(), waiting, disconnected)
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
  local={mode:which, size, game:startGame(size,seed())}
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
  const status=s.info || (s.closed?'Комната закрыта':lobby?
    lobby.ready ? (s.hosting?'Соперник за столом. Можно начинать.':'Вы за столом. Ведущий начнёт партию.')
      :s.hosting?'Отправьте ссылку сопернику.':s.picking?'Занимаем место…':
      !lobby.me&&!lobby.slots.includes(null)?'В комнате нет свободных мест.':'Ожидаем ведущего…'
    :s.frame ? s.display.connected?'Оба игрока на связи.':'Ждём возвращения соперника…':'Подключаемся…')
  const count=lobby?.settings.size ?? s.frame?.status.size
  return `<div class="room-details">
    ${count?`<p class="meta">Подкидной · ${quantity(count)} · 2 игрока</p>`:''}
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
    return s.pick('second')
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
  show('Игра по сети',`${deckSwitch(size)}<p>Создайте стол для двоих и отправьте ссылку сопернику.</p>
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
  if (online.closed || view?.outcome || !online.frame) return leaveRoom()
  show(online.hosting?'Закрыть комнату?':'Выйти из комнаты?',
    '<p>Партия прервётся для обоих игроков.</p>'+button('leave','Подтвердить выход','back','gold')+button('close','Продолжить игру'))
}
function controls(id:string) {
  switch(id) {
    case 'deck-36': case 'deck-52':
      size=id==='deck-36'?36:52
      app.querySelector('.deck-choice')!.outerHTML=deckSwitch(size)
      if (panel.open && panel.dataset.name==='online') openOnline()
      break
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
      return localTurn(true)
    case 'reveal': {
      if(!local||!passing) return
      const actor=local.game.getView(first).actorId!
      passing=false
      return render(local.game.getView(actor),true)
    }
    case 'log': {
      if(!view) return
      const names=mode()==='bot'?['Игрок 1 (вы)','Компьютер']:mode()==='online'?
        view.viewerId===first?['Игрок 1 (вы)','Соперник']:['Соперник','Игрок 2 (вы)']:['Игрок 1','Игрок 2']
      const lines=view.log.map(line=>line.replace('Игрок 1',names[0]!).replace('Игрок 2',names[1]!))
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
      return enterRoom(createHost({team:['first','second'],host:'first',settings:{size},seed:seed()}))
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
