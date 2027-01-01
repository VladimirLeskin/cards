import { docks, type Token } from './model.js'

const paths = {
  anchor:
    '<circle cx="12" cy="5" r="2.4"/><path d="M12 7.5V22M8 11h8M3 15q1 6 9 7 8-1 9-7M2 19l1-4 4 2m10 0 4-2 1 4"/>',
  book: '<path d="M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14M5 9q2-.7 4 0M5 13h4m6-4q2-.7 4 0m-4 4h4"/>',
  globe:
    '<circle cx="12" cy="12" r="9.5"/><path d="M3 8h18M3 16h18M12 2.5a15 15 0 0 1 0 19 15 15 0 0 1 0-19Z"/>',
  copy: '<rect x="7" y="7" width="13.5" height="14" rx="3"/><path d="M4 16H3V5q0-2 2-2h10v1"/>',
  back: '<path d="M21 12H3m8-8-8 8 8 8"/>',
  close: '<path d="M5 5l14 14m0-14L5 19"/>',
  wheel:
    '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 1v8m0 6v8M1 12h8m6 0h8M4 4l6 6m4 4 6 6M4 20l6-6m4-4 6-6"/>',
  log: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8m-8 4h8m-8 4h4"/>',
  arrow: '<path d="M4 12h16M13 5l7 7-7 7"/>',
  play: '<path d="M7 4l12 8-12 8z" fill="currentColor"/>',
  plus: '<path d="M4 12h16M12 4v16"/>',
  check: '<path d="M4 11l6 6 10-11"/>',
  coins: '<circle cx="9" cy="14" r="7"/><path d="M8 7a7 7 0 1 1 8 9M9 11v6M7 13h4"/>',
  dice: '<rect x="3" y="3" width="18" height="18" rx="4"/><path stroke-width="3" d="M8 8h.1M16 8h.1m-8 8h.1m8 0h.1M12 12h.1"/>',
  gavel: '<path d="M3 20l10-10M9 6l4-4 9 9-4 4zM7 7l7-6m3 16 6-7M11 21h10"/>',
  key: '<circle cx="16" cy="8" r="5.5"/><path d="M12 12L3 21m3-3 2 2m0-5 3 3"/>',
  flag: '<path d="M5 21V4q4-3 8-1t7 0v10q-4 2-8 0t-7 1"/>',
}
export type Symbol = keyof typeof paths
export const icon = (id: Symbol) =>
  `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.85">${paths[id]}</svg>`
export const colors: Record<Token, string> = {
  coral: '#df503c',
  jade: '#18825b',
  indigo: '#325bc1',
  amber: '#df8c17',
  violet: '#904ca6',
  azure: '#079bb5',
}
export const coin = '<span class="coin" aria-label="мон."></span>'
export const money = (n: number) => `<span class="money">${n}${coin}</span>`
export function ship(token: Token) {
  return `<svg class="ship" aria-hidden="true" viewBox="0 0 62 60" fill="none" stroke-linejoin="round" stroke-linecap="round">
    <g stroke="#103e55" stroke-width="2.4">
      <path d="M30 46V4m0 0 14 4-14 3" fill="#ffd176"/>
      <path fill="${colors[token]}" d="M26 10Q23 24 7 39q11-3 19-1Zm8 4q16 13 20 24-9-3-20 1Z"/>
      <path fill="#fff9dc" d="M3 42h56L48 54H15Z"/>
      <path fill="${colors[token]}" d="M9 48h44l-5 6H15Z"/>
    </g><path d="M10 56q9-4 17 0t17 0 12-1" stroke="#52b7b2" stroke-width="3"/>
    <path d="M22 30l-5 5 5-1Zm15 3V22l9 10Z" fill="#fffce5" opacity=".8"/>
  </svg>`
}
export function die(n: number) {
  const pos =
    n === 1
      ? [4]
      : n === 2
        ? [0, 8]
        : n === 3
          ? [0, 4, 8]
          : n === 4
            ? [0, 2, 6, 8]
            : n === 5
              ? [0, 2, 4, 6, 8]
              : [0, 2, 3, 5, 6, 8]
  return `<span class="die" aria-label="${n}"><svg viewBox="0 0 30 30" aria-hidden="true">${pos.map((i) => `<circle cx="${7 + (i % 3) * 8}" cy="${7 + Math.floor(i / 3) * 8}" r="2.45"/>`).join('')}</svg></span>`
}
const roofs = [
  ['#409bb0', '#185e81'],
  ['#ed7e44', '#b94429'],
  ['#50738a', '#23435e'],
  ['#a779b7', '#6a4780'],
] as const
const base = `<ellipse cx="76" cy="75" rx="70" ry="15" fill="#0c485f" opacity=".48"/>
<path d="M5 68q5-10 19-10L111 54q28-1 35 13l-8 10-24 7-48 5-48-7Z" fill="#9adfd2"/>
<path d="m8 66 8-10 34-10 66 3 24 15-1 9-22 8-53 4-42-5Z" fill="#525e5a"/>
<path d="M9 64l10-9 37-11 60 5 23 14-13 9-47 8-42-4-20-4Z" fill="#f3cb86"/>
<path d="m9 64 30 7 48 4 37-6 15-6-13 9-47 8-42-4-20-4Z" fill="#c68e56"/>
<path d="M1 76q12 4 19 4m50 10 39-2m24-7 17-5M55 86h-9" stroke="#bcebdd" stroke-width="2" fill="none"/>`
const tree = (
  x: number,
  y: number,
  h: number,
) => `<g transform="translate(${x} ${y})"><path d="M0 0v-15" stroke="#7d5133" stroke-width="3"/>
<path d="M-6-7Q-8-${h - 5} 0-${h}Q8-${h - 5} 6-7Q0-3-6-7" fill="#165356"/>
<path d="M-6-7Q-8-${h - 5} 0-${h}L-1-12Z" fill="#61a059"/></g>`
function house(x: number, y: number, scale: number, sector: number, tall: boolean) {
  const h = tall ? 41 : 26,
    [light, shadow] = roofs[sector]!
  return `<g transform="translate(${x} ${y}) scale(${scale})">
    <path d="m0 0 33 4 18-7-31-4Z" fill="#926942" opacity=".58"/>
    <path d="M0 0v-${h}l13-13 13 15v${h}z" fill="#fff0bd"/>
    <path d="M26 2V-${h - 2}l19-5v${h}z" fill="#d89f5d"/>
    <path d="m-4-${h - 1} 16-17 20 0 17 13-21 7-16-16-12 15z" fill="${light}"/>
    <path d="M12-${h + 16}l17 20-1 0-16-14-12 15-4-4Z" fill="${shadow}"/>
    <path d="M28-${h - 3}l21-7" stroke="#683e33" stroke-width="2"/>
    <path d="M8 1V-11q5-6 10 0V2Z" fill="#4a5855"/>
    <path d="M13-11V1" stroke="#ad8051"/>
    <path d="M4-17v-6h5v6zm12 0v-6h5v6zM31-12v-8l4-1v8Zm8-2v-8l4-1v8Z" fill="#215068"/>
    ${tall ? '<path d="M4-31v-6h5v6zm12 0v-6h5v6zM31-27v-8l4-1v8Zm8-2v-8l4-1v8Z" fill="#215068"/>' : ''}
    <circle cx="13" cy="-${h + 1}" r="3" fill="#256077"/>
  </g>`
}
const crane =
  '<path d="M109 65V16l-22 7 22-13 25 8-25-2m0 14 11-13M89 23v13" stroke="#4f443d" fill="none" stroke-width="3"/><path d="M85 34h10v9H85z" fill="#c38443"/>'
const market =
  '<path d="M82 70V50h38v20" stroke="#874b2b" stroke-width="3" fill="#ffd389"/><path d="m75 55 11-12h34l-2 12z" fill="#fff8d5"/><path d="m75 55 11-12h6l-9 12zm15 0 7-12h7l-6 12zm15 0 5-12h7l-4 12z" fill="#d95935"/><path d="M79 62h37v9H79z" fill="#9d593c"/>'
const pier =
  '<path d="M49 73h18l-8 13H38Z" fill="#bf7549"/><path d="M47 76h18m-21 4h18m-21 4h19M41 86v-6m17 6v-6" fill="none" stroke="#76472d" stroke-width="2"/>'
const illustrations = docks.map(({ sector }, i) => {
  const mode = i % 3
  const scene =
    tree(22, 62, 27) +
    tree(33, 60, 37) +
    tree(125, 61, 24) +
    house(64, 55, mode === 0 ? 0.85 : 1, sector, mode !== 1) +
    house(26, 66, 0.84, sector, mode === 1) +
    (sector === 2 ? crane : mode === 2 ? house(88, 68, 0.76, sector, false) : market) +
    tree(71, 68, 17)
  return `<svg class="island" viewBox="0 0 151 94" aria-hidden="true">${base}${scene}${pier}</svg>`
})
export const island = (i: number) => illustrations[i]!
export const compass = `<svg viewBox="-110 -110 220 220" aria-hidden="true" class="compass" fill="none" stroke="currentColor">
  <circle r="73"/><circle r="80" stroke-dasharray="1 3.19" stroke-width="6"/><circle r="87"/>
  ${Array.from({ length: 8 }, (_, i) => `<g transform="rotate(${i * 45}) scale(${i % 2 ? 0.68 : 1})"><path d="M0-108 14-14 0 0Z" fill="currentColor"/><path d="M0-108-14-14 0 0Z"/></g>`).join('')}
  <circle r="20" stroke-width="2"/>
</svg>`
