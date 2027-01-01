import type { Face, Suit } from './game.js'

// The same artwork is used in hands, on the table and in flight. All paths
// are self-contained: reusing a card in the same document needs no SVG ids.
const paper = '#fff9e9', ink = '#172234', red = '#bf2926', gilt = '#e6ae4b'
const jade = '#28716c', skin = '#ffdda4', shade = '#bf7348'
const isRed = (s: Suit) => s === 'diamonds' || s === 'hearts'

const marks = {
  hearts: 'M0 13C-2 8-12 2-12-5A6.4 6.4 0 0 1 0-8A6.4 6.4 0 0 1 12-5C12 2 2 8 0 13Z',
  diamonds: 'M0-14Q4-6 10.5 0Q4 6 0 14Q-4 6-10.5 0Q-4-6 0-14Z',
  spades: 'M0-13C-3-8-12-3-12 3C-12 10-4 11-1 5Q-1 10-6 13H6Q1 10 1 5C4 11 12 10 12 3C12-3 3-8 0-13Z',
  clubs: 'M-2-2C-10-6-5-13 0-13S10-6 2-2C10-7 15 2 11 6C8 10 3 8 1 5Q1 10 6 13H-6Q-1 10-1 5C-3 8-8 10-11 6C-15 2-10-7-2-2Z',
}

// Narrow engraved numerals and Cyrillic court indices in a 20 × 26 box.
const indices: Record<number, string> = {
  2: 'M1 25V22C5 17 13 12 13 7C13 0 5 1 4 6C9 5 10 12 5 12C-2 12 0 0 10 0C18 0 22 7 15 14L6 21H14Q17 21 17 17H19L18 25Z',
  3: 'M4 5C9 4 9 11 4 10C-2 9 1 0 10 0C20 0 21 10 13 12C23 13 21 26 9 26C1 26-2 17 4 16C10 15 9 23 4 21C6 26 14 25 14 18Q14 13 7 14V11Q13 12 13 7C13 0 6 1 4 5Z',
  4: 'M11 0H16V16H20V19H16V23H19V25H7V23H11V19H0V16ZM11 5L3 16H11Z',
  5: 'M3 1H18L17 6H5L4 11C13 5 20 10 19 18C18 28 3 29 1 21C0 16 7 15 7 20Q7 23 4 22C8 26 14 24 13 17C13 11 8 10 3 15L1 14Z',
  6: 'M6 13C9 7 19 8 19 17C19 29 0 30 1 14C1 3 7 0 13 0Q17 0 19 2L17 5C12 1 6 4 6 13ZM6 18C6 26 14 26 14 18C14 9 6 11 6 18Z',
  7: 'M2 1H19V4C13 12 12 20 12 25H6C6 20 10 12 16 6H7Q4 6 3 11H1Z',
  8: 'M6 13C-2 8 1 0 10 0C18 0 21 7 14 12C23 17 19 26 10 26C0 26-2 17 6 13ZM12 10C17 7 15 2 10 2C4 2 5 7 12 10ZM8 15C2 19 6 24 10 24C16 24 16 19 8 15Z',
  9: 'M14 13C11 19 1 18 1 9C1-3 20-4 19 12C19 23 13 26 7 26Q3 26 1 24L3 21C8 25 14 22 14 13ZM14 8C14 0 6 0 6 8C6 17 14 15 14 8Z',
  10: 'M-2 4L4 0H5V23H7V25H-2V23H1V6H-2ZM15 0C25 0 25 26 15 26S5 0 15 0ZM15 2C11 2 11 24 15 24S19 2 15 2Z',
  11: 'M0 1H11C21 1 21 11 14 12C23 13 22 25 11 25H0V23H3V3H0ZM8 3V11H10C15 11 15 3 10 3ZM8 13V23H10C16 23 16 13 10 13Z',
  12: 'M3 0H19V2H17V20H20V26H18Q17 22 15 22H5Q2 22 2 26H0V20H2C5 16 6 8 6 2H3ZM9 2Q9 13 5 20H12V2Z',
  13: 'M0 1H10V3H7V12L15 3H12V1H20V3H18L11 11L19 23H21V25H11V23H13L8 15L7 16V23H10V25H0V23H2V3H0Z',
  14: 'M0 1H20V9H18Q17 3 13 3V23H16V25H4V23H7V3Q3 3 2 9H0Z',
}

const path = (d: string, fill: string) => `<path fill="${fill}" d="${d}"/>`
const line = (d: string, color = ink, width = 1) =>
  `<path fill="none" stroke="${color}" stroke-width="${width}" d="${d}"/>`
const group = (transform: string, body: string) => `<g transform="${transform}">${body}</g>`
const both = (half: string) => half + group('rotate(180 70 100)', half)
const across = (half: string) => half + group('translate(140) scale(-1 1)', half)
const repeat = (n: number, draw: (i: number) => string) => Array.from({ length: n }, (_, i) => draw(i)).join('')
const star = 'M0-6Q0 0 5 0Q0 0 0 6Q0 0-5 0Q0 0 0-6Z'
const dot = (x: number, y: number, r: number, color: string) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`
const root = (body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 140 200" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round"><rect x=".5" y=".5" width="139" height="199" rx="8.5" fill="${paper}" stroke="#d7c6a9"/>${body}</svg>`

const mark = (s: Suit, x: number, y: number, scale = 1, color = isRed(s) ? red : ink) =>
  group(`translate(${x} ${y}) scale(${scale})`, path(marks[s], color))

function pips(s: Suit, n: number) {
  const size = n < 4 ? 1.36 : n < 9 ? 1.08 : 1
  const pair = (y: number) => mark(s, 43, y, size) + mark(s, 97, y, size)
  if (n < 4) return both(mark(s, 70, 38, size)) + (n === 3 ? mark(s, 70, 100, size) : '')
  let top = pair(32)
  if (n >= 9) top += pair(77)
  if (n === 8 || n === 10) top += mark(s, 70, n === 8 ? 66 : 54, size)
  let result = both(top)
  if (n >= 6 && n <= 8) result += pair(100)
  if (n === 7) result += mark(s, 70, 66, size)
  if (n === 5 || n === 9) result += mark(s, 70, 100, size)
  return result
}

function ace(s: Suit) {
  const branch = line('M70 46C52 53 24 64 21 95M24 89Q16 85 20 81Q24 78 24 83', '#aa772d', 1.15)
    + path('M49 55Q38 55 31 64Q41 65 49 55M40 61Q31 74 28 74Q30 65 40 61M54 52Q41 51 41 56Q50 56 54 52M29 70Q20 72 22 78Q26 77 29 70', '#be8936')
    + dot(19, 100, 1.6, '#aa772d')
  return both(across(branch) + group('translate(70 43)', path(star, '#ab772d')))
    + mark(s, 70, 100, 3.34)
    + mark(s, 70, 100, 2.71, paper) + mark(s, 70, 100, 2.53)
    + group('translate(70 100)', path('M0-17L4-4L13 0L4 4L0 14L-4 4L-13 0L-4-4Z', paper))
    + dot(70, 100, 3.4, gilt)
}

// Portraits share a diagonal waistline. The dark key line around each
// block of colour keeps the silhouettes distinct at small card sizes.
const enamel = (d: string, fill: string, width = 1.45) =>
  `<path fill="${fill}" stroke="${ink}" stroke-width="${width}" d="${d}"/>`
const jewel = (x: number, y: number, color: string) =>
  group(`translate(${x} ${y})`, enamel('M0-3.7L2.7 0 0 3.7-2.7 0Z', color, 1))
const pearls = (x: number, y: number, count: number) =>
  repeat(count, i => dot(x + i * 4, y, 1.25, paper))

function profile(queen: boolean) {
  return enamel('M59 34Q54 39 55 46L51 53L55 54L54 57L56 60Q55 66 64 64L64 71L78 78L79 59Q89 55 84 39Z', skin)
    + path('M60 63L71 59L67 65L67 70L64 70V64ZM71 42Q75 49 69 55L74 57L76 47Z', shade)
    + path('M57 44Q61 40 68 45L61 43L57 45ZM57 48L61 45L67 46L60 47Z', ink)
    + dot(60.5, 47.8, 1.6, ink)
    + line('M58 49L63 49M58 51L57 53M61 60L59 61', shade, .85)
    + line('M55 57L60 56.4L62 57', queen ? red : ink, queen ? 1.6 : 1)
    + enamel('M75 48C82 40 83 55 76 56', skin, 1)
    + line('M76 53Q77 48 79 49', shade)
}

function king(coat: string, trim: string) {
  return enamel('M32 91Q36 77 57 70L78 63L101 71L111 85V109Z', coat)
    + enamel('M84 65L92 71L69 99L55 96Z', gilt)
    + line('M88 69L64 97M52 93L65 77M96 85L110 101M100 83L110 93', ink, 1.8)
    + enamel('M93 70Q108 72 111 80V103L80 96Z', trim)
    + line('M81 93L108 99M84 90L109 96M91 81L108 91', gilt)
    + enamel('M64 37C47 40 62 68 49 71Q44 77 56 77C63 75 82 66 97 76Q109 76 103 69Q110 63 101 61Q107 54 100 50Q101 38 92 31Z', ink)
    + line('M90 39Q105 52 91 56Q85 57 87 49Q90 44 93 48M96 53Q101 65 93 65Q88 64 91 60L93 61M98 64Q100 71 94 69M98 67Q105 73 100 73', gilt, 1.3)
    + profile(false)
    + enamel('M78 40Q91 37 89 47L84 54Q89 64 82 71L77 80L72 77Q68 84 61 85L63 79Q52 80 50 71L48 62L55 59L59 63L68 58L72 48L76 49Z', ink)
    + line('M53 67Q54 75 65 74M63 81Q74 73 73 61M70 77Q78 69 77 57M80 66Q85 60 81 53M55 66Q60 71 65 66M65 70Q69 68 70 64M51 64L52 69', gilt, 1.1)
    + enamel('M72 55Q64 50 59 54Q56 56 51 56L48 54Q49 62 59 58Q67 54 72 60Z', ink, 1)
    + line('M50 57Q59 58 61 55Q67 53 70 57', gilt)
    + enamel('M53 40L49 23L61 30L66 18L74 28L83 19L88 30L99 22L94 40Z', gilt)
    + enamel('M52 34Q76 30 95 34L94 41Q74 37 53 41Z', gilt)
    + pearls(57, 36, 9)
    + jewel(73, 35, coat)
    + line('M54 29L57 32M66 24V30M83 25L81 30M94 28L91 32', ink, 1.4)
    + enamel('M38 43L41 43L43 94L38 93Z', gilt)
    + enamel('M39 24V32M35 28H43M39 31L46 39L39 49L32 39Z', gilt)
    + jewel(39, 39, coat)
    + enamel('M34 55L44 55L41 61L38 61Z', gilt, 1)
}

function queen(coat: string, trim: string) {
  return enamel('M30 90Q55 84 60 69L77 61L103 72L111 79V109Z', coat)
    + enamel('M58 40Q54 26 73 23C99 21 97 57 109 62L103 65L111 69L108 81L91 76L72 61Z', trim)
    + line('M82 34Q98 46 94 56T106 74M86 34Q97 44 98 57Q99 63 105 63M73 33Q89 44 88 60T101 75', gilt, 1.35)
    + profile(true)
    + enamel('M55 40Q53 32 67 31C89 26 98 41 90 55Q83 61 90 67Q84 71 82 68Q78 65 81 58Q88 44 76 49L73 53L70 45Q69 39 63 38Z', ink)
    + line('M62 35Q82 32 81 44M74 34Q93 41 85 52M83 37Q94 45 87 55Q82 61 86 65M69 37L74 43M70 40L73 47', gilt, 1.1)
    + enamel('M51 25L62 31L68 20L75 28L89 20L87 35Q72 31 55 38Z', gilt)
    + line('M56 34Q73 28 87 32', ink)
    + jewel(68, 28, coat) + jewel(86, 28, trim)
    + dot(76, 57, 2.8, gilt) + jewel(76, 63, paper)
    + enamel('M53 78Q67 88 77 88L92 68L100 72L81 103L63 99Z', gilt)
    + line('M60 82L73 100L97 70M63 82L74 95L93 70', ink, 1.4)
    + repeat(8, i => dot(58 + i * 3.8, 73 + Math.sin(i / 7 * Math.PI) * 6 - i * .1, 1.8, paper))
    + jewel(74, 84, coat)
    + enamel('M99 77L111 87V102L90 97Z', trim)
    + line('M98 82L109 91M97 86L109 95M95 90L107 98', gilt, 1.2)
    + line('M40 43Q40 67 47 93', ink, 2.4)
    + enamel('M42 67Q32 66 32 53Q44 60 42 67ZM43 77Q44 65 53 65Q50 76 43 77Z', jade)
    + group('translate(40 43)', repeat(5, i => group(`rotate(${i * 72})`,
      enamel('M-3 0Q-8-7-2-9Q5-11 5-5L2 0Z', red, 1))))
    + dot(40, 43, 3.6, gilt)
    + line('M37 43L40 41L42 44L39 45Z')
}

function jack(coat: string, trim: string) {
  return enamel('M29 90Q45 73 62 71L85 63Q107 66 111 79V109Z', coat)
    + enamel('M97 66L110 78V103L81 99Z', trim)
    + line('M96 73L108 86M95 78L108 91M91 83L108 98M89 88L99 98', gilt, 1.8)
    + enamel('M52 79L60 70L91 74L77 100L61 97Z', gilt)
    + line('M58 78L69 96L85 77M61 76L70 91L81 77', ink, 1.6)
    + profile(false)
    + enamel('M67 39Q71 46 74 47Q84 42 80 53C79 57 75 59 78 64C84 73 89 64 95 68C99 73 106 64 101 60Q108 52 100 49Q102 39 92 34Z', ink)
    + line('M74 40C90 40 83 53 82 57Q83 63 88 60M84 41Q95 45 87 54Q84 58 90 57Q98 55 96 48M93 40Q104 50 95 55Q91 60 95 62Q101 64 99 58M89 64L85 65', gilt, 1.2)
    + enamel('M51 39Q44 31 57 28C71 25 86 15 98 28Q113 37 96 41L78 40L67 36Z', coat)
    + line('M52 35Q50 31 63 30M85 24L92 32M94 26L98 32M101 31L102 37', gilt, 1.6)
    + enamel('M50 43Q55 32 78 31L98 35L97 42Q74 35 50 43Z', gilt)
    + line('M60 38Q75 33 93 38', ink, 1.2)
    + enamel('M71 34Q54 14 33 22L43 25L39 29L53 28L50 32Z', trim, 1)
    + line('M42 23Q59 24 72 35', paper)
    + jewel(72, 35, red)
    + enamel('M52 73L58 65L67 70L79 66L94 66L88 76L76 80L67 75L59 80Z', paper)
    + line('M55 73L59 69M58 75L61 70M62 76L64 72M72 73L74 78M76 71L79 77M81 69L84 75M86 68L88 73', ink, 1.3)
    + enamel('M38 38L44 51L43 78H35V51Z', paper)
    + path('M38 41L39 76H43V51Z', '#8ba8af')
    + line('M38 43L39 75')
    + enamel('M32 74L46 74L49 78L32 78ZM37 78L43 78L43 93L37 92Z', gilt, 1)
}

function court({ suit, rank }: Face) {
  const coat = isRed(suit) ? red : jade
  const trim = isRed(suit) ? jade : red
  const figure = rank === 13 ? king : rank === 12 ? queen : jack
  const portrait = figure(coat, trim)
    + enamel('M32 82L37 78L43 78L48 81L46 84L46 88L42 91L35 90L32 87Z', skin, 1.2)
    + line('M36 82L45 82M36 85L44 85M37 88L43 88', shade)
    + mark(suit, 100, 91, .54, paper) + mark(suit, 100, 91, .41)
  const frame = both(line('M28 105V14H112V105M31 45V17H109V45', ink, 1.3)
    + line('M31 75V45M109 45V71', gilt, 1.2))
  const sash = enamel('M28 87L112 105V113L28 95Z', ink)
    + line('M29 89L111 107M29 93L111 111', gilt, 1)
    + repeat(9, i => dot(34 + i * 9, 92.3 + i * 1.925, 1.25, paper))
  const drawing = both(portrait) + sash + frame
  return suit === 'hearts' || suit === 'spades' ? group('translate(140) scale(-1 1)', drawing) : drawing
}

export function faceSvg(card: Face) {
  const { suit, rank } = card
  const index = group('translate(6 7)', `<path fill-rule="evenodd" fill="${isRed(suit) ? red : ink}" d="${indices[rank]}"/>`)
  const corners = both(index + mark(suit, 16, 46, .78))
  return root(corners + (rank === 14 ? ace(suit) : rank > 10 ? court(card) : pips(suit, rank)))
}

function reverse() {
  const cream = '#ffeac0', vermilion = '#ac2929', wine = '#871c26'
  const outline = `<rect x="5" y="5" width="130" height="190" rx="5" fill="${vermilion}"/>
    <g fill="none" stroke="${cream}">
      <rect x="8" y="8" width="124" height="184" rx="3" stroke-width="1.5"/>
      <rect x="11" y="11" width="118" height="178" rx="2" stroke-width="1.4" stroke-dasharray=".1 3.9"/>
      <rect x="14" y="14" width="112" height="172" rx="2"/>
    </g>`
  // Two matching rosettes leave no tell when a card is turned upside down.
  const circle = (r: number, width: number) =>
    `<circle r="${r}" fill="none" stroke="${cream}" stroke-width="${width}"/>`
  const rose = group('translate(70 56)',
    dot(0, 0, 36, wine) + circle(36, 1.15) + circle(33.8, .8)
    + repeat(16, i => group(`rotate(${i * 22.5})`,
      line('M0-12C-23-18-5-32 0-33C5-32 23-18 0-12Z', cream, 1)))
    + circle(19, .9) + dot(0, 0, 17, vermilion) + circle(17, 1.4)
    + repeat(8, i => group(`rotate(${i * 45})`, path('M0-16Q1-11 5-10Q1-9 0-4Q-1-9-5-10Q-1-11 0-16Z', cream)))
    + dot(0, 0, 4, cream) + dot(0, 0, 2.4, wine))
  const scroll = line('M17 51V17H51C32 19 41 36 27 36C16 36 17 20 27 21C37 21 33 33 27 31Q22 30 26 26M17 65Q25 37 51 18M17 100L32 83L51 100M17 100L29 90L38 100M17 100Q20 78 35 73M22 65C17 58 31 48 30 59Q27 67 22 65Q25 75 29 71Q38 66 31 50', cream, 1.35)
    + path('M17 57Q16 35 33 38Q21 39 17 57M18 96Q18 79 25 77Q35 74 31 83Q28 80 25 84Z', cream)
    + group('translate(27 96) scale(.8)', path(star, cream))
    + group('translate(54 89) rotate(-35) scale(.86)', path(star, cream))
  const lozenge = path('M47 100L70 85L93 100L70 115Z', cream)
    + path('M51 100L70 88L89 100L70 112Z', vermilion)
    + line('M56 100L70 91L84 100L70 109Z', cream, 1.3)
    + group('translate(70 100) scale(1.6 1.1)', path(star, cream))
  return root(outline + both(across(scroll) + rose) + lozenge)
}

const back = reverse()
export const backSvg = () => back
