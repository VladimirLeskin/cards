import { icon, titleArt, type Icon } from './graphics.js'
import { scene } from './scene.js'
import { pawn, tileArt } from './art.js'
import { colors, heroes, kinds, plans, reactions, symbols, tiles, type Color, type Tile } from './catalog.js'
import { markers, planPoints, tileAt } from './geometry.js'
import { activeEffects } from './feedback.js'
import { playerCount, validPlayerCount } from './rules.js'
import type { View } from './game.js'

export const short = (id: string) => id === 'bloom' ? 'Блум' : heroes[id]!.name
export const tint = (id: string) => ({
  rick: '#7de9ff', morty: '#ffd057', annie: '#ff91a9', bloom: '#b59bfd', poncho: '#ff9454', scout: '#6cf6ba',
} as Record<string, string>)[id]
export const variant = (extra: boolean) => extra ? '<sup title="Авторский вариант" aria-label="Авторский вариант">✳</sup>' : ''
export const avatar = (hero: string) => `<span class="avatar" style="--tint:${tint(hero)}">${pawn(hero)}</span>`
export const button = (action: string, text: string, cls = '', image?: Icon) =>
  `<button data-ui="${action}" class="${cls}">${image ? icon(image) : ''}${text}</button>`
export const tool = (action: string, title: string, image: Icon) =>
  `<button data-ui="${action}" class="tool" aria-label="${title}" title="${title}">${icon(image)}</button>`
export const cmd = (id: string, label: string, cls = 'btn') => `<button data-move="${id}" class="${cls}">${label}</button>`
export function topbar(playing: boolean, open: boolean, training = false, online = false) {
  return `<div class="brand">${icon('stack')} DECKFORGE</div><span class="edition">Настольная версия</span>
    <nav>${playing && open && !training ? tool('log', 'Журнал партии', 'history') : ''}
      ${playing && open && !training && !online ? tool('hide', 'Скрыть руку', 'cards') : ''}
      ${!online && !playing ? button('lesson', 'Обучение', 'btn lobby-lesson') : ''}
      <button data-ui="help" class="help" aria-label="Правила">${icon('book')}<span>Правила</span></button>
      ${online ? button('room', 'Комната', 'btn room-nav', 'users') :
        training ? button('leave-lesson', 'Выйти', 'btn leave', 'close') : playing ? tool('restart', 'Новая партия', 'restart') : ''}</nav>`
}

const statsLine = ({ move, dice, range }: { move: number; dice: number; range: number }) =>
  `<div class="statline"><span>Движение <b>${move}</b></span><span>Бой <b>${dice}</b></span><span>Дальность <b>${range}</b></span></div>`

export function lobby(ids: string[], advanced: boolean, bots: ReadonlySet<string> = new Set()) {
  const { min, max } = playerCount
  const blocked = !validPlayerCount(ids.length) ? `Выберите от ${min} до ${max} героев` :
    ids.every(id => bots.has(id)) ? 'Нужен хотя бы один человек' : ''
  return `<section class="lobby">
    <div class="cover">
      <div class="illustration">${scene()}</div>
      <h1>${titleArt}</h1>
      <div class="tagline"><p>Стройте аттракционы, боритесь с болезнями и успейте выбраться из Рубена.</p>
      <div class="facts"><span>${icon('users')} от ${min} до ${max} героев</span><i></i><span>30–45 минут</span><i></i><span>18+</span></div></div>
    </div>
    <div class="setup">
      <div class="setup-heading"><h2>Выберите героев</h2><b>${ids.length} / ${max}</b></div>
      <p class="note">Выберите, кто играет за каждого героя.</p>
      <div class="roster">${Object.values(heroes).map(h => {
        const seat = ids.indexOf(h.id), chosen = seat !== -1, bot = bots.has(h.id)
        return `<div class="candidate" style="--tint:${tint(h.id)}">
          <button data-hero="${h.id}" aria-pressed="${chosen}" class="pick ${chosen ? 'picked' : ''}">
            <span class="ticket">${chosen ? seat + 1 : '+'}</span>${avatar(h.id)}
            <b>${short(h.id)}${variant(h.variant)}</b>
          </button>${tool('hero/' + h.id, 'Способность героя ' + h.name, 'info')}
          ${chosen ? `<button class="controller" data-bot="${h.id}" aria-pressed="${bot}"
            aria-label="${h.name} · За героя играет компьютер" title="${bot ? 'Играть за героя самому' : 'Передать героя компьютеру'}">
            ${bot ? 'Компьютер' : 'Человек'}
            <svg class="icon" aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7"
              stroke-linecap="round" stroke-linejoin="round"><path d="M2 5h12l-3-3M14 11H2l3 3"/></svg>
          </button>` : ''}</div>`
      }).join('')}</div>
      <h3>Режим игры</h3>
      <div class="modes">${['Базовый', 'Продвинутый'].map((m, i) =>
        `<button data-mode="${i}" aria-pressed="${!!i === advanced}">${!!i === advanced ? icon('check') : ''}${m}</button>`).join('')}</div>
      <p class="mode-note">${advanced ? 'Секретные планы дают по 2 очка за каждый собранный узор.' : 'Побег из парка приносит 3 дополнительных очка.'}</p>
      <div class="launch">
      <button class="primary start" data-ui="start" ${blocked ? 'disabled' : ''}>${blocked || 'Начать партию ' + icon('arrow')}</button>
      ${button('online', 'По сети', 'learn', 'users')}</div>
      ${button('about', '✳ Авторские дополнения к правилам 1.1', 'about')}
    </div></section>`
}

export function passScreen(v: View, recap?: { title: string; detail: string }) {
  const who = v.players[v.active]!
  return `<section class="handoff" style="--tint:${tint(who.hero)}">
    <div class="pass"><div class="eyebrow">Ход ${v.turn.number} · Игрок ${v.active + 1}</div>
    ${avatar(who.hero)}<p>Передайте устройство игроку</p><h1>${who.name}</h1>
    ${v.turn.number === 1 && v.phase === 'move' ? `<div class="rolls">${v.players.map((p, i) =>
      `<span>${short(p.hero)} <b>${v.initiative[i]}</b></span>`).join('')}</div>` : ''}
    ${recap ? `<div class="recap"><b>${recap.title}</b><p>${recap.detail}</p></div>` : v.turn.number > 1 ? `<div class="recap">${v.log.filter(line => !line.startsWith('Ход ') && !line.startsWith('Бросок за первый ход')).slice(-2).map(line => `<p>${line}</p>`).join('')}</div>` : ''}
    <p class="note">Остальным пора отвернуться.</p>
    ${button('open', 'Показать руку', 'primary', 'cards')}</div></section>`
}

export function heroInfo(id: string, v?: View) {
  const h = heroes[id]!
  const seat = v?.players.findIndex(p => p.hero === id)
  const current = v && seat === v.active
  const effects = v && seat !== undefined && seat >= 0 ? activeEffects(v, seat) : []
  const toggle = current && v.moves.find(m => m.kind === 'power')
  return `<div class="hero-info">${avatar(id)}<div>${statsLine(current ? v.stats : h)}
    <p>${h.text}</p>
    ${seat !== undefined && seat >= 0 && v ? `<p>Свободных маркеров контроля — ${5 - markers(v.board, seat).length} из 5.</p>` : ''}
    ${h.variant ? '<small>✳ Часть характеристик или способность заданы для этой адаптации.</small>' : ''}</div></div>
    ${effects.map(e => `<p><b>${reactions[e.id]!.name}</b> · ${reactions[e.id]!.text}</p>`).join('')}
    ${toggle ? cmd(toggle.id, toggle.label, 'btn wide') : ''}`
}

export const spot = (c: Color) => `<span class="dot ${c}" title="${colors[c]}">${symbols[c]}</span>`
export function planInfo(v: View, id: string) {
  const p = plans[id]!
  return `<div class="pattern">${spot(p.neighbor)}${spot(p.center)}${spot(p.neighbor)}</div>
    <p>${p.text} Соседи могут располагаться с любых сторон, кроме диагоналей.</p>
    <h3>На поле сейчас — ${planPoints(v.board, id)} ПО</h3>
    <p>Если Рубен умрёт, очки за план получат только успевшие выйти.</p>
    ${p.variant ? '<small>✳ Авторский вариант узора</small>' : ''}`
}

export function picture(t: Tile) {
  return tileArt(t.id === 'track' ? 'back' : t.kind, Object.keys(tiles).indexOf(t.id))
}
export function points(t: Tile) {
  const variable = t.bonus || t.control || t.id === 'snacks' || t.transport
  return (t.points ? String(t.points) : '') + (variable ? '★' : '')
}
export function face(t: Tile) {
  return `<span class="tag">${symbols[t.color]} ${kinds[t.kind]}</span>
    ${points(t) ? `<b class="pts">${points(t)}</b>` : ''}
    <span class="drawing">${picture(t)}</span><strong>${t.name}${variant(t.variant)}</strong>`
}

export function tileInfo(t: Tile, v?: View, cell?: string) {
  const placed = v && cell && v.board[cell]
  const people = v?.players.filter(p => p.pos === cell).map(p => p.name) ?? []
  const bugs = v?.diseases.filter(b => b.pos === cell).map(b => reactions[b.id]!) ?? []
  return `<div class="inspect"><div class="sample ${t.color}">${face(t)}</div>
    <div><p>${t.text}</p>${t.points ? `<p>За постройку — ${t.points} ПО.</p>` : ''}
      ${placed && placed.owner !== undefined ? `<p>Контроль у игрока ${v.players[placed.owner]!.name}.</p>` : ''}
      ${t.variant ? '<small>✳ Авторский вариант</small>' : ''}</div></div>
    ${people.length ? `<p>На квадрате — ${people.join(', ')}.</p>` : ''}
    ${bugs.map(b => `<p><b>${b.name}${variant(b.variant)}</b> · ${b.text} Награда — ${prize(b)}.</p>`).join('')}`
}
export const cellTitle = (v: View, c: string) => tileAt(v.board, c)?.name ?? 'Свободная клетка'
export const prize = (r: {points:number;draw:number}) => `${r.points} ПО${r.draw ? ' и добор ' + r.draw : ''}`
export function finished(v: View, training?: { text: string; resume: boolean }, online = false) {
  const r = v.result!
  const reason = { tiles: 'Квадраты закончились. Рубен выжил!', escaped: 'Все герои выбрались из парка.',
    heart: 'Два последних круга закончились. Сердце Рубена остановилось.', secondHeart: 'Второй инфаркт. Сердце Рубена остановилось.' }
  return `<div class="final"><div class="winners">${r.winners.map(i => avatar(v.players[i]!.hero)).join('')}</div>
    <h2>${r.winners.length > 1 ? 'Общая победа' : 'Победитель'} · ${r.winners.map(i => v.players[i]!.name).join(', ')}</h2>
    <p>${reason[r.reason]}</p>
    <table><thead><tr><th>Герой</th><th>ПО</th><th>Контроль</th><th>${v.advanced ? 'План' : 'Выход'}</th><th>Всего</th></tr></thead>
    <tbody>${[...r.scores].sort((a,b) => b.total - a.total).map(s =>
      `<tr class="${r.winners.includes(s.seat) ? 'won' : ''}"><th>${short(v.players[s.seat]!.hero)}</th><td>${s.points}</td><td>${s.control}</td>
      <td>${v.advanced ? s.plan : s.exit}</td><td><b>${s.total}</b></td></tr>`).join('')}</tbody></table>
    ${training ? `<p>${training.text}</p>` : `<p class="note">При равенстве очков выигрывает тот, у кого меньше маркеров на поле, затем — больше квадратов на руке.</p>`}
    ${r.scores.map(s => `<small>${short(v.players[s.seat]!.hero)} · на поле ${s.markers}, в руке ${s.hand}</small>`).join('')}
    ${training ? button('leave-lesson', training.resume ? 'Вернуться к партии' : 'Выбрать героев', 'primary', 'check') +
      button('lesson', 'Пройти ещё раз', 'btn', 'restart') :
      (online ? button('room', 'Комната', 'primary', 'users') : button('restart', 'Новая партия', 'primary', 'restart')) +
      button('close', 'Посмотреть парк', 'btn')}</div>`
}

export const about = `<p>В основе игры — русские правила «Рик и Морти. Анатомический парк» версии 1.1. Авторы настольной игры — Мэтт Гира и Кори Джонс. Это неофициальная адаптация для Deckforge.</p>
  <p>В буклете приведены лишь примеры карт. Знаком ✳ отмечены добавленные или частично придуманные квадраты, характеристики героев, реакции и планы. Их состав, частота и баланс могут отличаться от коробочного издания. Иллюстрации нарисованы для этой игры.</p>
  <p>При игре за одним экраном участники видят свои руки по очереди. В сетевой игре каждый видит свою руку на своём устройстве. Полная партия хранится у ведущего, поэтому играйте с теми, кому доверяете.</p>`

export const help = `<p>Наберите больше всех победных очков (ПО). Застраивайте парк, ставьте маркеры контроля и охотьтесь на болезни. В конце сравниваются и очки за контроль.</p>
  <h3>Игра по сети</h3>
  <p>Выберите число мест и назначьте героев компьютера. Оставьте хотя бы два места для людей. Нажмите «По сети», выберите своего героя и отправьте друзьям общую ссылку. Гости сами выберут героев. Начните партию, когда все будут готовы.</p>
  <p>Гость занимает первое свободное место за столом. До старта можно сменить героя, сохранив своё место. После старта выбор закрепится за игроком. Первый ход определяется броском.</p>
  <p>Оставьте вкладку открытой до конца партии. При обрыве связи вернитесь в ту же вкладку. Если вышли из комнаты после старта, откройте общую ссылку в этой же вкладке. Ведущий может скопировать её повторно в разделе «Комната».</p>
  <h3>Игра с компьютером</h3>
  <p>Под именем выбранного героя нажмите «Человек», чтобы передать его компьютеру. Оставьте себе хотя бы одного героя. Если играете в одиночку, ваша рука открывается автоматически.</p>
  <p>Компьютер видит только свои карты и общее поле. Задания на изображение реакции ему засчитываются автоматически. При игре за одним экраном во время его хода можно включить паузу или ускорить игру в четыре раза.</p>
  <h3>Как сделать ход</h3>
  <ol><li>Сбросьте с руки по квадрату за каждую болезнь на вашей клетке.</li>
  <li>Перейдите по соседним квадратам, останьтесь на месте, передвиньте болезни или сдвиньте квадрат. После сдвига откройте реакцию организма.</li>
  <li>Выберите одно действие. Стройте с руки, возьмите два квадрата, выстрелите в болезнь или выйдите через зелёный выход.</li>
  <li>Оставьте в руке до пяти квадратов. Отрезанные от входа герои вернутся к нему.</li></ol>
  <p>Нажмите на портрет, чтобы прочитать способность. Автоматический бонус можно отключить на текущий ход. Для Морти и Блума выбор появляется в момент применения.</p>
  <h3>Строительство и транспорт</h3>
  <p>Нажмите на квадрат в руке, затем на подсвеченное место рядом с героем. Для дополнительной награды сначала выберите фокус-группу. Требования обоих квадратов должны выполняться одновременно. Соседство считается только по стороне.</p>
  <p>Выход и транспорт можно поставить у любого квадрата парка. Войти на транспорт во время обычного движения можно бесплатно. Продлите линию в направлении, где поместится больше всего закрытых квадратов.</p>
  <h3>Бой и реакции</h3><p>До болезни должен быть путь в пределах дальности. Хотя бы одна шестёрка уничтожает болезнь. При промахе 3, 4 и 5 позволяют её оттолкнуть. Затем откройте реакцию. Изобразите её, не произнося названия, или потеряйте 1 ПО. Болезни изображать не нужно.</p>
  <h3>Как закончится партия</h3>
  <p>После первого инфаркта у каждого остаётся два полных хода. Второй завершает игру сразу. Если вышли все игроки или стопка квадратов иссякла дважды, Рубен выживает.</p>
  <p>В базовом режиме выход даёт 3 ПО. В продвинутом каждый выполненный узор секретного плана приносит 2 ПО, если вы вышли или Рубен выжил.</p>
  <details><summary>Об этой адаптации и значке ✳</summary>${about}</details>`
