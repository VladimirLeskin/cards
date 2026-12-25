// SVGs have no shared IDs, so the same tile or pawn can appear in the hand and on the board.
const ink = '#11172d'
const cream = '#fff6c1'
const pink = '#ff5a78'
const gold = '#ffbc3d'
const teal = '#43e7d2'
const violet = '#b98afa'
const wrap = (art: string, width = 150) => `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true"
  viewBox="0 0 ${width} 100" fill="none" stroke="${ink}" stroke-width="4.3" stroke-linecap="round" stroke-linejoin="round">${art}</svg>`
const repeat = (size: number, draw: (n: number) => string) =>
  Array.from({ length: size }, (_, i) => draw(i)).join('')
const path = (d: string, fill: string, stroke = ink, width = 4.3) =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`
const line = (d: string, stroke = ink, width = 4.3) => path(d, 'none', stroke, width)
const paint = (d: string, fill: string) => path(d, fill, 'none')
const dot = (x: number, y: number, r: number, fill: string, stroke = ink, width = 4) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`
const star = (x: number, y: number, size: number) =>
  `<g transform="translate(${x} ${y}) scale(${size / 10})">${paint('M0-12Q2-1 10 0Q2 1 0 12Q-2 1-10 0Q-2-1 0-12Z', cream)}</g>`
const flag = (x: number, y: number, color: string) =>
  `<g transform="translate(${x} ${y})">${line('M0 25V0', ink, 3.5)}${path('M0 0Q14 5 26 1L19 9L25 14Q13 18 0 13Z', color, ink, 3)}</g>`

function entrance() {
  const teeth = 'M26 61Q25 37 40 33L48 48Q40 50 39 61ZM39 32L56 22L65 39L52 50ZM54 23L73 19L76 39L59 42ZM75 19L96 23L90 42L75 39ZM94 22L111 33L99 50L87 39ZM109 33Q125 39 124 61H111Q109 51 102 48Z'
  return `
    ${path('M14 56C19 19 52 7 75 13C111 4 144 37 135 70Q121 94 76 89Q22 93 14 67Z', '#872053')}
    ${path('M24 64C24 7 128 8 126 64Q113 78 75 79Q41 81 24 64Z', '#452148')}
    ${path('M53 73Q53 46 75 46T97 73', '#2bc7be', ink, 3)}
    ${line('M60 66Q62 52 75 53T90 66', '#eeff87', 4)}
    ${path(teeth, cream, ink, 3.1)}
    ${path('M17 66C1 39 45 4 75 13C111 2 146 41 133 65L124 63Q116 26 75 30Q38 26 27 64Z', pink)}
    ${line('M23 45Q35 19 65 19M89 18Q112 20 122 39', '#ffb483', 4)}
    ${path('M23 67L36 54L41 69L48 62L59 76H97L104 61L111 68L115 54L129 67L94 82H45Z', cream, ink, 3)}
    ${path('M16 59Q22 55 31 64Q53 78 80 74Q111 76 122 63Q133 54 138 65Q140 76 113 84Q48 100 16 73Q9 64 16 59Z', pink)}
    ${path('M67 66H84Q86 75 114 94H34Q58 79 67 66Z', gold)}
    ${line('M75 71V75M74 83L73 89', cream, 4)}
    ${dot(75, 20, 14, gold)}${star(75, 20, 10)}${star(18, 19, 9)}${star(139, 43, 7)}`
}

function wheel() {
  return `<g transform="translate(75 44)">
    ${dot(0, 0, 34, 'none', ink, 12)}${dot(0, 0, 34, 'none', teal, 6)}
    ${repeat(10, i => `<g transform="rotate(${i * 36})">
      ${line('M0 0V-33', ink, 3)}
      <g transform="translate(0 -33) rotate(${-i * 36})">
        ${path('M-8-3H8L6 7Q0 10-6 7Z', [pink, gold, violet, teal, gold][i % 5]!, ink, 3)}
      </g></g>`)}
    ${path('M-29 48L-4-1H4L29 48H17L0 14L-17 48Z', pink)}
    ${line('M-37 48H37', ink, 6)}
    ${dot(0, 0, 12, gold)}${star(0, 0, 8)}
  </g>${star(19, 47, 10)}${star(132, 25, 8)}`
}

function rollercoaster() {
  const rail = 'M9 77C47 77 48 32 84 47C109 57 115 79 141 67'
  return `
    ${line('M27 89V74M70 87V45M113 88V62M28 75L68 88L113 63M28 86L70 48L113 87', ink, 7)}
    ${line('M27 89V74M70 87V45M113 88V62', teal, 3)}
    ${line(rail, ink, 15)}${line(rail, gold, 8)}
    <path d="${rail}" stroke="#c2394f" stroke-width="4" stroke-dasharray="1 9"/>
    <g transform="translate(71 25) rotate(-8)">
      ${line('M-17 5L-29-12M6 4L19-10', ink, 4)}
      ${dot(-9, -4, 12, '#aaff56')}
      ${dot(-5, -5, 6, 'white', ink, 2)}
      ${dot(-3, -4, 2.5, ink, 'none')}
      ${path('M-31-1L9 2L27-5L23 10L-21 13Z', pink)}
      ${line('M-20 4H-3', '#ffcf90', 3)}
      ${dot(-13, 14, 5, '#a2f5e1', ink, 3)}${dot(14, 13, 5, '#a2f5e1', ink, 3)}
    </g>${star(128, 30, 12)}${star(15, 48, 7)}`
}

function carousel() {
  return `
    ${path('M39 36V88H112V36Z', '#624273')}
    ${line('M49 40V82M76 40V86M104 40V82', gold, 5)}
    ${repeat(3, i => `<g transform="translate(${48 + i * 27} ${i % 2 ? 67 : 56})">
      ${path('M-14-1Q-7-7 0-1L4-12L15-6L12 1H8L7 9L-4 4L-10 10L-12 5Z', i === 1 ? teal : cream, ink, 2.8)}
    </g>`)}
    ${path('M21 39L69 13Q75 8 82 13L130 39Q121 53 108 41Q100 54 86 41Q76 55 64 41Q53 54 42 41Q30 52 21 39Z', pink)}
    ${paint('M43 37L67 17L57 38ZM72 37L75 15L88 37ZM97 37L81 16L112 37Z', cream)}
    ${dot(75, 11, 6, gold, ink, 3)}
    ${path('M32 82H118L124 92H26Z', gold)}
    ${line('M40 43H110', ink, 3)}${star(22, 66, 9)}${star(131, 57, 8)}`
}

function burger() {
  return `<g transform="rotate(-8 75 50)">
    ${path('M27 67Q25 91 47 91H104Q126 91 123 67Z', '#e38131')}
    ${path('M28 52Q19 58 26 71L103 74Q134 70 123 50Z', '#87355b')}
    ${path('M27 45L122 42L118 54L98 59L89 71L71 58H29Z', '#ffdc40', ink, 3.4)}
    ${path('M27 32Q8 50 29 53Q38 44 49 53Q64 61 74 50Q89 46 96 53Q115 64 119 51Q143 47 122 32Z', '#acfa50')}
    ${path('M23 38C23-4 128-7 126 38Q124 47 28 43Z', gold)}
    ${line('M36 29Q44 17 61 16M39 79L66 80', '#ffe597', 5)}
    ${line('M72 21L75 18M87 31L91 30M102 19L105 22M53 32L56 30', '#fffbdd', 4)}
  </g>${star(19, 29, 9)}${star(135, 57, 8)}`
}

function float() {
  return `
    ${line('M89 34L100 10L118 7', ink, 10)}${line('M89 34L100 10L118 7', teal, 5)}
    ${path('M39 37L53 91H96L109 37Z', pink)}
    ${paint('M51 46L87 87H95L98 73L70 46ZM51 66L70 88H55Z', cream)}
    ${path('M35 37Q27 26 44 23Q44 10 63 17Q74 2 88 16Q111 13 109 26Q124 27 116 38Z', cream)}
    ${path('M34 34H116V45H34Z', teal)}
    ${dot(73, 63, 16, violet, ink, 3.4)}${star(73, 63, 12)}
    ${dot(24, 55, 6, teal, ink, 3)}${dot(123, 64, 8, gold, ink, 3)}${star(23, 16, 9)}`
}

function iceCream() {
  return `<g transform="rotate(12 75 50)">
    ${path('M47 48L78 95L101 46Z', gold)}
    ${line('M61 60L86 71M70 77L91 54M69 56L91 61', '#af5833', 2.7)}
    ${path('M36 50Q24 27 52 22Q78 2 96 26Q126 25 113 51Q107 60 97 54Q94 77 84 60Q74 50 66 59Q58 77 52 54Q38 58 36 50Z', pink)}
    ${path('M49 29Q50 9 76 9T101 30Q90 39 81 29Q78 48 65 33Q59 27 49 29Z', teal)}
    ${line('M62 20L70 17M45 39L51 36', cream, 5)}
    ${line('M77 18L83 21M60 45L64 42M99 40L103 43', ink, 3)}
  </g>${star(25, 25, 11)}${star(116, 77, 9)}`
}

function tent() {
  return `
    ${flag(74, 5, teal)}
    ${path('M35 48L22 91H129L115 48Z', '#da395d')}
    ${paint('M45 50L38 89H55L59 50ZM92 50L95 89H111L105 50Z', cream)}
    ${path('M56 91Q72 76 75 50Q79 75 95 91Z', '#43254a')}
    ${path('M16 52Q51 47 75 21Q100 47 134 52Q127 67 111 58Q100 68 88 57Q74 70 62 57Q49 69 37 58Q22 68 16 52Z', pink)}
    ${paint('M41 54Q52 49 69 31L56 56Q48 62 41 54ZM81 32L109 54Q101 62 94 56Z', cream)}
    ${dot(75, 47, 11, gold, ink, 3.5)}${star(75, 47, 7)}
    ${star(29, 24, 9)}${star(119, 30, 8)}`
}

function castle() {
  return `
    ${flag(75, 4, '#aafa5d')}
    ${path('M54 85V42L75 20L96 42V85Z', violet)}
    ${path('M26 43H52L58 88H27ZM98 43H123V88H92Z', '#4bcbc7')}
    ${path('M19 48L38 14L58 48ZM92 48L111 14L131 48Z', pink)}
    ${line('M35 31L30 40M109 31L104 40', '#ffce8b', 3)}
    ${path('M46 57H57V64H67V57H82V64H92V57H104V91H46Z', gold)}
    ${path('M63 91V83C63 67 87 67 87 83V91Z', '#422347')}
    ${line('M39 59V69M112 59V69', ink, 5)}
    ${dot(75, 44, 8, cream, ink, 3)}${star(16, 62, 8)}${star(130, 23, 7)}`
}

function saucer() {
  return `<g transform="rotate(-12 75 50)">
    ${path('M39 53C34-10 116-10 111 53Z', teal)}
    ${line('M49 34Q54 20 68 17', '#d2ffda', 5)}
    ${path('M58 48C47 20 102 12 93 48Z', '#caff52', ink, 3)}
    ${dot(76, 39, 9, cream, ink, 3)}${dot(79, 40, 4, ink, 'none')}
    ${path('M46 61Q47 100 93 80L110 59Z', '#733b7b')}
    ${path('M35 44Q75 51 114 44Q164 60 112 69Q75 76 36 69Q-15 58 35 44Z', violet)}
    ${repeat(5, n => dot(29 + n * 23, 56 + (n % 4 ? 4 : 0), 5, n % 2 ? teal : gold, ink, 2.5))}
  </g>${star(21, 33, 12)}${star(121, 76, 11)}`
}

function exit() {
  return `
    ${path('M33 87V12H99V87H114V94H20V87Z', teal)}
    ${path('M44 21H90V86H44Z', '#21365a')}
    ${path('M44 22L71 11V94L44 86Z', '#9c78de')}
    ${dot(62, 58, 4, gold, ink, 2)}
    ${path('M80 44H108V30L138 53L108 76V62H80Z', '#bcff59')}
    ${line('M86 50H116', '#f7ffae', 3)}${star(20, 36, 8)}`
}

function monorail() {
  return `<g transform="rotate(-11 75 50)">
    ${line('M11 78H128M38 81V91M91 81V93', ink, 7)}
    ${path('M19 21H87Q105 21 134 54Q144 68 116 69H19Z', cream)}
    ${paint('M21 54H129L135 60L96 66H21Z', pink)}
    ${path('M78 29H93Q100 29 118 46H83Z', '#175077', ink, 3)}
    ${line('M89 33L98 41', teal, 3)}
    ${repeat(3, i => path(`M${26 + i * 17} 30h11v15h-11Z`, teal, ink, 2.7))}
    ${dot(122, 59, 5, gold, ink, 2.5)}
    ${line('M6 36H11M4 51H11', '#e7fff9', 4)}
  </g>`
}

function closed() {
  return `
    ${line('M42 43V86M109 43V86M29 88H55M95 88H122', ink, 10)}
    ${line('M42 43V83M109 43V83', '#5bcabe', 4)}
    ${dot(41, 28, 12, pink)}${dot(109, 28, 12, pink)}
    ${path('M16 36H134V65H16Z', gold)}
    ${repeat(4, i => paint(`M${18 + i * 29} 63l12-25h14l-12 25Z`, ink))}
    ${line('M20 40H128', '#fff8ba', 2.4)}${star(73, 18, 9)}`
}

function focus() {
  return `
    ${path('M43 14H115Q126 14 126 27V55Q126 66 114 66H102L86 82V66H43Q31 66 31 54V28Q31 14 43 14Z', cream)}
    ${line('M85 28H112M91 40H112M91 52H102', '#7a537d', 4)}
    ${line('M39 65L17 87', ink, 17)}${line('M39 65L17 87', pink, 9)}
    ${dot(58, 47, 27, teal, ink, 5)}${line('M40 42Q43 30 55 29', '#defff7', 4)}
    ${line('M47 48L55 56L71 37', ink, 6)}${star(134, 73, 9)}`
}

function bug() {
  return `
    ${repeat(9, i => `<g transform="rotate(${40 * i} 50 50)">
      ${line('M50 20V10', ink, 7)}${dot(50, 9, 6, '#d4fc55', ink, 3.8)}
    </g>`)}
    ${dot(50, 50, 33, '#6bc850', ink, 5)}
    ${paint('M21 53Q26 15 56 21Q83 24 79 56Q59 36 39 59Q33 62 21 53Z', '#c8f947')}
    ${dot(39, 45, 10, cream, ink, 3)}${dot(64, 43, 10, cream, ink, 3)}
    ${dot(43, 45, 4, ink, 'none')}${dot(60, 44, 4, ink, 'none')}
    ${line('M28 33L48 40M56 38L76 31', ink, 5)}
    ${path('M32 63Q52 51 70 61Q53 82 32 63Z', '#9b2755', ink, 3)}
    ${path('M38 61L44 68L49 59M56 58L60 66L65 60', cream, ink, 2)}
    ${dot(28, 52, 2.5, '#318d6a', 'none')}${dot(73, 56, 2, '#318d6a', 'none')}`
}

function heart() {
  return `
    ${path('M75 90C56 74 21 55 24 31C27 7 57 1 75 24C96 1 128 9 128 34Q128 59 75 90Z', pink, ink, 5)}
    ${paint('M42 56Q72 82 114 46Q100 67 75 85Z', '#c82455')}
    ${line('M36 33Q39 18 53 21M95 19Q104 15 111 21', '#ffcca0', 6)}
    ${line('M12 50H53L60 42L70 58L80 34L89 57L96 50H138', ink, 10)}
    ${line('M12 50H53L60 42L70 58L80 34L89 57L96 50H138', cream, 4)}`
}

function reaction() {
  return `
    ${path('M20 20L57 26L73 4L88 28L124 13L116 39L145 53L116 65L121 88L90 78L68 95L53 75L18 86L31 62L5 48L32 39Z', pink)}
    ${path('M67 12L103 13L83 41H102L51 89L64 56H46Z', '#ffd648')}
    ${line('M72 21L62 40', cream, 4)}${star(33, 48, 10)}${star(112, 62, 8)}`
}

function plan() {
  return `<g transform="rotate(-9 75 50)">
    ${path('M28 16H117V84H28Q20 78 20 65V29Q20 16 28 16Z', '#396d9c')}
    ${path('M29 15H39V84H29Q20 83 20 76V25Q20 15 29 15Z', teal)}
    ${line('M27 21V66', cream, 3)}
    ${dot(30, 78, 8, '#244267', ink, 3)}
    ${path('M68 26H84V42H100V58H84V74H68V58H52V42H68Z', cream, ink, 3)}
    ${path('M68 42H84V58H68Z', pink, ink, 3)}
    ${path('M96 90L101 71L132 36L144 47L113 81Z', gold)}
    ${line('M100 72L113 82', ink, 3)}
  </g>`
}

const designs: Record<string, (() => string)[]> = {
  entrance: [entrance], cafe: [burger, float, iceCream], ride: [wheel, rollercoaster, carousel],
  attraction: [tent, castle, saucer], exit: [exit], transport: [monorail], back: [closed],
  focus: [focus], disease: [() => `<g transform="translate(25)">${bug()}</g>`],
  heart: [heart], reaction: [reaction], plan: [plan],
}

export function tileArt(kind: string, variant = 0): string {
  const variants = designs[kind] ?? designs.back!
  return wrap(variants[Math.abs(variant) % variants.length]!())
}

function helmet(accent: string, head: string) {
  return `
    ${path('M12 82V42H88V82L70 96H30Z', accent)}
    ${dot(50, 45, 41, '#285475', ink, 5)}
    ${dot(50, 45, 36, '#80e7e5', 'none')}
    ${path('M12 42H5V64H15L20 57V47ZM88 42H95V64H85L80 57V47Z', accent, ink, 4)}
    ${head}
    ${path('M20 74Q50 91 80 74L77 88Q50 99 23 88Z', accent, ink, 4)}
    ${path('M40 84H60V95H40Z', '#d2fbfc', ink, 3.2)}
    ${line('M47 88V92M53 88V92', ink, 2.4)}
    ${line('M14 30Q18 19 29 13M34 10L37 9', '#ecfff7', 4.5)}`
}

function face(skin: string, hair: string, expression: string, accent: string, offset = 0) {
  return helmet(accent, `
    ${path('M22 48C16 9 81 8 79 48Q90 50 83 63L77 65Q72 81 50 81Q28 81 23 64Q14 61 16 53Q16 49 22 48Z', skin, ink, 4)}
    ${paint('M24 59Q37 79 65 72Q72 71 76 63Q72 79 51 79Q27 79 24 59', '#b334452b')}
    ${hair}
    ${dot(39, 49, 11, '#fffce9', ink, 3.4)}
    ${dot(63, 48, 11.3, '#fffce9', ink, 3.4)}
    ${dot(40 + offset, 49, 3.5, ink, 'none')}${dot(63 + offset, 48, 3.5, ink, 'none')}
    ${line('M51 53L54 59L50 60', ink, 2.5)}
    ${expression}`)
}

function bloom() {
  return `
    ${path('M9 85Q16 67 18 39C20 11 34 4 52 5Q79 7 82 30Q85 63 94 85Q84 98 68 88Q56 99 41 91Q26 99 9 85Z', '#4bbdbf', ink, 5)}
    ${paint('M21 57Q31 71 40 77Q75 84 80 61Q80 13 54 11Q23 8 21 57Z', '#9dede0')}
    ${line('M29 27L34 20M43 16L48 15M21 74L19 80', '#defef1', 5)}
    ${path('M12 37H43L45 56H16ZM55 37H89L85 56H57Z', '#e3fff6', ink, 4)}
    ${line('M44 43H55M29 40L30 44M71 40L70 44', ink, 4)}
    ${dot(33, 48, 4, ink, 'none')}${dot(67, 47, 4, ink, 'none')}
    ${path('M31 70Q49 65 69 70Q65 86 48 82Q36 82 31 70Z', '#ad3260', ink, 3)}
    ${path('M49 61Q67 54 79 70Q56 70 50 67Q37 73 21 71Q31 56 49 61Z', '#fff8dd', ink, 3)}
    ${line('M44 77H56', cream, 3)}`
}

function explorer(id: string) {
  switch (id) {
    case 'morty':
      return face('#ffca99',
        path('M21 49C5 18 34 9 51 11C82 12 86 35 78 49Q66 29 45 30Q26 31 21 49Z', '#9d5834') +
        line('M30 23Q40 16 51 18', '#e59851', 4),
        line('M29 36L40 32M60 33L70 36M42 70Q53 62 61 69', ink, 3.5), '#ffe752', -3)
    case 'annie':
      return face('#ffc9a9',
        path('M20 53C9 42 21 19 30 18Q38 4 57 11Q73 8 84 33Q88 42 78 54L73 33L51 34L43 24L39 35L27 36Z', '#ffd669') +
        line('M24 26Q49 8 77 25', '#b373d8', 5) +
        dot(24, 27, 8, teal, ink, 3) + star(24, 27, 5),
        line('M26 41L32 44M70 42L77 39M41 66Q53 77 63 65', ink, 3.5) +
        line('M29 60L34 61M69 60L73 59', '#ee766f', 3), '#cf9dff', 2)
    case 'bloom': return bloom()
    case 'rick':
      return face('#dbc5a0',
        path('M19 54L7 36L20 35L14 17L31 23L32 5L46 16L57 3L61 19L80 9L75 28L93 27L83 48L78 61Q77 32 55 30Q28 26 19 54Z', '#8dd8ff', ink, 4),
        path('M26 39Q44 26 75 37L74 43Q53 36 28 45Z', '#9adeff', ink, 3) +
        line('M29 48H49M53 47H73M38 69Q51 63 62 67', ink, 3.4) +
        path('M43 69Q42 81 48 76L51 69Z', '#a8eb60', ink, 2), '#eaf5fc', -1)
    case 'poncho':
      return face('#c98552',
        path('M17 51V24Q43 1 77 16L85 38L76 54L69 32L32 33Z', '#1d293d') +
        path('M15 27L22 17L77 15L86 29L80 35L18 37Z', '#e56a49', ink, 3.5) +
        line('M36 21L31 33M49 21L44 33', gold, 3),
        line('M28 37L45 41M58 41L73 37', ink, 4) +
        path('M27 61Q44 68 50 64Q64 68 74 61Q70 79 51 81Q32 78 27 61Z', '#362039', ink, 3) +
        line('M41 70L58 70', cream, 3), '#ff7154', -2)
    default:
      return face('#ae6746',
        path('M18 46C9 14 29 6 50 13Q75 3 84 33L79 48Q70 41 66 29Q37 39 18 33Z', '#44294d') +
        path('M17 26Q31 8 54 11Q75 14 82 27L65 32L42 26Z', '#70d085') +
        dot(47, 20, 7, gold, ink, 3) + star(47, 20, 5),
        line('M41 65Q54 77 64 63M31 35H44M60 36L72 34', ink, 3.5) +
        line('M24 51V64L35 69', '#10435c', 4) + dot(36, 69, 4, teal, ink, 2), '#9aeb67')
  }
}

export function pawn(id: string): string {
  return wrap(id === 'bug' ? bug() : explorer(id), 100)
}
