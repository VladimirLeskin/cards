const icons = {
  robot: '<path d="M12 3v4M9 3h6M2 12v4m20-4v4"/><rect x="4" y="7" width="16" height="13" rx="4"/><path d="M9 12v2m6-2v2m-5 3h4"/>',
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
