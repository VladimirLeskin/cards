import type { Face } from './game.js'
import { court } from './court.js'

const suits = {
  hearts: 'M0 9C-2 6-10 1-10-4C-10-10-3-12 0-6C3-12 10-10 10-4C10 1 2 6 0 9Z',
  diamonds: 'M0-11 8 0 0 11-8 0Z',
  spades: 'M0-11C-2-7-10-3-10 2C-10 7-4 9-1 5Q-1 8-4 10H4Q1 8 1 5C4 9 10 7 10 2C10-3 2-7 0-11Z',
  clubs: 'M-3-2A5 5 0 1 1 3-2A5 5 0 1 1 1 5Q1 8 4 10H-4Q-1 8-1 5A5 5 0 1 1-3-2Z',
}
const suitName = { hearts: 'червей', diamonds: 'бубен', spades: 'пик', clubs: 'треф' }
const ranks = ['6', '7', '8', '9', '10', 'В', 'Д', 'К', 'Т']
const names = ['Шестёрка', 'Семёрка', 'Восьмёрка', 'Девятка', 'Десятка', 'Валет', 'Дама', 'Король', 'Туз']
export const cardName = (f: Face) => names[f.rank - 6] + ' ' + suitName[f.suit]
const pip = (s: Face['suit'], x: number, y: number, size: number, reverse = false) =>
  `<path transform="translate(${x} ${y}) scale(${(reverse ? -1 : 1) * size / 20})" d="${suits[s]}"/>`

export function mark(suit: Face['suit']) {
  return `<svg viewBox="-12 -12 24 24" fill="currentColor" aria-hidden="true"><path d="${suits[suit]}"/></svg>`
}

const wrap = (content: string) =>
  `<svg class="print" viewBox="0 0 160 232" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">${content}</svg>`

export function face(f: Face): string {
  const red = f.suit === 'hearts' || f.suit === 'diamonds'
  const color = red ? '#b12e36' : '#182d3b'
  const rank = ranks[f.rank - 6]!
  const index = `<text x="15.5" y="31" font-family="Georgia,serif" text-anchor="middle" font-weight="700"
    font-size="${rank === '10' ? 23 : 28}">${rank}</text>${pip(f.suit, 15.5, 46, 16)}`
  let field = ''
  if (f.rank === 14) {
    field = pip(f.suit, 80, 116, 74)
  } else if (f.rank > 10) {
    field = `<svg x="28" y="38" width="104" height="156" viewBox="0 0 100 150">${court(f.rank, red)}</svg>`
  } else {
    const rows = f.rank < 9 ? [42, 116, 190] : [42, 91, 141, 190]
    const center = [[], [79], [79, 153], [116], [66, 166]][f.rank - 6]!
    for (const x of [49, 111]) for (const y of rows) field += pip(f.suit, x, y, 31, y > 116)
    for (const y of center) field += pip(f.suit, 80, y, 31, y > 116)
  }
  return wrap(`<g fill="${color}">${index}<g transform="rotate(180 80 116)">${index}</g>${field}</g>`)
}

const repeat = (n: number, draw: (i: number) => string) => Array.from({ length: n }, (_, i) => draw(i)).join('')
const star = 'M0-6Q.7-.7 5 0Q.7.7 0 6Q-.7.7-5 0Q-.7-.7 0-6Z'
const golden = '#f3d9a0'
const bright = '#fff0c7'

function emblem(sun: boolean, ink: string) {
  const rays = repeat(24, i =>
    `<path transform="rotate(${i * 15})" d="M-1.6-22.8 0 ${i % 2 ? -29 : -33} 1.6-22.8Z" fill="${golden}"/>`)
  const sunFace = `<circle r="20" fill="${golden}" stroke="${bright}" stroke-width="1.3"/>
    <g fill="none" stroke="${ink}" stroke-width="1.15" stroke-linecap="round">
      <path d="M-15-5Q-9-10-3-5L-5 2Q-8 4-2 5M3-5Q9-10 15-5M-14-2Q-9-5-5-1Q-9 2-14-2ZM4-1Q9-5 14-2Q9 2 4-1ZM-7 9Q0 12 7 9M-3 12Q0 14 3 12"/>
      <circle cx="-9.3" cy="-1.7" r="1" fill="${ink}"/><circle cx="9.3" cy="-1.7" r="1" fill="${ink}"/>
    </g>`
  const moon = `<path fill="${golden}" stroke="${bright}" stroke-width="1"
    d="M4-22C-25-24-34 15-6 22Q10 26 19 11Q10 17 2 10L0 6 3 3-2 2 1-2-5-2Q-10-14 4-22Z"/>
    <path d="M-16-7Q-12-10-7-6M-16-4Q-12 0-8-4M-13 6Q-10 8-7 7" fill="none" stroke="${ink}" stroke-width="1.25"/>
    <path d="${star}" transform="translate(11 -8) scale(1.35)" fill="${bright}"/>
    <path d="${star}" transform="translate(20 2) scale(.6)" fill="${golden}"/>`
  return `<g transform="translate(80 116)">
    <circle r="48" fill="${ink}" stroke="${golden}" stroke-width="1"/>
    ${repeat(40, i => `<path transform="rotate(${i * 9})" d="M-3-39.5 Q0 -53 3-39.5" stroke="${golden}" stroke-width=".8" fill="none"/>`)}
    <circle r="39" fill="${ink}" stroke="${golden}" stroke-width="1.4"/>
    <circle r="35.5" fill="none" stroke="${golden}" stroke-width=".8" stroke-dasharray="1.5 2"/>
    ${sun ? rays + sunFace : `<g fill="${golden}">${repeat(12, i => `<path transform="rotate(${i*30}) translate(0 -29) scale(${i%2 ? .35 : .65})" d="${star}"/>`)}</g>` + moon}
  </g>`
}

// Each deck is printed as a single vector with a mirrored ornamental border.
export function back(left: boolean) {
  const ink = left ? '#922937' : '#183d61'
  const fill = left ? '#ac3640' : '#244f78'
  const id = left ? 'sun' : 'moon'
  const edge = `<path d="M18 53V18H51L80 35L109 18H142V53
    M19 100C29 92 33 60 51 60Q76 60 80 37Q84 60 109 60C127 60 131 92 141 100
    M18 115Q32 86 43 74Q56 61 80 63Q104 61 117 74Q128 86 142 115"
    stroke-width="1.3" fill="none" stroke="${golden}"/>
    <path d="M52 17Q80 48 108 17Q80 32 52 17Z" fill="${golden}"/>
    <g fill="${golden}"><path d="${star}" transform="translate(80 45) scale(1.4)"/>
    ${repeat(2, i => `<g transform="${i ? 'translate(160) scale(-1 1)' : ''}">
      <path fill="${ink}" stroke="${golden}" stroke-width="1.1" d="M18 18H44C56 18 67 40 56 48Q37 58 30 39C28 33 35 25 41 30Q46 35 40 38Q37 38 38 34Q33 40 40 43C52 47 58 25 39 24C20 22 23 48 36 53L18 76Z"/>
      <path d="${star}" transform="translate(27 55) scale(.8)"/>
      <path d="M21 21H32Q23 23 21 32ZM53 53Q59 51 62 43Q66 50 74 47Q67 58 53 53M18 83Q29 68 21 91Z"/>
      <circle cx="65" cy="38" r="1.6"/><circle cx="71" cy="41" r="1.1"/>
    </g>`)}</g>`
  return wrap(`<defs><pattern id="${id}" patternUnits="userSpaceOnUse" width="14" height="14">
    <rect width="14" height="14" fill="${fill}"/>
    <path d="M0 7 7 0 14 7 7 14Z" fill="none" stroke="${golden}" stroke-width=".52" opacity=".8"/>
    <path d="M7 4.5 8.5 7 7 9.5 5.5 7Z" fill="${golden}" opacity=".72"/>
    </pattern></defs>
    <rect x="5" y="5" width="150" height="222" rx="6" fill="${ink}"/>
    <g fill="none" stroke="${golden}">
    <rect x="8" y="8" width="144" height="216" rx="5" stroke-width=".85"/>
    <rect x="11" y="11" width="138" height="210" rx="4" stroke-dasharray="1 2" stroke-width="1.5"/>
    <rect x="14" y="14" width="132" height="204" rx="3" stroke-width="1.25"/>
    </g>
    <rect x="17" y="17" width="126" height="198" rx="2" fill="url(#${id})"/>
    ${edge}<g transform="rotate(180 80 116)">${edge}</g>
    ${emblem(left, ink)}`)
}
