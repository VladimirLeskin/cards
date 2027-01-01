import { docks, rounds, sectors, names, tokens, type Token, type View, type Move } from './model.js'
import { colors, icon, ship, island, die, compass, money, type Symbol } from './art.js'

export const esc = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
export const btn = (id: string, label: string, symbol?: Symbol, style = 'secondary', disabled = false) =>
  `<button type="button" class="btn ${style}" data-ui="${id}" ${disabled ? 'disabled' : ''}>${symbol ? icon(symbol) : ''}${label}</button>`
export const tool = (id: string, label: string, symbol: Symbol) =>
  `<button class="tool" data-ui="${id}" title="${label}" aria-label="${label}">${icon(symbol)}</button>`
const numbers = (n: number) => n + (n < 5 ? ' игрока' : ' игроков')
export const countPicker = (count: number) => `<div class="size" role="group" aria-label="Мест за столом">
  <span>Игроки</span>${[2, 3, 4, 5, 6].map((n) => `<button type="button" data-count="${n}" aria-pressed="${n === count}" aria-label="${numbers(n)}">${n}</button>`).join('')}
  </div>`
export const brand = `<div class="brand"><i></i>${icon('anchor')} Deckforge<i></i></div>`

export function home(count: number, resume?: View) {
  return `<section class="landing">
    <article class="ticket main-ticket">
      ${brand}
      <h1>Вольная<span>Гавань</span></h1>
      <p class="pitch">Покупайте причалы, торгуйтесь за лучшие места и зарабатывайте на аренде.</p>
      ${resume ? btn('resume', `Продолжить · раунд ${resume.round}`, 'play', 'primary') : ''}
      ${countPicker(count)}
      ${btn('solo', 'Играть с ботами', 'wheel', resume ? 'secondary' : 'primary')}
      ${btn('online', 'Играть по сети', 'globe')}
      ${btn('rules', 'Как играть', 'book', 'link')}
    </article>
  </section>`
}

export function fleet(current: Token | null, used: readonly (string | null)[] = [], blocked = false) {
  return `<div class="fleet" role="group" aria-label="Выберите корабль">${tokens
    .map((t) => {
      const busy = t !== current && used.includes(t)
      return `<button type="button" data-token="${t}" aria-pressed="${t === current}" ${busy || blocked ? 'disabled' : ''}>
      ${ship(t)}<span>${names[t]}</span>${busy ? '<small>Занят</small>' : ''}</button>`
    })
    .join('')}</div>`
}

export function setup(count: number, token: Token, online: boolean) {
  return `${countPicker(count)}<h3>Ваш корабль</h3>${fleet(token)}
    <p>${online ? 'Одна ссылка для всех гостей. Каждый выберет свой корабль.' : 'Вы ходите первым. За остальных капитанов играет компьютер.'}</p>
    ${btn(online ? 'host' : 'begin', online ? 'Создать комнату' : 'Начать партию', online ? 'globe' : 'play', 'primary')}
    ${online ? btn('join', 'Войти по ссылке', 'arrow', 'link') : ''}`
}
export const join = `<form><label for="invitation">Приглашение от ведущего</label>
  <input id="invitation" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="2048" placeholder="Ссылка или код комнаты" required>
  <p class="error" hidden>Проверьте ссылку или код комнаты.</p>
  <button class="btn primary" type="submit">${icon('globe')}Присоединиться</button></form>`

export const guide = `<div class="guide">
  <p><b>Соберите самый большой капитал за ${rounds} раундов.</b> Каждый начинает с 24 монет и ходит один раз за раунд. В игре от двух до шести капитанов.</p>
  <h3>Курс и выручка</h3>
  <p>Бросьте два кубика. Выберите один и пройдите столько причалов по порядку номеров. После 12-го снова идёт 1-й. При дубле курс один. По прибытии получите выручку за груз.</p>
  <h3>Недвижимость</h3>
  <p>Свободный причал можно купить по указанной цене или выставить на торги. На чужом заплатите владельцу аренду в пределах своих средств. На своём можно вложить 5 монет в улучшение. Это добавит 3 к аренде и 6 к стоимости. Каждый причал улучшается один раз.</p>
  <h3>Закрытые торги</h3>
  <p>Все, включая инициатора, выбирают ставку или пас. Ставки от 3 до 24 монет с шагом 3. После последнего ответа всем видны победитель и цена сделки. Платит только победитель. При равных ставках преимущество у инициатора, затем по порядку хода. Если все пасуют, причал остаётся свободным.</p>
  <h3>Итог</h3>
  <p>Сложите деньги и полную стоимость причалов с улучшениями. За каждые три причала одной отрасли получите ещё 8 монет. При равном лучшем результате победители делят первое место. Если равны все, это ничья.</p>
  <p>Нажмите на любой причал, чтобы увидеть доходы, отрасль и владельца. Нажмите на капитана, чтобы увидеть его имущество и доходы.</p>
  </div>`

const geometry = [
  [15, 16],
  [38, 11],
  [62, 11],
  [85, 16],
  [89, 39],
  [89, 63],
  [85, 84],
  [62, 89],
  [38, 89],
  [15, 84],
  [11, 63],
  [11, 39],
]
const ribbon = ['#197f8a', '#c15b2b', '#355677', '#855699']
const ownerOf = (v: View, index: number) => v.players.find((p) => p.id === v.properties[index]!.ownerId)
export const rent = (v: View, index: number) => docks[index]!.rent + (v.properties[index]!.upgraded ? 3 : 0)

function port(v: View, index: number) {
  const d = docks[index]!,
    [x, y] = geometry[index]!
  const owner = ownerOf(v, index)
  const aboard = v.players.filter((p) => p.position === index)
  const route = v.moves.some((m) => m.kind === 'sail' && m.dock === index)
  const improved = v.properties[index]!.upgraded
  const onSite = v.players.find((p) => p.id === v.activeId)!.position === index
  const boats = aboard
    .map((p) => `<span data-boat="${p.token}" title="${names[p.token]}">${ship(p.token)}</span>`)
    .join('')
  return `<button data-dock="${index}" class="port${route ? ' route' : ''}${onSite ? ' current' : ''}" style="--x:${x}%;--y:${y}%;--sector:${ribbon[d.sector]};--owner:${owner ? colors[owner.token] : 'transparent'}">
    <span class="land">${island(index)}
      ${owner ? `<span class="flag" title="${names[owner.token]}">${icon('flag')}${improved ? '+' : ''}</span>` : ''}
      ${boats ? `<span class="boats">${boats}</span>` : ''}
    </span>
    <span class="tag"><b>${index + 1}</b><span>${d.name}</span></span>
    <span class="port-value">${owner ? `${names[owner.token]} · ${money(rent(v, index))}` : money(d.price)}</span>
  </button>`
}

function moveButton(move: Move, label: string, iconId?: Symbol, style = 'primary') {
  return `<button class="btn ${style}" data-move="${esc(move.id)}" data-kind="${move.kind}">${iconId ? icon(iconId) : ''}${label}</button>`
}
export function details(v: View, i: number, canAct: boolean) {
  const d = docks[i]!,
    property = v.properties[i]!,
    owner = ownerOf(v, i)
  const sail = canAct && v.moves.find((m) => m.kind === 'sail' && m.dock === i)
  const holdings = docks
    .map((port, index) => ({ port, index }))
    .filter(({ port }) => port.sector === d.sector)
  return `<div class="property">${island(i)}
    <p class="overline" style="color:${ribbon[d.sector]}">${sectors[d.sector]}</p>
    <p>${owner ? 'Владелец · ' + names[owner.token] + (property.upgraded ? ' · Улучшен' : '') : 'Свободный причал'}</p>
    <div class="totals"><span>Стоимость${money(d.price + (property.upgraded ? 6 : 0))}</span><span>Выручка${money(d.income)}</span><span>Аренда${money(rent(v, i))}</span></div>
    <h3>Причалы отрасли</h3>
    ${holdings
      .map(({ port, index }) => {
        const who = ownerOf(v, index)
        return `<div class="listing">${port.name}<b>${who ? names[who.token] : 'Свободен'}</b></div>`
      })
      .join('')}
    ${sail ? moveButton(sail, 'Выбрать этот курс', 'arrow') : ''}
  </div>`
}

function choices(v: View, waiting: string) {
  const active = v.players.find((p) => p.id === v.activeId)!
  const d = docks[active.position]!
  if (v.outcome) return `<h2>Партия окончена</h2>${btn('results', 'Итоги', 'flag', 'primary')}`
  if (waiting) return `<h2>${esc(waiting)}</h2>`
  const auction = v.phase === 'auction'
  if (!v.moves.length)
    return auction
      ? `<p class="overline">Закрытые торги</p><h2>Ставка принята</h2><p>Ждём остальные ставки</p>`
      : `<p class="overline">Ход соперника</p><h2>${names[active.token]}</h2><p>${v.phase === 'roll' ? 'Готовится к броску' : v.phase === 'sail' ? 'Выбирает курс' : d.name}</p>`
  if (auction)
    return `<p class="overline">Закрытые торги · Цена ${d.price}</p><h2>${d.name}</h2><p>Ваша ставка</p>
    <div class="bids">${v.moves.map((m) => moveButton(m, m.bid ? money(m.bid) : 'Пас', undefined, 'stake')).join('')}</div>`
  if (v.phase === 'roll')
    return `<p class="overline">Ваш ход</p><h2>Выберите курс</h2>
    <p>Бросьте кубики и решите, куда плыть.</p>${moveButton(v.moves[0]!, 'Бросить кубики', 'dice')}`
  if (v.phase === 'sail')
    return `<div class="dice">${v.dice.map(die).join('')}</div><h2>Куда плывём?</h2>
    <div class="routes">${v.moves
      .map((m) => {
        const i = m.dock!,
          owner = ownerOf(v, i),
          income = docks[i]!.income
        const toll = owner && owner.id !== v.viewerId ? Math.min(rent(v, i), active.cash + income) : 0
        return moveButton(
          m,
          `<span>${i + 1}. ${docks[i]!.name}<small>+${income} за груз${toll ? ' · −' + toll + ' аренда' : owner ? ' · Ваш' : ` · Цена ${docks[i]!.price}`}</small></span>`,
          'arrow',
          'route-btn',
        )
      })
      .join('')}</div>`
  return `<p class="overline">${v.phase === 'purchase' ? 'Свободный причал' : 'Ваш причал'}</p>
    <h2>${d.name}</h2><p>${v.phase === 'purchase' ? `Аренда ${money(d.rent)} · ${sectors[d.sector]}` : 'Аренда +3 · Стоимость +6'}</p>
    <div class="actions">${v.moves
      .map((m) =>
        m.kind === 'buy'
          ? moveButton(m, 'Купить за ' + money(d.price), 'key')
          : m.kind === 'upgrade'
            ? moveButton(m, 'Улучшить за ' + money(5), 'plus')
            : m.kind === 'auction'
              ? moveButton(m, 'Открыть торги', 'gavel', 'secondary')
              : moveButton(m, 'Пропустить', undefined, 'secondary'),
      )
      .join('')}</div>`
}

function roster(v: View) {
  return v.players
    .map(
      (
        p,
      ) => `<button data-account="${p.token}" class="merchant${p.id === v.activeId ? ' active' : ''}" style="--ink:${colors[p.token]}">
    ${ship(p.token)}<strong>${names[p.token]}${p.id === v.viewerId ? ' <small>вы</small>' : ''}</strong>
    ${money(p.cash)}<b>${p.capital}</b></button>`,
    )
    .join('')
}

export function table(v: View, online: boolean, waiting: string) {
  const me = v.players.find((p) => p.id === v.viewerId)!
  return `<section class="game">
    <header class="top">
      ${tool('exit', 'Выйти', 'back')}<strong>Вольная гавань</strong>
      <span class="round">Раунд ${v.round} <small>/ ${rounds}</small></span>
      <div class="purse">${ship(me.token)}<span>${names[me.token]}</span> ${money(me.cash)}</div>
      ${online ? tool('room', 'Комната', 'globe') : ''}${tool('log', 'Судовой журнал', 'log')}${tool('rules', 'Как играть', 'book')}
    </header>
    <div class="workspace">
      <div class="sea">
        ${compass}
        <svg class="course" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <polygon points="${geometry.map(([x, y]) => x + ',' + y).join(' ')}" fill="none" stroke="#fff4b1" stroke-dasharray=".5 1.15" stroke-width=".34" />
        </svg>
        <div class="ports">${docks.map((_, i) => port(v, i)).join('')}</div>
        <div class="orders" aria-live="polite">${choices(v, waiting)}</div>
      </div>
      <aside class="ledger">
        <h2>Капитаны</h2>
        <div class="columns"><span>Корабль</span><span>Кошелёк</span><span>Капитал</span></div>
        <div class="roster">${roster(v)}</div>
        <button data-ui="log" class="receipt" aria-live="polite"></button>
        <button class="journal" data-ui="log"><strong>Судовой журнал ${icon('arrow')}</strong>
          ${
            v.log.length
              ? v.log
                  .slice(-3)
                  .reverse()
                  .map((line) => `<span>${esc(line)}</span>`)
                  .join('')
              : '<span>Корабли в гавани. Пора выбрать первый курс.</span>'
          }
        </button>
      </aside>
    </div>
  </section>`
}

export function standings(v: View) {
  const sorted = [...v.players].sort((a, b) => b.capital - a.capital)
  const winners = sorted.filter((p) => p.capital === sorted[0]!.capital)
  const result =
    winners.length === sorted.length
      ? 'Ничья'
      : winners.length > 1
        ? 'Делят первое место · ' + winners.map((p) => names[p.token]).join(', ')
        : sorted[0]!.id === v.viewerId
          ? 'Вы победили!'
          : 'Победитель · ' + names[sorted[0]!.token]
  return `<h3>${result}</h3>${sorted.map((p) => `<div class="listing">${ship(p.token)}<span>${names[p.token]}</span>${money(p.capital)}</div>`).join('')}`
}

export function account(v: View, token: Token) {
  const p = v.players.find((p) => p.token === token)!
  const owned = docks.flatMap((d, i) =>
    v.properties[i]!.ownerId === p.id
      ? [{ ...d, index: i, value: d.price + (v.properties[i]!.upgraded ? 6 : 0) }]
      : [],
  )
  const value = owned.reduce((total, d) => total + d.value, 0)
  const bonus = p.capital - p.cash - value
  return `<div class="account">
    <div class="totals"><span>Кошелёк${money(p.cash)}</span><span>Причалы${money(value)}</span><span>Бонус${money(bonus)}</span></div>
    <div class="listing">Капитал ${money(p.capital)}</div>
    ${owned.length ? owned.map((d) => `<div class="listing"><span>${d.name}${v.properties[d.index]!.upgraded ? ' ★' : ''}</span><b>Аренда ${money(rent(v, d.index))}</b></div>`).join('') : '<p class="empty">Своих причалов пока нет.</p>'}
  </div>`
}
