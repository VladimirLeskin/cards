import type { Lobby } from '@deckforge/multiplayer'
import { heroes } from './catalog.js'
import { icon } from './graphics.js'
import type { Online } from './online.js'
import type { RoomStatus, Settings } from './room.js'
import { avatar, button, short, tint, tool, variant } from './screens.js'

const mode = (advanced: boolean) => advanced ? 'Продвинутый режим' : 'Базовый режим'

export function roomSetup(team: string[], bots: ReadonlySet<string>, advanced: boolean) {
  const humans = team.filter(hero => !bots.has(hero))
  return `<div class="room-setup">
    <p class="eyebrow">${mode(advanced)}</p>
    <p>Всего мест — ${team.length}, для гостей — ${humans.length - 1}.</p>
    <p>Выберите своего героя и отправьте друзьям одну ссылку на комнату. Каждый гость сам выберет свободного героя.</p>
    <div class="room-picks">${humans.map(hero =>
      `<button data-ui="host/${hero}" class="pick" style="--tint:${tint(hero)}">
        ${avatar(hero)}<b>${short(hero)}</b>${icon('arrow')}</button>`).join('')}</div>
    <p>Порядок мест и герои компьютера сохранятся. Гости займут остальные места в порядке выбора.</p>
    <p class="note">Зашифрованные сообщения проходят через публичные узлы Nostr. Отправляйте ссылку только участникам партии.</p>
  </div>`
}

export function roomScreen(inner: string) {
  return `<section class="room-screen"><div class="setup">
    <h1>${icon('users')} Сетевая комната</h1>${inner}
  </div></section>`
}

function seats(s: RoomStatus | Lobby<Settings>, slots: (string | null)[]) {
  return `<div class="room-seats" role="group" aria-label="Места за столом">${slots.map((hero, index) => {
    const number = `<span class="room-number">${index + 1}</span>`
    if (!hero) return `<div class="room-seat vacant">${number}Свободное место</div>`
    const bot = s.bots.includes(hero), here = s.present.includes(hero)
    const role = bot ? 'Компьютер' : !here ? 'Нет связи' : hero === s.host ? 'Ведущий' : 'В комнате'
    return `<div class="room-seat" style="--tint:${tint(hero)}">
      ${number}${avatar(hero)}
      <div><strong>${short(hero)}${hero === s.me ? ' · вы' : ''}</strong>
        <span class="room-role${bot || here ? ' ready' : ''}">${bot ? icon('robot') : ''}${role}</span></div>
    </div>`
  }).join('')}</div>`
}

function choices(lobby: Lobby<Settings>, picking?: string) {
  return `<div class="room-choices" role="group" aria-label="Выбор героя" aria-busy="${!!picking}">
    ${Object.values(heroes).map(({ id, name, variant: extra }) => {
      const mine = lobby.me === id, taken = lobby.slots.includes(id)
      const label = picking === id ? 'Выбираем…' : mine ? 'Ваш герой' : id === lobby.host ? 'Ведущий' :
        lobby.bots.includes(id) ? 'Компьютер' : taken ? 'Занято' : 'Выбрать'
      return `<div class="candidate" style="--tint:${tint(id)}">
        <button data-ui="pick/${id}" class="pick${taken && !mine ? ' taken' : ''}" aria-pressed="${mine}"
          ${taken || picking ? 'disabled' : ''}>
          ${avatar(id)}<b>${short(id)}${variant(extra)}</b><span>${label}</span>
        </button>
        ${tool('hero/' + id, 'Способность героя ' + name, 'info')}
      </div>`
    }).join('')}
  </div>`
}

type Panel = Pick<Online, 'lobby' | 'frame' | 'info' | 'hosting' | 'invite' | 'closed' | 'picking'>

export function roomPanel(session?: Panel) {
  if (!session) return `<div class="room-panel">
    <p role="status">Комната не найдена. Проверьте ссылку или вернитесь к выбору героев.</p>
    ${button('room-leave', 'Вернуться к выбору героев', 'btn')}
  </div>`
  const { lobby, frame, hosting: host, info, invite, picking, closed } = session
  const status = frame?.status, room = lobby ?? status
  const slots = lobby?.slots ?? status?.team ?? []
  const advanced = lobby?.settings.advanced ?? status?.advanced ?? false
  const full = lobby && !host && !lobby.me && !slots.includes(null)
  const prompt = closed || !lobby ? '' :
    host ? (lobby.ready ? 'Все на месте. Можно начинать!' : 'Отправьте друзьям общую ссылку и дождитесь выбора героев.') :
    full ? 'Все места заняты. Если кто-то выйдет до начала партии, вы сможете выбрать героя.' :
    picking ? 'Ждём подтверждения выбора…' :
    lobby.me ? 'До старта можно сменить героя. Партию начнёт ведущий.' : 'Выберите свободного героя.'
  return `<div class="room-panel">
    ${room ? `<div class="room-mode"><b>${mode(advanced)}</b><span>${lobby ?
      'Мест занято · ' + slots.filter(Boolean).length + ' из ' + slots.length :
      'На связи · ' + room.present.length + ' из ' + (slots.length - room.bots.length)}</span></div>` : ''}
    ${info || prompt ? `<p role="status">${info || prompt}</p>` : ''}
    ${lobby && !host && !closed && !full ? choices(lobby, picking) : ''}
    ${room ? seats(room, slots) : ''}
    ${host && invite && !closed ? `<div class="room-share">
      ${button('copy-room', 'Скопировать ссылку', 'btn', 'users')}
      <details class="room-links"><summary>Показать ссылку</summary>
        <input aria-label="Ссылка на комнату" readonly value="${invite.replaceAll('&', '&amp;').replaceAll('"', '&quot;')}">
      </details>
      <p class="note">Оставьте эту вкладку открытой до конца партии.</p>
    </div>` : ''}
    ${!host && !closed && room?.me ? '<p class="note">Оставьте эту вкладку открытой. Она понадобится, чтобы вернуться к своему герою.</p>' : ''}
    ${host && lobby && !closed ?
      `<button data-ui="room-start" class="primary" ${lobby.ready && !info ? '' : 'disabled'}>Начать партию ${icon('arrow')}</button>` : ''}
    ${info && !closed && !info.startsWith('Подключаемся') ? button('room-retry', 'Подключиться снова', 'btn', 'restart') : ''}
    ${status?.started && !closed ? button('close', 'Вернуться к игре', 'primary') : ''}
    ${button('room-leave', host && !closed ? 'Закрыть комнату' : 'Выйти из комнаты', 'room-leave')}
  </div>`
}
