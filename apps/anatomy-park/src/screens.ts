import type { Action } from '@deckforge/engine'
import { cards, starters, type Hero, type Offer, type ParkPlayer, type ParkState, type ParkView } from './park-model.js'
import { crew, heroes, icon, portrait, titleArt, type Icon } from './graphics.js'
import { scene } from './scene.js'
import { cardArt } from './card-art.js'

export type Command = Action<ParkState>
export const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
export const target = (a: Command) => 'optionId' in a ? a.optionId : 'targetId' in a ? a.targetId : 'cardId' in a ? a.cardId : ''
const def = (c: Offer) => cards[c.definitionId]!
const art = (id: string) => `<span class="art">${cardArt(id)}</span>`
const stat = (id: Icon, n: string | number) => `<span class="stat">${icon(id)}${n}</span>`
const heroStyle = (id: Hero) => `style="--tone:${crew[id].color}"`
const hpBar = (hp: number, max: number) => `<span class="health">${stat('heart', hp + '/' + max)}<span class="bar"><i style="width:${100 * hp / max}%"></i></span></span>`
const action = (kind: Command['kind'], id = '') => `data-action="${kind}" data-target="${escape(id)}"`
const ui = (what: string, text: string, glyph: Icon, compact = false) =>
  `<button data-ui="${what}" title="${text}" aria-label="${text}">${icon(glyph)}${compact ? '' : '<span>' + text + '</span>'}</button>`

export function header(sound: boolean, v?: ParkView) {
  return `<div class="top">
    <div class="brand">${icon('cards')}<span>Deckforge</span></div>
    ${v ? `<b class="progress">Круг ${v.round}<small> / 18</small><span>Ход ${v.turn.number}</span></b>` : ''}
    <nav>${ui('sound', sound ? 'Выключить звук' : 'Включить звук', sound ? 'sound' : 'mute', true)}
    ${v ? ui('log', 'Журнал', 'history') : ''}
    ${ui('rules', 'Как играть', 'book')}
    ${v ? ui('menu', 'Новая игра', 'restart') : ''}</nav></div>`
}

export function selection(chosen: Hero[], resume: boolean) {
  return `<section class="lobby">
    <div class="splash">
      <div class="landscape">${scene()}</div>
      <div class="intro"><h1>${titleArt}</h1>
        <p>Прорвитесь сквозь полчища паразитов и&nbsp;уничтожьте ядро парка за&nbsp;18&nbsp;кругов.</p>
      </div>
    </div>
    <div class="section-title"><h2>Соберите команду</h2><span>${icon('users')}1–4 игрока</span></div>
    <div class="crew">
      ${heroes.map(id => {
        const h = crew[id], [x, y, z] = starters[id]
        return `<button class="hero" data-hero="${id}" aria-pressed="${chosen.includes(id)}" ${heroStyle(id)}>
          <span class="picture">${portrait(id)}<i class="tick">${icon('check')}${icon('plus')}</i></span>
          <span class="bio"><strong>${h.name}</strong><b>${h.power}</b><span>${h.text}</span></span>
          <span class="kit" aria-label="Начальная колода" title="Карты атаки, образцов и лечения">${stat('attack', x)}${stat('samples', y)}${stat('heal', z)}</span>
        </button>`
      }).join('')}
    </div>
    <div class="start">
      ${resume ? '<button data-ui="resume" class="secondary">Вернуться к партии</button>' : ''}
      <button class="primary" data-ui="start" ${chosen.length ? '' : 'disabled'}>Начать игру ${icon('arrow')}</button>
    </div></section>`
}

const bonuses: Record<string, [Icon, number][]> = {
  'ap-swipe': [['attack', 1]], 'ap-vial': [['samples', 1]], 'ap-bandage': [['heal', 1]],
  'ap-serum': [['heal', 2]], 'ap-armor': [['attack', 1], ['heal', 1]], 'ap-laser': [['attack', 2]],
  'ap-gadget': [['attack', 1], ['samples', 1]], 'ap-intern': [['cards', 1], ['token', 1]],
}

const short: Record<string, string> = {
  'ap-swipe': 'Скальпель', 'ap-armor': 'Костюм', 'ap-laser': 'Резак', 'ap-gadget': 'Гаджет', 'ap-organ': 'Орган',
}
function cardName(id: string) {
  const name = cards[id]!.name
  return short[id] ? `<span class="full-name">${name}</span><span class="compact-name">${short[id]}</span>` : name
}

function playingCard(c: Offer, attrs: string, market = false) {
  const d = def(c)
  const loot = bonuses[d.id]
  const bonus = loot ? loot.map(([kind, n]) => stat(kind, '+' + n)).join('') : stat('attack', 'Цена')
  return `<button class="card ${d.id.slice(3)}" ${attrs} title="${escape(d.text)}" aria-label="${d.name}. ${escape(d.text)}">
    ${market ? `<span class="price">${stat('samples', d.data.cost!)}</span>` : ''}
    ${art(d.id)}<strong>${cardName(d.id)}</strong><span class="bonuses">${bonus}</span>
  </button>`
}

function enemy(c: Offer, canHit: boolean) {
  const d = def(c), sector = d.tags.includes('sector'), core = d.id === 'ap-core'
  const hp = d.data.health! - c.damage
  const label = (canHit ? 'Атаковать · ' : '') + d.name + ', здоровье ' + hp
  return `<button class="target ${sector ? 'location' : 'enemy'} ${d.id.slice(3)}"
    ${canHit ? action('attack', c.id) : 'data-card="' + d.id + '"'} title="${escape(d.text)}" aria-label="${label}">
    ${sector ? `<span class="land">${scene(core)}</span><span class="chapter">Сектор ${core ? '2' : '1'} / 2</span>`
      : art(d.id) + stat('attack', d.data.attack!)}
    <strong>${cardName(d.id)}</strong>${hpBar(hp, d.data.health!)}
    ${canHit ? '<i class="aim">' + icon('attack') + '</i>' : ''}
  </button>`
}

function party(v: ParkView, p: ParkPlayer, has: (k: Command['kind'], id?: string) => boolean) {
  const hero = crew[p.heroId]
  const power = (kind: 'useHero' | 'useGun' | 'spendSample', title: string, info: string, symbol: string) =>
    `<button class="power" ${has(kind) ? action(kind) : 'disabled'}>${symbol}
      <span><strong>${title}</strong><small>${info}</small></span>${has(kind) ? icon('arrow') : ''}</button>`
  return `<aside>
    <div class="members"><h2>Команда</h2><div class="team">
      ${v.players.map(q => `<div class="member ${q.id === p.id ? 'current' : ''}" ${heroStyle(q.heroId)}>
        <button data-member="${escape(q.id)}" aria-label="${crew[q.heroId].name} · Карты героя">
          ${portrait(q.heroId)}<span><strong>${crew[q.heroId].name}</strong>
          ${q.resources.health ? hpBar(q.resources.health, 10) : '<small>Оглушение</small>'}</span>
        </button>
        ${has('heal', q.id) ? `<button class="aid" ${action('heal', q.id)} aria-label="Лечить · ${crew[q.heroId].name}">${icon('heal')}</button>` : ''}
      </div>`).join('')}
    </div></div>
    <div class="powers"><h2>Способности</h2>
      ${power('useHero', hero.power, p.heroId === 'beth' ? 'Пассивно · +1 здоровье' : v.counters.heroUsed ? 'Уже применено' : hero.text, icon('bolt'))}
      ${power('useGun', 'Портальная пушка', v.counters.gunUsed ? 'Уже применено' : 'Доберите одну карту', art('portal-gun'))}
      ${power('spendSample', 'Жетоны · ' + p.samplesHeld, 'За 1 жетон +1 к атаке', icon('token'))}
    </div>
    <div class="events"><h2>Осложнения</h2>
      ${v.zones.events.map(c => `<button data-card="${c.definitionId}">${art(c.definitionId)}${def(c).name}${icon('info')}</button>`).join('') || '<small>Нет открытых карт</small>'}
    </div>
  </aside>`
}

export function board(v: ParkView, moves: readonly Command[]) {
  const p = v.players.find(q => q.id === v.turn.playerIds[0])!
  const has = (k: Command['kind'], id = '') => moves.some(a => a.kind === k && target(a) === id)
  const { sector, market, parasites, remaining } = v.zones
  const { attack, samples, heal } = p.resources
  const choice = v.decision?.status === 'choose' ? v.decision : null
  const ready = has('endTurn')
  const hint = choice ? 'Отказ системы · выберите карту для сброса'
    : attack ? 'Нажмите на сектор или паразита, чтобы ударить'
    : p.hand.length ? 'Выберите карту в руке'
    : has('useGun') ? 'Портальная пушка даёт ещё одну карту'
    : has('useHero') ? 'Можно применить способность героя'
    : moves.some(a => a.kind === 'heal') ? 'Вылечите героя кнопкой «+»'
    : moves.some(a => a.kind === 'buy') ? 'Выберите покупку на рынке'
    : has('spendSample') ? 'Можно обменять жетон на атаку' : 'Завершите ход'
  return `<div class="board">
    ${party(v, p, has)}
    <div class="field">
      <section class="combat">
        ${sector ? enemy(sector, has('attack', sector.id)) : '<div class="cleared">Сектор закрыт</div>'}
        <div class="foes">
          <div class="row"><h2>Паразиты</h2><small>${parasites.length} / 3</small></div>
          <div class="foe-cards">${Array.from({ length: 3 }, (_, i) => {
            const c = parasites[i]
            return c ? enemy(c, has('attack', c.id)) : '<div class="empty">' + icon('plus') + '</div>'
          }).join('')}</div>
        </div>
      </section>
      <section class="market"><div class="row"><h2>Рынок</h2><small>В колоде · ${remaining.market}</small></div>
        <div class="shelf">${market.map(c => c ? playingCard(c, has('buy', c.id) ? action('buy', c.id) : 'data-card="' + c.definitionId + '"', true)
          : '<div class="empty">' + icon('stack') + '</div>').join('')}</div>
      </section>
      <section class="desk ${choice ? 'choosing' : ''}" ${heroStyle(p.heroId)}>
        <div class="turn">
          <h2>${v.outcome ? 'Итог партии' : 'Ход · ' + crew[p.heroId].name}</h2>
          <div class="wallet">
            <span title="Атака">${stat('attack', attack)}<small>Атака</small></span>
            <span title="Образцы">${stat('samples', samples)}<small>Образцы</small></span>
            <span title="Лечение">${stat('heal', heal)}<small>Лечение</small></span>
          </div>
          ${v.outcome ? '<button class="primary" data-ui="outcome">Результат</button>'
            : ready ? `<button class="primary" ${action('endTurn')}>Завершить ход ${icon('arrow')}</button>` : ''}
        </div>
        <div class="row hint"><span role="status">${v.outcome ? 'Партия завершена' : hint}</span>
        ${ready && p.hand.length > 1 ? '<button data-ui="all">Сыграть все</button>' : ''}</div>
        <div class="tableau">
          <button class="pile" data-member="${escape(p.id)}" title="Карты героя">${art('deck')}<span>Колода · ${p.deckSize}</span></button>
          <div class="hand">${p.hand.map((c, i) => {
            const opt = choice?.options[i]
            return playingCard(c, opt ? action('choose', opt.id) : has('playCard', c.id) ? action('playCard', c.id) : 'disabled')
          }).join('') || (p.play.length
            ? `<button class="spent" data-member="${escape(p.id)}" aria-label="Сыгранные карты">${p.play.map(c => art(c.definitionId)).join('')}</button>`
            : '<span class="blank">Рука пуста</span>')}</div>
          <button class="pile bin" data-member="${escape(p.id)}" title="Сброс и сыгранные карты">
            ${p.discard.length ? art(p.discard.at(-1)!.definitionId) : icon('stack')}<span>Сброс · ${p.discard.length}</span></button>
        </div>
        <button class="played" data-member="${escape(p.id)}">В игре · ${p.play.length} ${icon('info')}</button>
      </section>
    </div></div>`
}

export const rules = `
  <p>В одиночку или вместе за одним экраном пройдите «Вход в парк» и уничтожьте «Ядро аттракциона» за 18 кругов. Каждый герой ходит один раз за круг.</p>
  <h3>1. Переживите угрозы</h3>
  <p>В начале хода срабатывают осложнения и атакуют паразиты. При «Отказе системы» выберите карту для сброса. Единственная карта сбрасывается сама, а при пустой руке герой получает 2 урона.</p>
  <h3>2. Разыграйте карты</h3>
  <p>Нажимайте карты в руке по одной или сыграйте все сразу. Активную способность героя и пушку можно использовать по разу за ход. Бет лечится автоматически.</p>
  <p>${icon('attack')} <b>Атака.</b> Одно нажатие по сектору или паразиту наносит 1 урон. Ударить сектор можно в любой момент. За клеща получите жетон, за одержимый орган — 2 образца. Побеждённого паразита сменит новый.</p>
  <p>${icon('samples')} <b>Образцы.</b> Нажмите доступную карту рынка для покупки. Она попадёт в сброс, а затем вернётся в колоду при перемешивании.</p>
  <p>${icon('heal')} <b>Лечение.</b> Нажмите «+» у героя, чтобы вернуть 1 здоровье. У оглушённого героя 0 здоровья, он восстановится в начале своего хода.</p>
  <p>${icon('token')} <b>Жетоны.</b> В общем запасе 8 жетонов. Каждый можно вернуть в запас за 1 атаку. Неиспользованные жетоны остаются у героя.</p>
  <h3>3. Передайте ход</h3>
  <p>Оставшиеся атака, образцы и лечение пропадут. Рука и сыгранные карты уйдут в сброс, кроме «Стажёра». Герой доберёт пять карт. Чтобы посмотреть его карты, нажмите на портрет.</p>
  <h3>Как победить</h3>
  <p>Четвёртый паразит захватывает сектор. Даже если потерян «Вход», ещё можно спасти парк. В «Ядре» каждый ход приносит 1 урон и два осложнения. Команда проиграет, если паразиты захватят «Ядро», все герои будут оглушены или время истечёт.</p>`

export function contents(p: ParkPlayer) {
  return `<p>${crew[p.heroId].power} · ${crew[p.heroId].text}. В колоде осталось карт — ${p.deckSize}. Жетонов — ${p.samplesHeld}.</p>` +
    ([['Рука', p.hand], ['В игре', p.play], ['Сброс', p.discard]] as const).map(([name, list]) =>
      `<h3>${name} · ${list.length}</h3>` + list.map(c => `<div class="entry">${art(c.definitionId)}<span><b>${def(c).name}</b><br>${def(c).text}</span></div>`).join('')).join('')
}

export function details(id: string) {
  const d = cards[id]!
  return `<div class="detail">${d.tags.includes('sector') ? scene(id === 'ap-core') : art(id)}</div><p>${d.text}</p>` +
    (d.data.cost ? `<p>Для покупки нужно образцов — ${d.data.cost}. Карта отправится в ваш сброс.</p>` : '')
}
