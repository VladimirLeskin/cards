import { heroes, cards, darkArts, villains, locations, type HeroId } from './catalog.js'
import { startGame, restoreGame, type GameMatch, type View, type Move } from './game.js'
import { art, portrait } from './art.js'
import { btn, cardList, cmd, details, edition, header, help, heroInfo, icon, lobby, table, tool } from './screens.js'
import { animate, capture } from './motion.js'

const app = document.querySelector<HTMLElement>('#app')!
const bar = document.querySelector<HTMLElement>('#bar')!
const panel = document.querySelector<HTMLDialogElement>('#panel')!
const toast = document.querySelector<HTMLElement>('#toast')!
const key = 'deckforge.hogwarts.1'
let team:HeroId[] = ['harry','ron']
let difficulty = 0, timer = 0
let match:GameMatch|undefined, view:View|undefined

function message(s:string) {
  toast.textContent = s
  clearTimeout(timer)
  timer = window.setTimeout(()=>{toast.textContent=''},4000)
}
function show(title:string, contents:string) {
  panel.innerHTML=`<header><h2 id="heading">${title}</h2>${tool('close','Закрыть')}</header><div class="content">${contents}</div>`
  if (!panel.open) panel.showModal()
  panel.scrollTop=0
}
function draw() {
  const offset=app.querySelector('.fan')?.scrollLeft??0
  bar.innerHTML=header(!!view)
  app.innerHTML=view?table(view):lobby(team,difficulty)
  const fan=app.querySelector('.fan')
  if(fan) fan.scrollLeft=offset
}
function results(v:View) {
  const win=v.result==='victory'
  show(win?'Хогвартс спасён!':'Хогвартс захвачен',`<div class="final">
    <div class="team">${v.players.map(p=>portrait(p.hero)).join('')}</div>
    <h3>${win?'Победа команды':'Поражение команды'}</h3>
    <p>${v.prompt}</p>
    <p>Побеждено злодеев · ${v.defeated.length} из 3<br>Ходов · ${v.turn.number}</p>
    ${btn('clear',win?'Играть ещё раз':'Попробовать снова','primary')}${btn('scroll','Посмотреть журнал','minor')}</div>`)
}
function sync(write:boolean) {
  const snapshot=match!.save()
  if(write) try {localStorage.setItem(key,JSON.stringify(snapshot))}
  catch {message('Не удалось сохранить партию. Можно продолжать без автосохранения.')}
  view=match!.getView(snapshot.turn.playerIds[0]!)
  draw()
  if(view.result) results(view)
}
function submit(m:Move) {
  const before=view!
  const source=capture(m)
  const result=match!.submit(before.viewerId,{kind:'move',id:m.id})
  if(!result.ok) return message('Действие уже недоступно.')
  panel.close()
  sync(true)
  animate(before,view!,m,source)
  if(m.kind==='end') window.scrollTo(0,0)
  else if(view!.phase==='choice'||view!.phase==='discard') {
    app.querySelector('.command')?.scrollIntoView({block:'nearest'})
  }
}
function selectCard(v:View,index:number,market:boolean) {
  const p=v.players[v.active]!
  const id=(market?v.market:p.hand)[index]!, c=cards[id]!
  const m=v.moves.find(m=>m.index===index&&(market?m.kind==='buy':m.kind==='play'||m.kind==='discard'))
  const extra=market?`<p>Цена · ${c.cost} ${icon('seals')} &nbsp; У вас · ${p.seals} ${icon('seals')}</p>`:''
  const hint=market ? v.phase==='action'?'Не хватает печатей.':'Купить карту можно в фазе действий.':
    'Разыграть карту можно в фазе действий.'
  const label=market?'Купить за '+c.cost+' '+icon('seals'):m?.kind==='discard'?'Сбросить карту':'Разыграть карту'
  const destination=market&&m?`<small>${c.kind==='ally'&&p.played.includes('hat')?'Шляпа позволит выбрать место для союзника.':'Карта отправится в ваш сброс.'}</small>`:''
  show(c.name,details(c)+extra+destination+(m?cmd(m,label):'<p class="muted">'+hint+'</p>'))
}
function controls(ui:string) {
  const v=view!
  if(ui.startsWith('hero/')) {
    const id=ui.slice(5) as HeroId
    return show(heroes[id].name,heroInfo(id,view))
  }
  switch(ui) {
    case 'book': return show('Как играть',help)
    case 'close': return panel.close()
    case 'edition': return show('О первой части',edition)
    case 'start':
      if (team.length<2) return
      match=startGame(team,difficulty,crypto.getRandomValues(new Uint32Array(1))[0]!)
      window.scrollTo(0,0)
      return sync(true)
    case 'results': return results(v)
    case 'restart':
      if(!v.result) return show('Новая партия', '<p>Завершить текущую партию и удалить её сохранение?</p>'+
        btn('clear','Завершить и выбрать команду','primary')+btn('close','Продолжить игру'))
      return controls('clear')
    case 'clear':
      panel.close()
      team=v.players.map(p=>p.hero)
      difficulty=v.difficulty
      match=view=undefined
      try {localStorage.removeItem(key)} catch {message('Не удалось удалить сохранение в браузере.')}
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
function load() {
  try {
    const raw=localStorage.getItem(key)
    if(raw) {
      match=restoreGame(JSON.parse(raw))
      return sync(false)
    }
  } catch {
    match=view=undefined
    message('Не удалось прочитать сохранение. Можно начать новую партию.')
  }
  draw()
}
load()
