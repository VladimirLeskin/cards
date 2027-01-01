import { backSvg, faceSvg } from './cards.js'

const paths = {
  sound:'<path d="M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  muted:'<path d="M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6"/>',
  book:'<path d="M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14M5 9q2-.7 4 0M5 13h4m6-4q2-.7 4 0m-4 4h4"/>',
  bot:'<rect x="4" y="7" width="16" height="13" rx="4"/><path d="M12 7V3M10 3h4M8.5 12v1m7-1v1M10 16.5h4M2 12v3m20-3v3"/>',
  people:'<circle cx="9" cy="8" r="3.5"/><path d="M2 20v-1a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v1M16 5a3.5 3.5 0 0 1 0 6.7M18 14a5 5 0 0 1 4 5v1"/>',
  online:'<circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4.3" ry="9.5"/><path d="M2.5 12h19M4 6.8Q12 10 20 6.8M4 17.2Q12 14 20 17.2"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  back:'<path d="m10 5-7 7 7 7m-7-7h18"/>',
  next:'<path d="m9 5 7 7-7 7"/>',
  log:'<path d="M3.3 8a9 9 0 1 1 0 8m-.7-13v5h5m4.4-1v5l3 2"/>',
  copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M5 16H3V5a2 2 0 0 1 2-2h10v2"/>',
  again:'<path d="M4 10a8 8 0 1 1 1 7M4 4v6h6"/>',
  link:'<path d="M8 11l-2 2a4.2 4.2 0 0 0 6 6l3-3M16 13l2-2a4.2 4.2 0 0 0-6-6L9 8M9 15l6-6"/>',
  cards:'<g transform="rotate(-16 10 12)"><rect x="3" y="4" width="12" height="15" rx="2"/></g><rect x="9" y="5" width="12" height="16" rx="2" fill="var(--felt,#154a40)"/><path d="m15 10-2 3 2 3 2-3z" fill="currentColor"/>',
  check:'<path d="m4 12 5 5L20 6"/>',
  play:'<path d="m7 4 12 8-12 8z" fill="currentColor"/>',
}
export type Icon = keyof typeof paths
export const icon = (id: Icon) => `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${paths[id]}</svg>`

export const mark = `<svg class="mark" aria-hidden="true" viewBox="0 0 42 39" fill="none" stroke="currentColor" stroke-width="1.8">
<g transform="rotate(-20 16 21)"><rect x="5" y="4" width="21" height="28" rx="3"/><path d="m9 9 2 3 2-3-2-3z" fill="currentColor" stroke="none"/></g>
<g transform="rotate(12 26 19)"><rect x="15" y="4" width="22" height="30" rx="3" fill="#103f36"/><path d="M26 10c-1 3-7 6-7 10a4 4 0 0 0 6.3 3q-.3 3-2 4h5.4q-1.7-1-2-4a4 4 0 0 0 6.3-3c0-4-6-7-7-10" fill="currentColor" stroke="none"/></g></svg>`

const corner = `<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" aria-hidden="true">
<path d="M0 94V42Q1 13 30 25C44 30 27 46 20 33S13 4 42 0H94M6 80V52Q6 35 15 27M80 6H52Q35 6 27 15"/>
<path d="M6 6q14 1 9 9Q7 20 6 6M22 18Q41 5 53 16Q42 10 36 21Q30 25 22 18M18 22Q5 41 16 53Q10 42 21 36Q25 30 18 22" fill="currentColor" stroke-width=".6"/><path d="m9 60 3 6-3 6-3-6zM60 9l6-3 6 3-6 3z" fill="currentColor" stroke="none"/></svg>`
export const frame = corner.repeat(4)

const plume = `<svg viewBox="0 0 180 170" fill="none" stroke="currentColor" aria-hidden="true">
 <g stroke-linecap="round">
 <path d="M174 151C124 126 80 159 32 116M161 145C112 121 106 88 70 95S66 130 77 115Q80 108 74 107M139 135Q101 112 72 102" stroke-width="1.4"/>
 <path d="M77 134Q23 125 23 95Q30 111 45 109Q56 109 55 120Q51 113 43 118Q54 130 77 134M122 130Q89 135 81 119Q91 126 95 120Q103 114 122 130M153 141Q130 122 132 108Q146 116 153 141M105 145Q85 140 74 150Q85 148 90 154T105 145" fill="currentColor"/>
 <path d="m109 96-36-43m49 39-12-27m-20 23-22-8m28-16-3-18m-43 50-35-9" stroke-width="1.4"/>
 <path d="M49 32Q49 54 68 55Q48 57 49 78Q47 57 29 55Q49 53 49 32M104 9Q104 22 115 24Q104 25 104 39Q103 26 93 24Q104 22 104 9" fill="currentColor"/>
 <circle cx="23" cy="71" r="2"/><circle cx="61" cy="23" r="2.4"/><circle cx="123" cy="51" r="1.8"/></g></svg>`

// Original display lettering with a stepped shadow and a fine inner keyline.
const name = `<svg class="lettering" viewBox="0 0 536 126" aria-hidden="true">
  <defs>
   <linearGradient id="foil" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#fff5ce"/><stop offset=".62" stop-color="#ffe4a1"/><stop offset="1" stop-color="#edbc67"/></linearGradient>
   <path id="letters" fill-rule="evenodd" d="M10 91C33 93 37 37 37 22Q37 14 26 13V8H106V13Q94 14 94 23V82Q94 91 106 91V116H100Q96 100 85 100H31Q20 100 16 116H10ZM32 91H68V17H49C48 45 45 75 32 91Z
    M111 8H164V13Q151 14 157 27L176 64L190 28Q195 14 181 13V8H218V13Q208 13 201 29L174 88C165 110 133 119 121 102C112 88 132 76 139 90C143 98 151 105 164 89L125 25Q119 14 111 13Z
    M219 8H271C324 8 325 65 269 65H257V85Q257 94 272 95V100H219V95Q231 94 231 85V23Q231 14 219 13ZM257 57H265C288 57 289 16 265 16H257Z
    M294 95Q304 94 311 79L344 6H354L390 82Q396 94 405 95V100H353V95Q367 95 362 83L357 72H325L321 83Q316 94 331 95V100H294ZM329 63H353L341 35Z
    M410 8H461V13Q448 14 448 23V48C482 48 466 5 504 5C530 5 529 32 512 32C503 32 505 18 497 18C486 18 490 40 469 49C492 53 492 72 505 87Q513 96 524 95V100H489C467 90 477 58 448 57V85Q448 94 461 95V100H410V95Q422 94 422 85V23Q422 14 410 13Z"/>
  </defs>
  <g stroke-linejoin="round">
  <use href="#letters" transform="translate(0 6)" fill="#32291c" stroke="#382c19" stroke-width="7"/>
  <use href="#letters" transform="translate(0 4)" fill="#9e612b" stroke="#b37c3a" stroke-width="3"/>
  <use href="#letters" fill="url(#foil)" stroke="#fff1ba" stroke-width="1.3"/>
  <use href="#letters" fill="none" stroke="#b27534" stroke-width=".7" transform="translate(0 1)"/>
  </g></svg>`

export function masthead() {
  const designs = [backSvg(), faceSvg({suit:'hearts',rank:12}), faceSvg({suit:'spades',rank:14}),
    faceSvg({suit:'diamonds',rank:13}), backSvg()]
  return `<div class="masthead">
    <div class="crest" aria-hidden="true">${plume}${plume}
      <div class="display-cards">${designs.map((svg,i)=>`<div style="--i:${i-2}">${svg}</div>`).join('')}</div>
    </div>
    <h1 aria-label="Подкидной дурак"><span>Подкидной</span>${name}</h1>
  </div>`
}
