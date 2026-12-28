import { portrait } from './art.js'
import type { HeroId } from './catalog.js'
import { hero } from './model.js'
import type { RoomFrame } from './room.js'
import { btn, icon, level, short } from './screens.js'

export function roomSetup(team:HeroId[], difficulty:number) {
  return `<div class="room-setup">
    <div class="label">${level[difficulty]} · Мест за столом — ${team.length}</div>
    <p>Выберите своего волшебника, чтобы создать комнату. Затем отправьте каждому гостю его ссылку.</p>
    <div class="room-picks">${team.map(id=>
      `<button data-ui="host/${id}" class="pick"><span class="portrait">${portrait(id)}</span><strong>${short(id)}</strong></button>`
    ).join('')}</div>
    <p>Оставьте эту вкладку открытой до конца партии. В ней будет храниться игра всей команды.</p>
    <small>Зашифрованные сообщения проходят через публичные узлы Nostr. Доступ к месту даёт личная ссылка.</small>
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

export function roomPanel(status:RoomFrame['status']|undefined, info:string, host:boolean,
  links:Record<string,string>, closed:boolean) {
  const team=status?.team.filter(hero)??[]
  const present=status?.present??[]
  const guests=host&&!closed?team.filter(id=>id!==status?.host&&links[id]):[]
  const ready=!!status&&team.every(id=>present.includes(id))&&!info&&!closed
  const prompt=info||(!status||closed?'':status.started?
    ready?'':'Игра на паузе. Ждём возвращения всех игроков.':
    !host?'Вы в комнате. Партию начнёт ведущий.':
    ready?'Вся команда в сборе. Можно начинать!':'Отправьте каждому гостю ссылку его волшебника.')
  return `<div class="room-panel">
    ${status?`<div class="room-count"><b>${level[status.difficulty]}</b><span>На связи · ${present.length} из ${team.length}</span></div>`:''}
    ${prompt?`<p role="status">${prompt}</p>`:''}
    ${status?`<div class="room-seats">${team.map(id=>{
      const here=present.includes(id)
      const role=!here?(status.started?'Нет связи':'Ждём игрока'):id===status.host?'Ведущий':'В комнате'
      return `<div class="room-seat">
        <span class="portrait">${portrait(id)}</span>
        <div><strong>${short(id)}${id===status.me?' · вы':''}</strong>
          <span class="room-role${here?' here':''}">${role}</span></div>
        ${guests.includes(id)?`<button class="minor" data-ui="copy/${id}" aria-label="Скопировать ссылку · ${short(id)}">Скопировать ссылку</button>`:''}
      </div>`
    }).join('')}</div>`:''}
    ${guests.length?`<details class="room-links"><summary>Показать ссылки</summary>
      ${guests.map(id=>`<label>${short(id)}<input readonly value="${links[id]!.replaceAll('&','&amp;').replaceAll('"','&quot;')}"></label>`).join('')}
    </details>`:''}
    ${host&&!closed?'<small>Оставьте эту вкладку открытой до конца партии.</small>':''}
    ${host&&status&&!status.started&&!closed?
      `<button data-ui="room-start" class="primary" ${ready?'':'disabled'}>Начать партию ${icon('arrow')}</button>`:''}
    ${info&&!closed&&!info.startsWith('Подключаемся')?btn('room-retry','Восстановить связь'):''}
    ${status?.started&&!closed?btn('close','Вернуться к игре','primary'):''}
    ${btn('room-leave',host&&!closed?'Закрыть комнату':'Выйти из комнаты','link')}
  </div>`
}
