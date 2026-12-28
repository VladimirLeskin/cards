import type { Lobby } from '@deckforge/multiplayer'
import { portrait } from './art.js'
import { heroes, type HeroId } from './catalog.js'
import { hero } from './model.js'
import type { RoomFrame, Settings } from './room.js'
import { btn, icon, level, short } from './screens.js'

export const invitationForm = `<div class="room-setup">
  <label for="invitation">Вставьте ссылку или код комнаты от ведущего.</label>
  <input id="invitation" type="text" autocomplete="off" autocapitalize="off" spellcheck="false"
    maxlength="2048" placeholder="Приглашение в комнату" aria-describedby="invite-error">
  <p id="invite-error" role="alert" hidden>Не удалось прочитать приглашение. Проверьте, что скопировали его целиком.</p>
  ${btn('join-confirm','Войти в комнату','primary')}
  ${btn('close','Отмена','link')}
</div>`

export function roomSetup(team:HeroId[], difficulty:number) {
  return `<div class="room-setup">
    <div class="label">${level[difficulty]} · Мест за столом — ${team.length}</div>
    <p>Выберите своего волшебника. Цифра на портрете обозначает ваш номер в порядке хода. Остальные места займут гости.</p>
    <div class="room-picks">${team.map((id,i)=>
      `<button data-ui="host/${id}" class="pick"><span class="order">${i+1}</span><span class="portrait">${portrait(id)}</span><strong>${short(id)}</strong></button>`
    ).join('')}</div>
    <p>В комнате вы получите одно приглашение для всех гостей. Каждый сможет выбрать любого свободного волшебника.</p>
    <small>Держите вкладку ведущего открытой. Зашифрованные сообщения проходят через публичные узлы Nostr.</small>
    ${btn('join','Войти по приглашению')}
  </div>`
}

export function roomScreen(inner:string) {
  return `<section class="room-screen">
    <div class="room-card frame">
      <div class="ornament">${icon('star')} Битва за Хогвартс ${icon('star')}</div>
      <h1>Сетевая комната</h1>${inner}
    </div>
  </section>`
}

type RoomState = {
  hosting: boolean
  closed: boolean
  info: string
  lobby?: Lobby<Settings> | undefined
  frame?: RoomFrame | undefined
  picking?: string | undefined
  invite?: string
}

function heroPicker(lobby:Lobby<Settings>, picking?:string) {
  if(!lobby.me&&!lobby.slots.includes(null)) return ''
  return `<div class="room-picks guest-picks" role="group" aria-label="Выберите волшебника">
    ${Object.values(heroes).map(({id})=>{
      const mine=lobby.me===id, taken=lobby.slots.includes(id)
      const label=picking===id?'Подтверждаем…':mine?'Ваш выбор':lobby.host===id?'Ведущий':taken?'Занято':'Выбрать'
      return `<button class="pick" data-ui="pick/${id}" aria-pressed="${mine}" ${taken||picking?'disabled':''}>
        <span class="portrait">${portrait(id)}</span><strong>${short(id)}</strong>
        <span class="pick-label">${label}</span>
      </button>`
    }).join('')}
  </div>`
}

function instructions(lobby:Lobby<Settings>, hosting:boolean) {
  if(hosting) return lobby.ready?'Все на месте. Можно начинать!':'Отправьте одно приглашение всей команде. Гости выберут волшебников сами.'
  if(!lobby.me) return lobby.slots.includes(null)?'Выберите свободного волшебника.':'Все места заняты. Дождитесь, пока освободится место.'
  return Object.values(heroes).some(({id})=>!lobby.slots.includes(id))
    ?'До начала партии вы можете сменить волшебника. Номер хода сохранится.'
    :'Все волшебники выбраны. Партию начнёт ведущий.'
}

function invitation(text:string) {
  const value=text.replaceAll('&','&amp;').replaceAll('"','&quot;')
  return `<div class="room-invite">
    ${btn('copy-room',icon('room')+' Скопировать приглашение')}
    <details class="room-links"><summary>Показать приглашение</summary>
      <label>Для всех гостей<input readonly value="${value}"></label>
    </details>
  </div>`
}

export function roomPanel({lobby,frame,info,hosting,invite,closed,picking}:RoomState) {
  const status=frame?.status, party=lobby??status
  const slots=lobby?.slots??status?.team??[]
  const present=party?.present??[]
  const difficulty=lobby?.settings.difficulty??status?.difficulty
  const prompt=info||(closed?'':lobby?instructions(lobby,hosting):
    status&&present.length<slots.length?'Игра на паузе. Ждём возвращения всех игроков.':'')
  return `<div class="room-panel">
    ${difficulty!==undefined?`<div class="room-count"><b>${level[difficulty]}</b>
      <span>${lobby?'Мест занято · '+slots.filter(Boolean).length:'На связи · '+present.length} из ${slots.length}</span></div>`:''}
    ${prompt?`<p role="status">${prompt}</p>`:''}
    ${!closed&&lobby&&!hosting?heroPicker(lobby,picking):''}
    ${party?`<div class="room-order"><div class="label">Порядок хода</div>
      <div class="room-seats">${slots.map((id,i)=>{
        const order=`<span class="seat-number">${i+1}</span>`
        if(!hero(id)) return `<div class="room-seat vacant">${order}<span>Свободное место</span></div>`
        const here=present.includes(id)
        const mine=id===party.me
        const role=!here?'Нет связи':id===party.host?'Ведущий':mine&&lobby?'Ваше место':'В комнате'
        return `<div class="room-seat">
          ${order}<span class="portrait">${portrait(id)}</span>
          <div><strong>${short(id)}${mine&&(!lobby||hosting)?' · вы':''}</strong>
            <span class="room-role${here?' here':''}">${role}</span></div>
        </div>`
      }).join('')}</div>
    </div>`:''}
    ${hosting&&!closed&&invite?invitation(invite):''}
    ${hosting&&!closed?'<small>Оставьте эту вкладку открытой до конца партии.</small>':''}
    ${hosting&&lobby&&!closed?
      `<button data-ui="room-start" class="primary" ${lobby.ready&&!info?'':'disabled'}>Начать партию ${icon('arrow')}</button>`:''}
    ${info&&!closed&&!info.startsWith('Подключаемся')?btn('room-retry','Восстановить связь'):''}
    ${status?.started&&!closed?btn('close','Вернуться к игре','primary'):''}
    ${btn('room-leave',hosting&&!closed?'Закрыть комнату':'Выйти из комнаты','link')}
  </div>`
}
