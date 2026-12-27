import type { Move, View } from './game.js'

const still = window.matchMedia('(prefers-reduced-motion: reduce)')
const find = (selector:string) => document.querySelector<HTMLElement>('#app '+selector)
export function capture(m:Move) {
  if (still.matches || typeof Element.prototype.animate!=='function') return
  const source=m.kind==='buy'?find('[data-market="'+m.index+'"]'):
    m.kind==='play'||m.kind==='discard'?find('[data-hand="'+m.index+'"]'):null
  if(!source) return
  const card=document.querySelector<HTMLElement>('dialog[open] .card')??source
  return { copy:card.cloneNode(true) as HTMLElement, rect:card.getBoundingClientRect() }
}
function highlight(el:HTMLElement|null) {
  el?.animate([{filter:'brightness(1)'},{filter:'brightness(1.7) drop-shadow(0 0 8px #fbc671)'},{filter:'none'}],470)
}
export function animate(a:View,b:View,m:Move,source:ReturnType<typeof capture>) {
  if(still.matches || typeof Element.prototype.animate!=='function') return
  if (source) {
    const target=find(m.kind==='play'?'[data-ui=played]':m.kind==='buy'&&b.phase==='choice'?'.command':'[data-ui=discard]')
    if(target) {
      const {copy,rect}=source, to=target.getBoundingClientRect()
      copy.classList.add('floating')
      copy.setAttribute('aria-hidden','true')
      copy.inert=true
      Object.assign(copy.style,{left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px'})
      document.body.append(copy)
      const dx=to.left+to.width/2-rect.left-rect.width/2
      const dy=Math.min(innerHeight-12,Math.max(14,to.top+to.height/2))-rect.top-rect.height/2
      const flight=copy.animate([{transform:'scale(1)'},{transform:`translate(${dx*.5}px,${dy*.5-40}px) rotate(7deg) scale(.8)`},
        {transform:`translate(${dx}px,${dy}px) scale(.15)`,opacity:.2}],{duration:380,easing:'ease-in-out'})
      flight.finished.finally(()=>{copy.remove();highlight(target)})
    }
  }
  for(const [i,p] of b.players.entries()) {
    for(const key of ['health','seals','attack'] as const) {
      if(p[key]!==a.players[i]![key]) highlight(find(`[data-player="${i}"] [data-value="${key}"]`))
    }
  }
  if(m.kind==='dark') find('.event')?.animate([{transform:'perspective(600px) rotateY(90deg)'},{transform:'none'}],340)
  if(a.damage!==b.damage||a.villain!==b.villain||m.kind==='villain') highlight(find('.foe'))
  if(a.influence!==b.influence||a.location!==b.location) highlight(find('.place'))
  if(m.kind==='end'||b.players[b.active]!.hand.length>a.players[a.active]!.hand.length) {
    const start=m.kind==='end'?0:a.players[a.active]!.hand.length
    for(const [i,el] of [...document.querySelectorAll('.fan .card')].slice(start).entries())
      el.animate([{opacity:0,transform:'translate(-32px,15px) rotate(-5deg)'},{opacity:1,transform:'none'}],
        {duration:230,delay:i*40,fill:'backwards'})
  }
}
