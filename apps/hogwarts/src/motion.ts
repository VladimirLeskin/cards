import type { Move, View } from './game.js'

const still = window.matchMedia('(prefers-reduced-motion: reduce)')
const find = (selector:string) => document.querySelector<HTMLElement>('#app '+selector)
export function capture(m:Move) {
  if (still.matches || typeof Element.prototype.animate!=='function') return
  const source=m.kind==='buy'?find('[data-market="'+m.index+'"]'):
    m.kind==='play'||m.kind==='discard'?find('[data-hand="'+m.index+'"]'):null
  if(!source) return
  const cardId=m.action.kind==='choose'?m.action.optionId:'cardId' in m.action?m.action.cardId:null
  if(!cardId) return
  const card=document.querySelector<HTMLElement>('dialog[open] .card')??source
  return { cardId, copy:card.cloneNode(true) as HTMLElement, rect:card.getBoundingClientRect() }
}
function highlight(el:HTMLElement|null) {
  el?.animate([{filter:'brightness(1)'},{filter:'brightness(1.7) drop-shadow(0 0 8px #fbc671)'},{filter:'none'}],470)
}
function fly({copy,rect}:NonNullable<ReturnType<typeof capture>>,target:HTMLElement) {
  const to=target.getBoundingClientRect()
  copy.classList.add('floating')
  copy.setAttribute('aria-hidden','true')
  copy.inert=true
  Object.assign(copy.style,{left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px'})
  document.body.append(copy)
  const dx=to.left+to.width/2-rect.left-rect.width/2
  const dy=Math.min(innerHeight-12,Math.max(14,to.top+to.height/2))-rect.top-rect.height/2
  const flight=copy.animate([{transform:'scale(1)'},{transform:`translate(${dx*.5}px,${dy*.5-40}px) rotate(7deg) scale(.8)`},
    {transform:`translate(${dx}px,${dy}px) scale(.15)`,opacity:.2}],{duration:380,easing:'ease-in-out'})
  void flight.finished.then(()=>{
    copy.remove()
    if(target.isConnected) highlight(target)
  },()=>copy.remove())
}

export function previewFlight(source:ReturnType<typeof capture>, selector:string) {
  const target=find(selector)
  if(source&&target) fly(source,target)
}

export function animate(a:View,b:View,m:Move,source:ReturnType<typeof capture>, events:View['history']=b.history.slice(a.history.length)) {
  if(still.matches || typeof Element.prototype.animate!=='function') return
  const active=b.players[b.active]!.id
  const highlights=new Set<string>()
  let target:HTMLElement|null=null, drawn=0
  // The hand can lose a card and draw another in the same command.
  for(const event of events) {
    if(event.kind==='resourceChanged') {
      const i=b.players.findIndex(p=>p.id===event.playerId)
      highlights.add(`[data-player="${i}"] [data-value="${event.resourceId}"]`)
    } else if(event.kind==='counterChanged') {
      if(event.key==='damage') highlights.add('[data-ui=villain]')
      if(event.key==='influence') highlights.add('.place')
    } else if(event.kind==='cardDrawn'||event.kind==='cardMoved') {
      const {fromZoneId:from,toZoneId:to}=event
      if(to===active+':hand') drawn++
      if(to==='villain'||to==='defeated') highlights.add('[data-ui=villain]')
      if(to==='location') highlights.add('.place')
      if(from==='events'&&to==='eventDiscard') {
        find('.event')?.animate([{transform:'perspective(600px) rotateY(90deg)'},{transform:'none'}],340)
      }
      if(source?.cardId===event.cardId) {
        if(to===active+':played') target=find('[data-ui=played]')
        if(to===active+':purchase') target=find('.command')
        if(to===active+':discard') target=find('[data-ui=discard]')
      } else if(from===active+':purchase') {
        highlights.add(to===active+':deck'?'[data-pile=deck]':'[data-ui=discard]')
      }
    }
  }
  if(source&&target) fly(source,target)
  if(m.kind==='villain') highlights.add('[data-ui=villain]')
  for(const selector of highlights) highlight(find(selector))
  // Changing seats reveals the next wizard's entire hand, including cards held earlier.
  const count=a.active!==b.active?b.players[b.active]!.hand.length:drawn
  if(count) {
    for(const [i,el] of [...document.querySelectorAll('.fan .card')].slice(-count).entries())
      el.animate([{opacity:0,transform:'translate(-32px,15px) rotate(-5deg)'},{opacity:1,transform:'none'}],
        {duration:230,delay:i*40,fill:'backwards'})
  }
}
