import { heroes, cards, darkArts, locations, villains, type Card, type HeroId } from './catalog.js'
import { art, portrait } from './art.js'
import { castle } from './castle.js'
import { playerCount } from './rules.js'
import type { Move, View } from './game.js'

const paths = {
  brand: '<path d="M12 2 1 8l11 6 11-6ZM2 12l10 6 10-6M2 16l10 6 10-6"/>',
  book: '<path d="M12 6Q7 2 2 4v15q5-2 10 2 5-4 10-2V4q-5-2-10 2v15"/>',
  scroll: '<path d="M6 3H20a2 2 0 0 1 2 2v2h-4V5a2 2 0 0 1 2-2M6 3a2 2 0 0 0-2 2v12m14-12v14a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-2h12v2a2 2 0 0 0 2 2M8 8h6m-6 4h6"/>',
  restart:'<path d="M3 4v6h6M3 10a9 9 0 1 1 1 7"/>',
  room:'<circle cx="9" cy="8" r="4"/><path d="M2 21v-2a7 6 0 0 1 14 0v2m-1-17a4 4 0 0 1 0 8m3 2q4 1 4 6v1"/>',
  close:'<path d="m5 5 14 14m0-14L5 19"/>',
  arrow:'<path d="M2 12h20m-7-7 7 7-7 7"/>',
  attack:'<path fill="currentColor" d="M14 2 4 14h7l-2 8L20 9h-8Z"/>',
  seals:'<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="7"/><path fill="currentColor" d="m12 7-3 5 3 5 3-5Z"/>',
  health:'<path fill="currentColor" d="M12 21C7 17 2 14 2 8a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 6-5 9-10 13Z"/>',
  skull:'<path d="m7 16-4-3V8Q4 2 12 2t9 6v5l-4 3v5H7ZM10 18v3m4-3v3"/><circle cx="8" cy="11" r="2" fill="currentColor"/><circle cx="16" cy="11" r="2" fill="currentColor"/>',
  cards:'<path d="M6 17 2 5l11-3 1 3M8 8h13v14H8z"/><path d="m15 12-2 3 2 3 2-3Z"/>',
  info:'<circle cx="12" cy="12" r="10"/><path d="M12 17v-6m0-4v.4"/>',
  star:'<path d="m12 1 2.4 8.6L23 12l-8.6 2.4L12 23l-2.4-8.6L1 12l8.6-2.4Z" fill="currentColor"/>',
}
type Icon = keyof typeof paths
export const icon = (id: Icon) => `<svg class="icon ${id}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[id]}</svg>`
export const btn = (ui:string, label:string, cls='minor') => `<button data-ui="${ui}" class="${cls}">${label}</button>`
export const tool = (id:Icon,label:string,ui:string=id) => `<button class="tool" aria-label="${label}" title="${label}" data-ui="${ui}">${icon(id)}<span>${label}</span></button>`
export const cmd = (m:Move, label=m.label, cls='primary') =>
  `<button data-move="${m.id}" data-kind="${m.kind}" class="${cls}">${label}</button>`
export const short = (hero:HeroId) => heroes[hero].name.split(' ')[0]!
const variant = (extra:boolean) => extra ? '<sup title="Авторское дополнение" aria-label="Авторское дополнение">✳</sup>' : ''
const kind = { ally:'Союзник', spell:'Заклинание', item:'Предмет' }
export const level = ['Обычная','Средняя','Высокая','Осада']
const difficultyNotes = [
  'На обеих локациях в начале нет влияния злодеев.',
  'На первой локации уже есть 1 жетон влияния.',
  'На первой локации уже есть 2 жетона влияния.',
  'Каждая локация открывается с 1 жетоном влияния.',
]
export function header(game:boolean, online=false) {
  return `<div class="brand">${icon('brand')} Deckforge</div>
    ${game ? '<div class="running-title">Битва за Хогвартс <i>·</i> I</div>' : ''}
    <nav>${game ? tool('scroll','Журнал') : ''}${tool('book','Правила')}${game ? online ? tool('room','Комната') : tool('restart','Новая партия') : ''}</nav>`
}
const scenery = castle()
export function lobby(ids:HeroId[], difficulty:number) {
  const {min,max}=playerCount
  const disabled=ids.length<min||ids.length>max?'disabled':''
  return `<section class="lobby">
    <div class="poster">${scenery}<div class="title">
      <div class="ornament">${icon('star')} Часть I ${icon('star')}</div>
      <h1>Битва за <b>Хогвартс</b></h1>
    </div><div class="facts">${min}–${max} игрока <i>✦</i> 11+ <i>✦</i> Кооперативная игра</div></div>
    <div class="setup frame">
      <h2>Соберите команду</h2>
      <p>Выберите от ${min} до ${max} волшебников в порядке хода. По сети гости сами выберут героев.</p>
      <div class="roster">${Object.values(heroes).map(h=>{
        const i=ids.indexOf(h.id)
        return `<div class="candidate">
          <button data-hero="${h.id}" class="pick" aria-pressed="${i>=0}">
            <span class="order">${i<0?'+':i+1}</span><span class="portrait">${portrait(h.id)}</span>
            <strong>${short(h.id)}</strong>
          </button>${tool('info','Колода · '+short(h.id),'hero/'+h.id)}</div>`
      }).join('')}</div>
      <div class="diff"><h3>Сложность</h3></div>
      <div class="levels">${level.map((title,i)=>`<button data-difficulty="${i}" aria-pressed="${difficulty===i}">${title}</button>`).join('')}</div>
      <p class="description">${difficultyNotes[difficulty]}</p>
      <div class="launch">
        <button data-ui="start" class="primary start" ${disabled}>Начать партию ${icon('arrow')}</button>
        <button data-ui="online" class="minor" ${disabled}>${icon('room')} По сети</button>
      </div>
      ${btn('edition', '✳ О картах первой части','link')}
    </div></section>`
}

const tokenNames = { health:'Здоровье', attack:'Атака', seals:'Печати' }
function players(v:View, online:boolean) {
  return `<div class="party">${v.players.map((p,i)=>`<button data-ui="hero/${p.hero}" data-player="${i}" class="member ${i===v.active?'current':''}">
    <span class="portrait">${portrait(p.hero)}${online&&v.viewerId===p.id?'<span class="my-seat">Вы</span>':''}</span>
    <span class="player-name">${short(p.hero)}${p.health===0?' · без сознания':''}</span>
    <span class="resources">${(['health','attack','seals'] as const).map(key =>
      `<span data-value="${key}" aria-label="${tokenNames[key]} ${p[key]}" title="${tokenNames[key]}">${icon(key)}${p[key]}</span>`).join('')}</span>
    </button>`).join('')}</div>`
}
function locationPanel(v:View) {
  const loc=locations[v.location]!
  return `<button class="subject place ${v.influence===loc.limit?'danger':''}" data-ui="location">
    <span class="label">Локация ${v.location+1} / 2</span>
    <span class="picture">${art(loc.id)}</span><strong>${loc.name}</strong>
    <span class="slots" aria-label="Влияние ${v.influence} из ${loc.limit}">${Array.from({length:loc.limit},(_,i)=>
      `<i class="${i<v.influence?'full':''}">${icon('skull')}</i>`).join('')}</span></button>`
}
function darkPanel(v:View) {
  const e=v.event && darkArts[v.event]
  const draw=v.moves.find(m=>m.kind==='dark')
  return `<button class="subject event ${draw?'ready':''}" data-ui="event">
    <span class="label">Тёмные искусства</span>
    ${e?`<span class="picture">${art(e.id)}</span><strong>${e.name}</strong><span class="caption">${e.text}</span>`:
    `<span class="reverse">${icon('star')}</span><strong>Колода событий</strong><span class="caption">Осталось · ${v.eventsLeft}</span>`}
    </button>`
}
function foe(v:View) {
  const id=v.villain
  if(!id) return `<button data-ui="villain" class="subject empty"><span class="label">Злодей побеждён</span>
    <strong>${villains[v.defeated.at(-1)!]!.name}</strong><span class="caption">${v.result?'Победа команды':'Новый злодей появится в конце хода.'}</span></button>`
  const villain=villains[id]!
  return `<button class="subject foe ${v.moves.some(m=>m.kind==='villain')?'ready':''}" data-ui="villain">
    <span class="label">Злодей ${v.defeated.length+1} / 3</span><span class="portrait">${portrait(id)}</span>
    <strong>${villain.name}</strong><span class="foe-health">${icon('health')} ${villain.health-v.damage} / ${villain.health}</span>
    <span class="bar"><span style="width:${100*(villain.health-v.damage)/villain.health}%"></span></span></button>`
}
export function face(c:Card) {
  return `<span class="type">${kind[c.kind]}</span>
    ${c.cost?`<span class="cost" aria-label="Цена ${c.cost}">${c.cost}</span>`:''}
    <span class="art">${art(c.id)}</span><strong>${c.name}${variant(c.variant)}</strong>`
}

function cardButton(v:View, id:string, i:number, shop=false) {
  const c=cards[id]!, available=v.moves.some(m=>m.index===i &&
    (shop?m.kind==='buy':m.kind==='play'||m.kind==='discard'))
  return `<button data-${shop?'market':'hand'}="${i}" title="${c.name} · ${c.text}"
    class="card ${c.kind}${available?' legal':''}">${face(c)}<small>${c.text}</small></button>`
}
function library(v:View) {
  return `<section class="library frame">
    <div class="row"><h2>Карты Хогвартса</h2><span>${icon('cards')}${v.marketLeft}</span></div>
    <div class="shop">${v.market.map((id,i)=>id?cardButton(v,id,i,true):
      '<div class="vacancy">'+(v.marketLeft?'Новая карта в конце хода':'Колода пуста')+'</div>').join('')}</div>
    <small>Нажмите на карту, чтобы узнать подробности.</small></section>`
}
type OnlineDisplay = { host:boolean; connected:boolean; sending:boolean; info:string; pending?:string }

function commandBar(v:View, online?:OnlineDisplay) {
  const attack=v.moves.find(m=>m.kind==='attack')
  const actions=v.moves.filter(m=>['dark','villain','choice','end'].includes(m.kind))
  const headline={dark:'Тёмные искусства',villain:'Способность злодея',action:'Действия',discard:'Сброс',choice:'Выбор',finished:'Итоги'}[v.phase]
  const p=v.players[v.active]!
  let note=v.prompt, extra=''
  if(online&&!v.result&&!online.connected) {
    note=online.info||'Связь прервана. Ждём возвращения всех игроков.'
    extra=online.info?btn('room-retry','Восстановить связь'):btn('room','Комната')
  } else if(online?.sending) {
    note=online.pending||'Ждём подтверждения хода…'
  } else if(online&&!v.result&&!v.moves.length) {
    const responder=v.decision?.status==='waiting'?v.decision.playerId:p.id
    const player=v.players.find(x=>x.id===responder)??p
    note=`Сейчас ${v.decision?.status==='waiting'?'выбирает':'ходит'} ${short(player.hero)}. Вы можете посмотреть карты команды.`
  } else if(v.phase==='action'&&!p.hand.length&&!attack&&!v.moves.some(m=>m.kind==='buy')) {
    note='Доступных действий больше нет. Передайте ход следующему волшебнику.'
  }
  return `<section class="command ${v.phase}" aria-live="polite">
    <div><div class="label">Ход ${v.turn.number} · ${short(p.hero)} · ${headline}</div>
    <p>${note}</p></div>
    <div class="actions">${extra}${attack?cmd(attack,icon('attack')+' Атаковать','strike'):''}
      ${actions.map(m=>cmd(m,m.label,m.kind==='end'&&v.moves.length>1?'minor':'primary')).join('')}
      ${v.result?btn('results','Итоги партии','primary'):''}
    </div></section>`
}
function hand(v:View) {
  const p=v.players[v.active]!
  return `<section class="hand"><div class="row"><h2>Рука · ${short(p.hero)}</h2>
    <div class="zones"><span data-pile="deck" title="Осталось в личной колоде">${icon('cards')} ${p.deck}</span>${btn('played','В игре · '+p.played.length,'link')}${btn('discard','Сброс · '+p.discard.length,'link')}</div></div>
    <div class="fan ${v.moves.some(m=>m.kind==='discard')?'throw':''}">${p.hand.map((id,i)=>cardButton(v,id,i)).join('') || '<p>Все карты разыграны</p>'}</div>
  </section>`
}

export function table(v:View, online?:OnlineDisplay) {
  if (online&&(!online.connected||online.sending)) v={...v,moves:[]}
  return `<section class="table">${players(v,!!online)}
    <div class="threats">${locationPanel(v)}${darkPanel(v)}${foe(v)}</div>
    ${commandBar(v,online)}${hand(v)}${library(v)}
    <button class="recent" data-ui="scroll">${icon('scroll')}<span>${v.log.at(-1)??'Начало партии'}</span>${icon('arrow')}</button>
  </section>`
}
export function details(c:Card) {
  return `<div class="detail"><div class="card ${c.kind}">${face(c)}</div><p>${c.text}</p>
    ${c.variant?'<small>✳ Авторская карта этой адаптации</small>':''}</div>`
}
export function cardList(ids:readonly string[]) {
  const counts=new Map<string,number>()
  for(const id of ids) counts.set(id,(counts.get(id)??0)+1)
  return [...counts].map(([id,count])=>{
    const c=cards[id]!
    return `<div class="entry">${art(id)}<div><b>${c.name}${variant(c.variant)}${count>1?' × '+count:''}</b><p>${c.text}</p></div></div>`
  }).join('')||'<p>Здесь пока нет карт.</p>'
}
export function heroInfo(id:HeroId,v?:View) {
  const h=heroes[id], p=v?.players.find(p=>p.hero===id)
  return `<div class="entry">${portrait(id)}<p>${h.text}</p></div>`+(p?
    `<h3>Рука · ${p.hand.length}</h3>${cardList(p.hand)}<h3>В игре · ${p.played.length}</h3>${cardList(p.played)}<h3>Сброс · ${p.discard.length}</h3>${cardList(p.discard)}`:
    '<h3>Стартовая колода</h3>'+cardList(h.deck))
}
export const edition=`<p>Неофициальная адаптация первой части по русскому буклету игры. Здесь две локации, три злодея, десять событий и тридцать карт Хогвартса.</p>
  <p>Звёздочка ✳ отмечает авторские карты. В буклете показаны примеры. Для Рона, Гермионы и Невилла добавлены восемь личных карт, для общего ряда — «Встречное заклятие». Число копий в колодах выбрано для этой версии.</p>
  <p>Правила следующих частей находятся в отдельных коробочках. В этой версии доступна часть I.</p>`
export const help=`<h3>Защитите школу</h3><p>Победите всех трёх злодеев раньше, чем они захватят обе локации. Играйте за одним экраном или по сети. Нажмите на портрет любого волшебника, чтобы посмотреть его карты.</p>
  <h3>Игра по сети</h3><p>На экране команды задайте число мест и сложность. Нажмите «По сети» и выберите своего волшебника. Его номер определит, каким по счёту вы ходите. Отправьте одну ссылку всем гостям. Когда все выберут героев, начните партию. Держите вкладку ведущего открытой.</p>
  <p>Гость открывает ссылку и выбирает любого свободного волшебника из четырёх. До начала партии можно сменить героя или освободить место, выйдя из комнаты. Вставить ссылку вручную можно через «По сети» → «Войти по приглашению».</p>
  <p>Все видят руку активного игрока. Действия доступны только тому, кто сейчас ходит или делает выбор. При потере связи игра встаёт на паузу. После старта герой закреплён за вами. Для возврата откройте ссылку в той же вкладке.</p>
  <h3>Ход волшебника</h3>
  <ol><li>Откройте событие тёмных искусств. Когда колода опустеет, сброс перемешается.</li>
  <li>Разыграйте способность активного злодея. Некоторые способности действуют при каждом добавлении влияния или вынужденном сбросе.</li>
  <li>Разыгрывайте карты руки, покупайте новые за печати ${icon('seals')} и тратьте атаки ${icon('attack')} в любом порядке. Нажмите на карту для подробностей. Каждая атака снимает единицу здоровья. Награду за победу вы получаете сразу.</li>
  <li>Завершите ход. Злодеи захватывают локацию, только если все четыре деления влияния всё ещё заполнены. Новый злодей и новые карты появляются на свободных местах. Рука и сыгранные карты уходят в сброс, вы берёте пять карт. Оставшиеся жетоны активного игрока сгорают, у остальных сохраняются.</li></ol>
  <h3>Здоровье и потеря сознания</h3><p>При нуле здоровья сбросьте жетоны и половину руки с округлением вниз. Локация получит жетон влияния. Можно доиграть оставшиеся карты, но здоровье до конца хода меняться не будет. Затем оно восстановится до десяти.</p>
  <h3>Покупки</h3><p>Купленная карта обычно идёт в личный сброс. Когда при доборе колода пуста, её заменяет перемешанный сброс. Общая колода Хогвартса не пополняется.</p>
  ${btn('edition','Об этой адаптации','minor')}`
