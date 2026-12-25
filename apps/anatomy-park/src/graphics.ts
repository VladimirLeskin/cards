import type { Hero } from './park-model.js'

export const crew = {
  rick: { name: 'Рик', color: '#46e5da', power: 'Импровизация', text: '+1 к атаке и +1 образец' },
  morty: { name: 'Морти', color: '#ffcb57', power: 'Нервы', text: 'Доберите одну карту' },
  summer: { name: 'Саммер', color: '#ff7d8b', power: 'Вскрытие', text: 'Изгоните верхнюю карту рынка. Цена даёт атаку' },
  beth: { name: 'Бет', color: '#c49bff', power: 'Хирургия', text: '+1 здоровье в начале хода' },
} as const
export const heroes = Object.keys(crew) as Hero[]

const icons = {
  cards: '<path d="M5 18 2 6l12-3 1 4M8 8h13v14H8z"/><path fill="currentColor" stroke="none" d="m14.5 10 3.5 5-3.5 5-3.5-5z"/>',
  book: '<path d="M12 6Q8 2 2 4v15q6-2 10 2 4-4 10-2V4Q16 2 12 6v15"/>',
  sound: '<path d="M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8M19 4q7 8 0 16"/>',
  mute: '<path d="M3 9h4l5-5v16l-5-5H3zM16 9l6 6m0-6-6 6"/>',
  users: '<circle cx="9" cy="8" r="4"/><path d="M2 20v-1a7 6 0 0 1 14 0v1M16 4q6 4 0 8m2 2q4 1 4 6"/>',
  arrow: '<path d="M4 12h16m-7-7 7 7-7 7"/>',
  close: '<path d="M5 5l14 14M19 5 5 19"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  check: '<path stroke-width="3" d="m4 12 5 5L20 6"/>',
  restart: '<path d="M3 5v6h6M3 11a9 9 0 1 1 2 7"/>',
  history: '<path d="M3 5v6h6M3 11a9 9 0 1 1 2 7M12 7v5l3 2"/>',
  heart: '<path fill="currentColor" stroke="none" d="M12 22 3 13C-4 5 6-2 12 5 18-2 28 5 21 13Z"/><path stroke="#fff" opacity=".7" d="M5 8q0-2 2-2"/>',
  attack: '<path fill="currentColor" d="m8 13 9-10 5-1-1 5-10 9z"/><path stroke-width="2.7" d="m4 11 9 9M8 16l-5 5"/>',
  samples: '<path fill="currentColor" fill-opacity=".26" d="M14 4 3 16a3.6 3.6 0 0 0 5 5L20 10M13 3l8 8"/><path fill="currentColor" d="M9 10 3 16a3.6 3.6 0 0 0 5 5l7-7z"/>',
  heal: '<path fill="currentColor" d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>',
  token: '<path d="m12 2 9 5v10l-9 5-9-5V7z"/><path fill="currentColor" d="M12 7q-7 9 0 10 7-1 0-10Z"/>',
  bolt: '<path fill="currentColor" d="M14 2 4 14h7l-1 8 10-12h-7z"/>',
  stack: '<path d="M2 8 12 3l10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.5"/>',
}
export type Icon = keyof typeof icons
export const icon = (id: Icon) =>
  `<svg class="icon i-${id}" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icons[id]}</svg>`

// Original block lettering. Each glyph uses a 40 × 60 grid.
const glyphs: Record<string, string> = {
  'А': 'M0 60 8 0H32L40 60H25L24 48H16L15 60ZM17 36H23L20 11Z',
  'Н': 'M1 0H16V23H24V0H39V60H24V36H16V60H1Z',
  'Т': 'M0 0H40V14H28V60H12V14H0Z',
  'О': 'M1 8 9 0H31L39 8V52L31 60H9L1 52ZM16 13V47H24V13Z',
  'М': 'M0 0H14L20 21 26 0H40V60H27V31L20 51 13 31V60H0Z',
  'И': 'M1 0H15V29L25 0H39V60H25V31L15 60H1Z',
  'Й': 'M1 0H15V29L25 0H39V60H25V31L15 60H1ZM6-14H15V-10H25V-14H34V-8L29-4H11L6-8Z',
  'Ч': 'M1 0H16V25H24V0H39V60H24V38H9L1 30Z',
  'Е': 'M2 0H38V13H17V23H34V36H17V47H38V60H2Z',
  'С': 'M1 8 9 0H31L39 8V22H24V13H16V47H24V38H39V52L31 60H9L1 52Z',
  'К': 'M1 0H16V23H19L25 0H40L31 29 40 60H24L19 36H16V60H1Z',
  'П': 'M1 0H39V60H24V13H16V60H1Z',
  'Р': 'M1 0H31L39 8V31L32 39H16V60H1ZM16 12V27H24V12Z',
}
function word(s: string, color: string, shade: string) {
  const letters = Array.from(s, (c, i) => `<path transform="translate(${i * 43} 0)" d="${glyphs[c]}"/>`).join('')
  return `<g stroke-linejoin="round" fill-rule="evenodd">
    <g transform="translate(0 6)" fill="#080f21" stroke="#080f21" stroke-width="9">${letters}</g>
    <g fill="#080f21" stroke="#080f21" stroke-width="8">${letters}</g>
    <g transform="translate(0 3)" fill="${shade}">${letters}</g>
    <g fill="${color}">${letters}</g></g>`
}

export const titleArt = `<svg class="poster" viewBox="0 0 600 216" role="img" aria-label="Анатомический парк">
  <g transform="translate(27 37) skewX(-7) rotate(-2.2)">
    ${word('АНАТОМИЧЕСКИЙ', '#fff3d4', '#e7966a')}
    <g transform="translate(47 68) scale(2.64 1.65)">${word('ПАРК', '#caff52', '#53ba72')}</g>
    <g fill="#caff52" stroke="#0a1121" stroke-width="3" stroke-linejoin="round">
      <path d="m31 101-26-8 22 18zm-5 17-28 4 28 5zm2 16L7 151l26-8zm484-32 31-13-25 23zm6 16 32 2-32 9zm-4 16 23 16-28-8z"/>
    </g>
  </g>
</svg>`

// The team wears closed expedition suits. Visors and instruments identify the four roles.
export function portrait(hero: Hero) {
  const { color } = crew[hero]
  const ink = '#0c1628', glass = '#173549'
  const eyes = {
    rick: '<path d="m75 71 22 8-2 9q-13 6-17-2zm54 0-22 8 1 9q14 6 17-2z"/><path fill="none" stroke-width="3" stroke="currentColor" d="M94 97q7 4 15-2"/>',
    morty: '<ellipse cx="85" cy="80" rx="7" ry="11"/><ellipse cx="119" cy="80" rx="7" ry="11"/><ellipse cx="102" cy="97" rx="4" ry="5"/>',
    summer: '<path d="M68 74h68l-8 15h-17l-9-9-9 9H76Z"/><path stroke="#fff" stroke-width="2" d="m81 76-5 7m13-7-6 9m40-9-6 9"/><path stroke="currentColor" fill="none" stroke-width="3" d="M97 97q9 2 14-4"/>',
    beth: '<path fill="none" stroke="currentColor" stroke-width="6" d="M76 84q7-15 16 0M112 84q8-15 16 0"/><path d="M93 93h18q-8 16-18 0"/>',
  }
  const visor = {
    rick: '<path d="M65 39 45 14l26 11 7-19 17 19 12-18 9 25" fill="#d2fff5"/><path d="M130 44l20-28"/><circle cx="151" cy="14" r="7" fill="#b3ff4c"/>',
    morty: '<path d="M73 33Q59 7 82 12q-6-11 12-5l20 9 14-2-6 19" fill="#f2ae45"/><path d="m80 34 15-12 26 4" stroke="#fff7c0"/>',
    summer: '<path d="M124 37Q140-7 177 18q-14 3-10 19t-15 25q4-18-28-25" fill="#fa607e"/><path d="M142 24q12-10 21-4" stroke="#ffbf9d"/>',
    beth: '<path d="M76 37 70 13q30-15 60 0l-6 24" fill="#fff1d2"/><path d="M94 9h12v6h7v10h-7v7H94v-7h-7V15h7z" fill="#ff6379" stroke-width="2"/>',
  }
  const tool = {
    rick: '<path d="M14 127 26 99l5-29 12-3 4 30 12 26Z" fill="#a5efef"/><path d="M23 112q11-12 26-3l10 19-44 4z" fill="#bbff3a"/><path d="M27 71h18v8H27Z" fill="#58bfca"/><circle cx="31" cy="57" r="5" fill="#caff52"/><circle cx="44" cy="45" r="3" fill="#caff52"/>',
    morty: '<g transform="rotate(-27 37 105)"><path d="M23 83h30v46H23Z" fill="#84c2c6"/><path d="M30 90h16v16H30z" fill="#ffe472"/><circle cx="38" cy="114" r="4" fill="#ff6c7f"/><path d="M38 83V58M28 66q-8-7 0-14M48 66q8-7 0-14" fill="none"/></g>',
    summer: '<path d="m42 120-6-35-15-19q-4 20 9 27l6 28z" fill="#d3faff"/><path d="m36 102 6 19" stroke="#ffac94" stroke-width="7"/><path d="m32 47 3 10 9 4-9 2-5 10-2-10-10-5 10-2z" stroke-width="1.5" fill="#ffed97"/>',
    beth: '<g transform="rotate(-20 35 100)"><path d="M35 55v20M22 75h26v36H22zM30 111v13h10v-13" fill="#efdffa"/><path d="M23 88h24v20H23Z" fill="#4aebbf"/><path d="M20 111h30m-21 13h12M23 84h9m-9 9h9m-9 9h9"/></g>',
  }
  return `<svg class="portrait" viewBox="0 0 200 152" aria-hidden="true" stroke="${ink}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round" fill="${color}">
    <path d="M141 100h20q14 0 14 14v41h-45z" fill="#3c596a"/>
    <path d="M36 160q2-52 60-54 59-8 74 54" />
    <path d="M66 159v-36h69v36" fill="#e1eee0"/><path d="M77 134v22m46-22v22" stroke-width="10" stroke="#395263"/>
    <g transform="rotate(${({rick:-6,morty:6,summer:-8,beth:5})[hero]} 103 76)">
      ${visor[hero]}
      <path d="M50 72C50 9 152 6 154 73L147 101Q140 126 101 126 61 125 55 102Z" fill="#fff2d6"/>
      <path d="M53 67Q46 110 86 110L148 85Q151 124 102 125 59 125 53 99Z" fill="#81a8b1" stroke="none"/>
      <path d="M60 65Q100 43 144 64L149 82Q148 110 106 113 56 113 56 80Z" fill="${glass}"/>
      <path d="M58 78q26 20 86-9v16q-5 25-43 25T58 78Z" fill="#112639" stroke="none"/>
      <g stroke="none" color="${color}">${eyes[hero]}</g>
      <path d="M66 69q21-13 44-10M118 59l7 1" stroke="#a9eeff" opacity=".58" stroke-width="3"/>
      <path d="M45 73q8-9 15-3l2 21q-7 6-16 0ZM143 69q14-5 17 6v16q-8 9-16 4z"/>
      <path d="M150 76v12m-98-9v8" stroke-width="3" opacity=".55"/>
      <path d="M68 42q22-16 45-11l7 9q-25-3-52 9z" stroke="none"/>
      <path d="M68 107q32 16 65 0l-7 13q-27 13-50-1z" fill="#e2ece7"/>
      <path d="M89 118h21" stroke-width="3"/>
    </g>
    ${tool[hero]}
    <path d="M36 155q-23-9-14-26l9-10q10-6 13 3l7-3q10 3 6 12l-8 13 9 11" fill="#e9e9cf"/>
    <path d="m39 125-6 7m14-3-5 7" stroke-width="3"/>
    <circle cx="100" cy="147" r="10" fill="#2f5666"/><circle cx="100" cy="147" r="5" stroke="none"/>
    <path d="M142 131q8 0 13 7" stroke="#fff" stroke-width="5" opacity=".6"/>
  </svg>`
}
