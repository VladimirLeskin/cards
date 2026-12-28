import { icon } from './graphics.js'
import { avatar, button, short, tint } from './screens.js'
import type { RoomStatus } from './room.js'

const mode = (advanced: boolean) => advanced ? 'Продвинутый режим' : 'Базовый режим'

export function roomSetup(team: string[], bots: ReadonlySet<string>, advanced: boolean) {
  const humans = team.filter(hero => !bots.has(hero))
  return `<div class="room-setup">
    <p class="eyebrow">${mode(advanced)}</p>
    <p>Всего мест — ${team.length}, для гостей — ${humans.length - 1}.</p>
    <p>Выберите своего героя, чтобы создать комнату. Затем отправьте каждому гостю его ссылку.</p>
    <div class="room-picks">${humans.map(hero =>
      `<button data-ui="host/${hero}" class="pick" style="--tint:${tint(hero)}">
        ${avatar(hero)}<b>${short(hero)}</b>${icon('arrow')}</button>`).join('')}</div>
    <p>Не закрывайте вкладку ведущего во время игры. В ней хранится вся партия, включая закрытые карты.</p>
    <p class="note">Зашифрованные сообщения проходят через публичные узлы Nostr. Доступ к месту даёт личная ссылка.</p>
  </div>`
}

export function roomScreen(inner: string) {
  return `<section class="room-screen"><div class="setup">
    <h1>${icon('users')} Сетевая комната</h1>${inner}
  </div></section>`
}

function seats(s: RoomStatus, invites: Record<string, string>) {
  return s.team.map(hero => {
    const mine = hero === s.me, bot = s.bots.includes(hero), here = s.present.includes(hero)
    const role = bot ? 'Компьютер' : !here ? (s.started ? 'Нет связи' : 'Ждём игрока') :
      hero === s.host ? 'Ведущий' : 'В комнате'
    return `<div class="room-seat" style="--tint:${tint(hero)}">
      ${avatar(hero)}
      <div><strong>${short(hero)}${mine ? ' · вы' : ''}</strong>
        <span class="room-role${bot || here ? ' ready' : ''}">${bot ? icon('robot') : ''}${role}</span></div>
      ${invites[hero] ? `<button data-ui="copy/${hero}" class="btn" aria-label="Скопировать ссылку для героя ${short(hero)}">Скопировать ссылку</button>` : ''}
    </div>`
  }).join('')
}

export function roomPanel(status: RoomStatus | undefined, info: string, host: boolean,
  links: Record<string, string>, closed: boolean) {
  const people = status?.team.filter(hero => !status.bots.includes(hero)) ?? []
  const present = people.filter(hero => status?.present.includes(hero))
  const ready = people.length === present.length && !info && !closed
  const invites = host && !closed ? links : {}
  const prompt = !status || info || closed ? '' : !host
    ? status.started ? '' : 'Вы в комнате. Партию начнёт ведущий.'
    : !ready ? 'Отправьте каждому другу ссылку его героя в личном сообщении.'
    : status.started ? '' : 'Все на месте. Можно начинать!'
  return `<div class="room-panel">
    ${status ? `<div class="room-mode"><b>${mode(status.advanced)}</b><span>На связи · ${present.length} из ${people.length}</span></div>` : ''}
    ${info || prompt ? `<p role="status">${info || prompt}</p>` : ''}
    ${status ? `<div class="room-seats">${seats(status, invites)}</div>` : ''}
    ${Object.keys(invites).length ? `<details class="room-links"><summary>Показать ссылки</summary>
      ${Object.entries(invites).map(([hero, url]) =>
        `<label>${short(hero)}<input readonly value="${url.replaceAll('&', '&amp;').replaceAll('"', '&quot;')}"></label>`).join('')}</details>` : ''}
    ${host && !closed ? '<p class="note">Оставьте эту вкладку открытой до конца партии.</p>' : ''}
    ${host && status && !status.started && !closed ?
      `<button data-ui="room-start" class="primary" ${ready ? '' : 'disabled'}>Начать партию ${icon('arrow')}</button>` : ''}
    ${info && !closed && !info.startsWith('Подключаемся') ? button('room-retry', 'Подключиться снова', 'btn', 'restart') : ''}
    ${status?.started && !closed ? button('close', 'Вернуться к игре', 'primary') : ''}
    ${button('room-leave', host && !closed ? 'Закрыть комнату' : 'Выйти из комнаты', 'room-leave')}
  </div>`
}
