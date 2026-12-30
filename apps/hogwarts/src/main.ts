import { parseInvitation } from '@deckforge/multiplayer'
import { openPlatform, type Platform, type Entry } from '@deckforge/platform'
import { heroes, cards, darkArts, villains, locations, type HeroId } from './catalog.js'
import { startGame, restoreProgress, saveProgress, type GameMatch, type View, type Move } from './game.js'
import { art, portrait } from './art.js'
import { btn, cardList, cmd, details, edition, header, help, heroInfo, icon, lobby, table, tool } from './screens.js'
import { animate, capture, previewFlight } from './motion.js'
import { hero } from './model.js'
import { roomNetwork } from './online.js'
import { preview } from './preview.js'
import type { RoomFrame } from './room.js'
import { invitationForm, roomPanel, roomScreen, roomSetup } from './room-ui.js'
import { playerCount } from './rules.js'

const app = document.querySelector<HTMLElement>('#app')!
const bar = document.querySelector<HTMLElement>('#bar')!
const panel = document.querySelector<HTMLDialogElement>('#panel')!
panel.addEventListener('close',()=>{
  if(panel.open) return
  if(panel.querySelector('#invitation')&&!online) platform.rememberRoom()
  panel.replaceChildren()
  updatePlaying()
})
const toast = document.querySelector<HTMLElement>('#toast')!
const key = 'deckforge.hogwarts.1'
let team:HeroId[] = ['harry','ron']
let difficulty = 0, timer = 0
let match:GameMatch|undefined, view:View|undefined
let platform:Platform
let loadId=0
const {createHost,Online,restoreHost}=roomNetwork(token=>platform.invite(token))
type Online=InstanceType<typeof Online>
let online:Online|undefined
let revision = -1
let sent:{ move:Move; source:ReturnType<typeof capture> }|undefined

function message(s:string) {
  toast.textContent = s
  clearTimeout(timer)
  timer = window.setTimeout(()=>{toast.textContent=''},4000)
}
function updatePlaying() {
  platform.setPlaying(!!view&&!view.result&&!panel.open&&(!online||online.display.connected))
}
function show(title:string, contents:string) {
  panel.innerHTML=`<header><h2 id="heading">${title}</h2>${tool('close','Закрыть')}</header><div class="content">${contents}</div>`
  if (!panel.open) panel.showModal()
  panel.scrollTop=0
  updatePlaying()
}
function draw(pending?:string) {
  const offset=app.querySelector('.fan')?.scrollLeft??0
  bar.innerHTML=header(!!view,!!online)
  const display=online?{...online.display,info:online.info,...(pending?{pending}:{})}:undefined
  app.innerHTML=view?table(view,display):online?roomScreen(roomPanel(online)):lobby(team,difficulty)
  const fan=app.querySelector('.fan')
  if(fan) fan.scrollLeft=offset
  updatePlaying()
}
function results(v:View) {
  const win=v.result==='victory'
  show(win?'Хогвартс спасён!':'Хогвартс захвачен',`<div class="final">
    <div class="team">${v.players.map(p=>portrait(p.hero)).join('')}</div>
    <h3>${win?'Победа команды':'Поражение команды'}</h3>
    <p>${v.prompt}</p>
    <p>Побеждено злодеев · ${v.defeated.length} из 3<br>Ходов · ${v.turn.number}</p>
    ${online?btn('room','Комната','primary'):btn('clear',win?'Играть ещё раз':'Попробовать снова','primary')}${btn('scroll','Посмотреть журнал','minor')}</div>`)
}

function enterRoom(source:ReturnType<typeof createHost>|string) {
  panel.close()
  const session:Online=new Online(source,(frame,accepted)=>queueMicrotask(()=>{
    if(online===session) refreshRoom(frame,accepted)
  }),message)
  online=session
  refreshRoom(session.frame)
  session.connect()
}

function refreshRoom(frame?:RoomFrame, accepted?:Online['pendingMove']) {
  const session=online!, previous=view
  if(session.closed) platform.rememberRoom()
  const current=session.frame
  const next=current?.view, pending=session.pendingMove
  const started=!previous&&!!next
  if(started||session.closed||panel.querySelector('[data-move]')) panel.close()
  if(started) window.scrollTo(0,0)
  if((panel.open&&panel.querySelector('.room-panel'))||(session.closed&&next))
    show('Сетевая комната',roomPanel(session))

  const projection=next&&pending&&current.revision===pending.revision?preview(next,pending.id):undefined
  const move=frame?.move
  const step=previous&&next&&move&&frame.revision===revision+1
  const visible=step&&!panel.open&&!platform.paused
  let source:ReturnType<typeof capture>
  if(visible) {
    if(sent?.move.id===move.id) source=sent.source
    else if(!accepted) source=capture(move)
  }
  view=projection?.view??next
  if(view&&(!session.display.connected||pending)) view={...view,moves:[]}
  revision=current?.revision??-1
  draw(projection?.pending)
  if(projection?.target&&sent?.source&&!platform.paused) {
    previewFlight(sent.source,projection.target)
    sent.source=undefined
  }
  if(!pending) sent=undefined
  if(step) {
    if(visible) animate(previous,next,move,source,next.history)
    focusTurn(move)
  }
  if(next?.result&&!previous?.result) results(next)
}

async function copyLink() {
  const url=online?.invite
  if(!url) return
  try {
    await platform.copy(url)
    message('Приглашение скопировано')
  } catch {
    const root=panel.open?panel:app
    root.querySelector('.room-links')?.setAttribute('open','')
    const field=root.querySelector<HTMLInputElement>('.room-links input')
    field?.focus()
    field?.select()
    message('Скопируйте выделенное приглашение')
  }
}

async function leaveRoom() {
  await online?.leave()
  online=undefined
  platform.rememberRoom()
  panel.close()
  view=match=sent=undefined
  revision=-1
  load()
}

function sync(write:boolean) {
  const snapshot=match!.save()
  if(write) void platform.saves.save(key,saveProgress(snapshot)).catch(()=>{
    message('Не удалось сохранить партию. Можно продолжать без автосохранения.')
  })
  view=match!.getView(snapshot.turn.playerIds[0]!)
  draw()
  if(view.result) results(view)
}
function submit(m:Move) {
  const before=view!
  if(online) {
    if(!online.display.connected||online.pendingMove) return
    sent={move:m,source:capture(m)}
    panel.close()
    online.play(m.id)
    return
  }
  const source=capture(m)
  const result=match!.submit(before.viewerId,m.action)
  if(!result.ok) return message('Действие уже недоступно.')
  panel.close()
  sync(true)
  animate(before,view!,m,source)
  focusTurn(m)
}
function focusTurn(m:Move) {
  if(m.kind==='end') window.scrollTo(0,0)
  else if(view!.phase==='choice'||view!.phase==='discard') {
    app.querySelector('.command')?.scrollIntoView({block:'nearest'})
  }
}
function selectCard(v:View,index:number,market:boolean) {
  const p=v.players[v.active]!
  const id=(market?v.market:p.hand)[index]!, c=cards[id]!
  const m=v.moves.find(m=>m.index===index&&(market?m.kind==='buy':m.kind==='play'||m.kind==='discard'))
  const extra=market?`<p>Цена · ${c.cost} ${icon('seals')} &nbsp; ${p.name} · ${p.seals} ${icon('seals')}</p>`:''
  const hint=online&&!v.moves.length?'Сейчас можно только посмотреть карту.':
    market ? v.phase==='action'?'Не хватает печатей.':'Купить карту можно в фазе действий.':
    'Разыграть карту можно в фазе действий.'
  const label=market?'Купить за '+c.cost+' '+icon('seals'):m?.kind==='discard'?'Сбросить карту':'Разыграть карту'
  const destination=market&&m?`<small>${c.kind==='ally'&&p.played.includes('hat')?'Шляпа позволит выбрать место для союзника.':'Карта отправится в ваш сброс.'}</small>`:''
  show(c.name,details(c)+extra+destination+(m?cmd(m,label):'<p class="muted">'+hint+'</p>'))
}
function controls(ui:string) {
  const v=view!
  if(ui.startsWith('host/')&&!online&&!match) {
    const id=ui.slice(5)
    if(!hero(id)||!team.includes(id)) return
    const source=createHost({team, host:id, settings:{difficulty}, seed:crypto.getRandomValues(new Uint32Array(1))[0]!})
    platform.rememberRoom({kind:'host'})
    return enterRoom(source)
  }
  if(ui.startsWith('pick/')) {
    const id=ui.slice(5)
    if(hero(id)&&online?.lobby&&!online.hosting&&!online.picking) online.pick(id)
    return
  }
  if(ui.startsWith('hero/')) {
    const id=ui.slice(5) as HeroId
    return show(heroes[id].name,heroInfo(id,view))
  }
  switch(ui) {
    case 'online':
      if(team.length<playerCount.min||team.length>playerCount.max||online||match) return
      if(!platform.canInvite)
        return show('Игра по сети','<p>Для сетевой партии откройте онлайн-версию игры по HTTPS.</p>')
      return show('Кем будете играть?',roomSetup(team,difficulty))
    case 'join': return show('Войти по приглашению',invitationForm)
    case 'join-confirm': {
      const input=panel.querySelector<HTMLInputElement>('#invitation')
      if(!input||online) return
      if(!openInvitation(input.value)) {
        input.setAttribute('aria-invalid','true')
        panel.querySelector<HTMLElement>('#invite-error')!.hidden=false
        input.select()
      }
      return
    }
    case 'copy-room': return copyLink()
    case 'room':
      if(online) show('Сетевая комната',roomPanel(online))
      return
    case 'room-start':
      if(online?.hosting&&online.lobby?.ready&&!online.info&&!online.closed) online.start()
      return
    case 'room-retry':
      online?.retry()
      if(view) panel.close()
      return message('Восстанавливаем связь…')
    case 'room-leave':
      if(online?.hosting&&!online.closed&&!view?.result)
        return show('Закрыть комнату?','<p>Партия завершится для всей команды. Приглашения перестанут действовать.</p>'+
          btn('room-confirm','Закрыть комнату','primary')+btn('close','Отмена'))
      return leaveRoom()
    case 'room-confirm': return leaveRoom()
    case 'book': return show('Как играть',help)
    case 'close': return panel.close()
    case 'edition': return show('О первой части',edition)
    case 'start':
      if (online||team.length<playerCount.min||team.length>playerCount.max) return
      match=startGame(team,difficulty,crypto.getRandomValues(new Uint32Array(1))[0]!)
      window.scrollTo(0,0)
      return sync(true)
    case 'results': return results(v)
    case 'restart':
      if(!v.result) return show('Новая партия', '<p>Завершить текущую партию и удалить её сохранение?</p>'+
        btn('clear','Завершить и выбрать команду','primary')+btn('close','Продолжить игру'))
      return controls('clear')
    case 'clear':
      if(online) return
      panel.close()
      team=v.players.map(p=>p.hero)
      difficulty=v.difficulty
      match=view=undefined
      void platform.saves.clear(key).catch(()=>message('Не удалось удалить сохранение.'))
      window.scrollTo(0,0)
      return draw()
    case 'scroll': return show('Журнал партии','<ol class="history">'+[...v.log].reverse().map(line=>
      `<li class="${line.startsWith('Ход ')?'label':''}">${line}</li>`).join('')+'</ol>')
    case 'played': return show('Разыгранные карты',cardList(v.players[v.active]!.played))
    case 'discard': return show('Личный сброс',cardList([...v.players[v.active]!.discard].reverse()))
    case 'location': {
      const l=locations[v.location]!
      return show(l.name,`<div class="entry">${art(l.id)}<p>${l.text}</p></div><h3>Влияние злодеев · ${v.influence} из ${l.limit}</h3>
        <p>Если в конце хода все деления заполнены, злодеи захватят эту локацию. ${v.location===0?'Битва продолжится у зеркала Еиналеж.':'Это последняя локация. Её потеря означает поражение.'}</p>`)
    }
    case 'villain': {
      const villain=v.villain && villains[v.villain]
      const m=v.moves.find(m=>m.kind==='villain'||m.kind==='attack')
      const list=v.defeated.map(id=>villains[id]!.name)
      return show(villain?villain.name:'Злодей побеждён',(villain?
        `<div class="entry">${portrait(villain.id)}<p>${villain.text}</p></div>
        <p>Осталось здоровья · ${villain.health-v.damage} из ${villain.health}</p><h3>Награда</h3><p>${villain.reward}</p>`:'')+
        (m?cmd(m):'')+(list.length?'<h3>Побеждённые злодеи</h3><p>'+list.join(', ')+'</p>':''))
    }
    case 'event': {
      const m=v.moves.find(m=>m.kind==='dark')
      return show('Тёмные искусства','<p>Карт в колоде · '+v.eventsLeft+'. Когда колода опустеет, события из сброса вернутся в игру.</p>'+
        (m?cmd(m):'')+[...v.eventDiscard].reverse().map(id=>{
          const e=darkArts[id]!
          return `<div class="entry">${art(id)}<div><b>${e.name}</b><p>${e.text}</p></div></div>`
        }).join(''))
    }
  }
}

document.addEventListener('click',e=>{
  if(!platform||platform.paused) return
  if (e.target===panel) {
    const r=panel.getBoundingClientRect()
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) panel.close()
    return
  }
  const el=(e.target as Element).closest('button')
  if(!el||el.disabled) return
  const {ui,hero,difficulty:level,move,hand,market}=el.dataset
  if(ui) return controls(ui)
  if(hero && !view) {
    const id=hero as HeroId
    team=team.includes(id)?team.filter(i=>i!==id):[...team,id]
    draw()
  } else if(level!==undefined && !view) {
    difficulty=Number(level)
    draw()
  } else if(view && (hand!==undefined||market!==undefined)) {
    selectCard(view,Number(hand??market),market!==undefined)
  } else if(view && move) {
    const m=view.moves.find(m=>m.id===move)
    if(!m) return
    if(m.kind==='end'&&!panel.open&&view.moves.length>1) {
      return show('Закончить ход?', '<p>Остались доступные действия. Карты руки уйдут в сброс, неиспользованные атаки и печати сгорят.</p>'+
        cmd(m)+btn('close','Продолжить ход'))
    }
    submit(m)
  }
})
panel.addEventListener('keydown',e=>{
  if(e.key==='Enter'&&(e.target as Element).id==='invitation'&&!platform.paused) {
    e.preventDefault()
    controls('join-confirm')
  }
})
function openInvitation(value:string,fromLink=false) {
  const token=parseInvitation(value)
  if(!token&&!fromLink) return false
  if(online&&!online.closed) {
    if(online.hosting) platform.rememberRoom({kind:'host'})
    message('Сначала выйдите из текущей комнаты, затем откройте приглашение.')
    return false
  }
  if(token) platform.rememberRoom({kind:'guest',token})
  load({kind:'guest',token:token??''})
  return true
}
async function load(entry?:Entry) {
  const request=++loadId
  if(entry&&entry.kind!=='join') {
    view=match=undefined
    try {
      const source=entry.kind==='host'?restoreHost():parseInvitation(entry.token)
      if(source) return enterRoom(source)
    } catch {
      online?.dispose()
      online=undefined
    }
    panel.close()
    updatePlaying()
    bar.innerHTML=header(false,false)
    app.innerHTML=roomScreen(roomPanel({hosting:false,closed:true,info:'Комната не найдена. Проверьте приглашение или вернитесь к выбору команды.'}))
    return
  }
  view=match=undefined
  bar.replaceChildren()
  app.innerHTML='<p class="muted" role="status">Загружаем партию…</p>'
  try {
    const raw=await platform.saves.load(key)
    if(request!==loadId) return
    if(raw!==null) match=restoreProgress(raw)
  } catch {
    if(request!==loadId) return
    message('Не удалось прочитать сохранение. Можно начать новую партию.')
  }
  if(match) sync(false)
  else draw()
  if(entry?.kind==='join') controls('join')
}
window.addEventListener('pagehide',event=>{
  online?.dispose()
  if(!event.persisted) platform?.dispose()
})
window.addEventListener('pageshow',event=>{if(event.persisted&&online) location.reload()})
async function launch() {
  platform=await openPlatform({
    languages:['ru'], onInvite:token=>openInvitation(token,true),
    onRestore:()=>online?.resume(), warn:message,
    onSavesChanged:()=>{
      if(online) return
      panel.close()
      void load()
    },
  })
  await load(platform.entry)
  platform.ready()
}
void launch()
