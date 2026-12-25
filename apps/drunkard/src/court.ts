const ink = '#182d3b'
const ivory = '#fff9eb'
const scarlet = '#b93335'
const gold = '#ddb260'
const blue = '#41637b'
const steel = '#9db7c2'
const skin = '#ffedcd'
const ochre = '#b87941'

function shape(d: string, fill: string, width = 1.45, stroke = ink): string {
  return `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`
}

const line = (d: string, stroke = ink, width = 1) => shape(d, 'none', width, stroke)
const dot = (x: number, y: number, r: number, fill: string, width = 1) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${ink}" stroke-width="${width}"/>`
const gem = (x: number, y: number, w: number, h: number, fill: string) =>
  shape(`M${x} ${y - h}l${w} ${h} -${w} ${h} -${w} -${h}Z`, fill, 1)

// The central fold joins both sleeves. Each half has its own face and regalia.
function doublet(main: string, trim: string) {
  return [
    shape('M5 75Q7 67 15 62L27 52Q35 48 43 47L63 43 81 49Q92 52 95 75Z', main, 2),
    shape('M36 49L52 69 66 44 79 48 62 75H35L24 55Z', trim),
    shape('M27 52L46 75H37L19 58Z M67 44L51 75H60L75 46Z', gold),
    line('M24 55L41 75 M71 46L55 75', ivory, 1.35),
    shape('M74 75Q72 55 82 50Q95 53 95 75Z', main, 1.7),
    line('M78 75Q76 59 83 52M83 75Q81 61 85 53M89 75Q89 62 87 56', trim, 3.2),
    shape('M75 64Q84 59 93 62L94 68Q83 65 74 71Z', gold, 1.25),
    line('M78 66Q85 63 92 65', ink, 1),
    gem(84, 65, 2.4, 2.7, scarlet),
  ].join('')
}

function hand(main: string) {
  return [
    shape('M22 64L32 72 33 75H8L10 69Z', main),
    shape('M7 68Q14 71 21 62L26 66Q22 73 12 74L8 73Z', ivory),
    line('M12 72L10 70M16 71L14 69M20 69L18 67M23 66L21 65'),
    shape('M9 58Q5 58 6 62Q4 64 6 66Q5 69 9 70Q17 71 21 64L20 60Q19 56 16 56L13 58Z', skin),
    line('M6 62L13 63M6 66L12 66.5M7 59L14 60'),
    shape('M19 66Q24 62 19 55Q17 52 15 53L11 58Q10 61 13 61L16 59Q15 62 17 64', skin, 1.3),
  ].join('')
}

function sword() {
  return [
    shape('M8 51L7 13 12 3 17 13 16 51Z', ivory, 1.8),
    shape('M12 6V51H16L17 13Z', steel, 1),
    line('M10 15V37M14 13V27', ink, .75),
    shape('M9 53H15V70H9Z', gold),
    shape('M3 50L8 51 12 48 17 51 23 49 24 53 16 55H8L2 54Z', gold),
    gem(12, 52, 2.3, 3.2, scarlet),
  ].join('')
}

function king(main: string, trim: string) {
  return [
    doublet(main, trim),
    shape('M36 40L63 32Q79 39 85 52L69 63 52 65Z', ink),
    shape('M54 43Q71 36 83 48Q94 50 95 62Q78 55 69 63L56 60Z', steel, 1.7),
    shape('M64 49Q76 40 87 51Q92 54 92 57Q81 52 70 57Z', blue),
    line('M70 49Q78 46 86 52M59 56L70 60', ivory, 1.4),
    dot(75, 58, 1.45, gold), dot(83, 57, 1.45, gold), dot(90, 59, 1.45, gold),
    shape('M77 46L54 75H41L68 42Z', gold),
    shape('M72 46L49 75H45L68 45Z', scarlet, .85),
    dot(62, 59, 5.7, ink), gem(62, 59, 4.2, 4.8, gold), dot(62, 59, 1.65, scarlet, .5),
    shape('M43 14Q65 9 68 22Q74 24 71 31Q79 38 73 42Q75 49 64 48Q55 57 43 45Z', ink),
    line('M60 18Q71 20 65 29Q59 35 58 29M66 31Q73 25 68 23M70 34Q77 39 69 40Q65 40 66 36M61 35Q52 42 61 45Q67 46 66 42', gold, 1.6),
    shape('M32 14Q27 19 29 26L30 28 23 35Q22 37 28 37L27 40 29 42 29 46Q32 50 46 48L55 32 52 16Z', skin, 1.75),
    shape('M45 18Q47 27 44 32L40 40 46 43 55 31 54 17Z', gold, 0),
    shape('M47 22Q54 30 49 32Q45 34 48 41L54 36Q52 31 56 30L61 23 62 15Z', ink),
    shape('M48 33Q52 26 55 30Q57 33 51 38L49 37', skin, 1.1),
    line('M50 33Q54 29 52 34M30 33L27 35H29M41 25L45 28M40 23L45 25', ochre, .95),
    shape('M29 25Q33 22 40 26L39 27 31 26Z', ink, .7),
    line('M30 29Q34 26 39 30L34 31M37 33L42 31', ink, 1.1),
    dot(32.8, 29.5, 1.55, ink, 0),
    shape('M44 31Q44 41 37 43L30 42Q31 46 26 46Q24 49 28 52Q32 55 24 62Q37 63 43 58Q52 59 53 50Q60 47 54 38L49 40 47 33Z', ink),
    shape('M28 37Q37 34 40 38Q43 40 44 36Q47 42 40 42L30 39 25 41Z', ink, .9),
    line('M31 38Q38 38 41 40M30 45Q36 47 38 43M31 49Q35 55 29 59M42 44Q46 51 36 58M48 41Q54 49 44 54', gold, 1.15),
    line('M29 41Q33 40 36 42', scarlet, 1.7),
    shape('M29 20L25 5 35 12 40 3 48 11 56 2 61 11 69 6 64 21Z', gold, 1.75),
    shape('M29 21L28 16Q45 12 65 16L64 22Q45 18 29 21Z', main, 1.3),
    gem(40, 11, 2.4, 3.5, ink), gem(56, 10, 2.4, 3.8, scarlet),
    gem(46, 17.5, 3.7, 3.2, ivory), dot(34, 18, 1.6, gold), dot(59, 18, 1.6, gold),
    sword(), hand(main),
  ].join('')
}

function rose() {
  return [
    line('M14 60Q15 45 11 30', ink, 2.3),
    shape('M14 50Q4 49 3 39Q14 40 14 50Z M14 45Q14 36 22 36Q22 43 14 45Z', blue),
    line('M6 42L12 48M17 42L20 38', ivory, .85),
    ...Array.from({ length: 5 }, (_, i) =>
      `<g transform="rotate(${i * 72} 11.5 26)">${shape('M11.5 26C1 20 8 14 11.5 18C16 14 21 21 11.5 26Z', scarlet, 1.2)}</g>`),
    dot(11.5, 26, 4.1, gold, 1.25), dot(11.5, 26, 1.6, ink, 0),
  ].join('')
}

function queen(main: string, trim: string) {
  return [
    doublet(main, trim),
    shape('M42 12Q73 7 76 25Q80 39 91 47L79 48 73 56 51 42Z', trim, 1.7),
    line('M64 16Q74 24 74 34L82 45M67 28Q66 39 76 45', gold, 2),
    shape('M33 16Q28 19 29 27L23 34Q23 35 28 36L27 38 29 40Q27 45 31 46Q35 47 39 45L37 53 48 63 61 48 52 38 55 18Z', skin, 1.65),
    shape('M39 45Q48 42 51 35Q48 46 38 50Z', ochre, 0),
    line('M38 45Q45 43 49 38M31 25Q36 22 41 26', ink, 1.15),
    line('M29 28Q34 31 39 27M31 29L29 27M33 29L32 27', ink, 1.25),
    line('M29 32L27 34H29M38 32L42 30', ochre, .9),
    shape('M26 38Q28 36 30 38L34 37Q31 42 27 40L28 39Z', scarlet, .6, scarlet),
    line('M27 39L32 38', ink, .75),
    shape('M31 18Q45 16 47 26L48 35 53 36Q58 47 64 46Q60 54 70 57Q74 50 71 44Q66 40 68 34Q72 17 56 12Z', ink),
    line('M37 16Q51 17 52 28Q53 32 57 30Q62 28 57 24M48 16Q60 16 63 27Q65 35 57 35Q53 35 55 32M60 38Q58 41 63 42Q68 43 66 37M66 46Q63 52 69 53', gold, 1.65),
    shape('M17 55Q19 49 23 50Q26 43 31 49Q34 45 38 49L47 59 56 47Q60 43 63 48Q69 44 70 51Q77 50 76 57L53 72 45 71Z', ivory),
    line('M23 50L37 61M30 48L40 58M36 49L42 56M57 48L54 56M64 48L57 58M70 51L59 61', blue, 1.1),
    shape('M25 55L47 67 69 54 66 60 49 75 29 65Z', gold),
    ...Array.from({ length: 9 }, (_, i) => dot(29 + i * 4.7, 56 + Math.sin(i * Math.PI / 8) * 7.8, 2.15, ivory, .85)),
    gem(48, 65, 5.6, 6.5, scarlet), gem(48, 65, 2.5, 3.5, ivory),
    dot(49, 35, 2.2, gold), gem(49, 41, 3, 4.5, ivory),
    shape('M30 18L26 8 36 12 39 3 46 10 54 2 58 10 66 6 64 18Q46 14 30 18Z', gold, 1.7),
    shape('M29 20L29 15Q48 10 65 14L64 20Q50 16 29 20Z', main, 1.2),
    ...[33, 39, 54, 60].map((x, i) => dot(x, [17, 15.8, 15.3, 16.3][i]!, 1.55, ivory, .85)),
    gem(46.4, 15, 4.8, 5.5, gold), gem(46.4, 15, 2.5, 3.2, scarlet),
    rose(), hand(main),
  ].join('')
}

function jack(main: string, trim: string) {
  return [
    doublet(main, trim),
    shape('M28 50L34 44 56 38 69 48 49 63Z', ivory, 1.6),
    line('M31 49L46 58M64 48L51 58M36 47L46 54', blue, 1.2),
    shape('M30 20L28 29 23 35Q22 36 28 37L27 40 29 42Q28 47 34 47L39 46 39 51 49 55 61 44 51 30 53 17Z', skin, 1.7),
    shape('M38 46Q45 44 50 36L51 42 39 50Z', ochre, 0),
    line('M31 27Q35 24 41 27M30 30Q34 27 38 30L34 31M38 46Q44 44 46 41', ink, 1.2),
    line('M30 34L27 35H29M39 33L43 31', ochre, .95),
    dot(33, 30, 1.4, ink, 0),
    line('M28 40Q33 40 35 38', scarlet, 1.55),
    shape('M39 21Q46 21 45 30L49 34Q44 42 51 45Q56 51 62 46Q73 49 70 40Q81 35 72 27Q72 18 62 18Z', ink, 1.65),
    line('M50 22Q60 29 58 36Q54 42 52 37M64 22Q72 30 65 37Q61 41 60 36M55 44Q63 47 64 41M67 40Q71 43 68 45M70 27Q77 32 71 36', gold, 1.4),
    shape('M45 33Q47 28 51 30Q54 34 49 37L46 36', skin, 1),
    line('M47 33Q51 30 49 34', ochre, 1),
    shape('M23 23Q16 14 28 10Q44 1 61 8Q79 11 72 22L61 26 43 21Z', main, 1.8),
    line('M25 17Q31 10 42 10M32 16Q37 11 51 10M62 15Q60 10 53 9', gold, 1.35),
    shape('M23 25L21 20Q43 13 67 20L63 26Q42 18 23 25Z', gold),
    line('M25 22Q45 16 63 23', ink, .95),
    shape('M62 21Q66 9 77 5Q90 -1 97 6Q87 5 84 11L79 12 82 14Q77 19 70 18L71 20Z', ivory, 1.45),
    line('M61 23Q70 10 90 5M72 14L75 10M77 11L84 10M80 9L83 5M69 17L76 15', blue, 1.05),
    dot(62, 21, 5.3, ink), gem(62, 21, 4, 4.2, gold), dot(62, 21, 1.4, scarlet, .5),
    shape('M20 56L32 49 67 75H45Z', gold),
    shape('M25 56L30 53 60 75H51Z', trim, .8),
    ...[0, 1, 2].map(i => gem(34 + i * 9, 59 + i * 6.7, 2.4, 2.8, ivory)),
    shape('M9 18H14V69H9Z', gold),
    line('M12.5 21V50', ochre, 1.3),
    shape('M11.5 3L18 17 14 23H9L5 17Z', steel),
    shape('M11.5 4V22L5 17Z', ivory, 1),
    shape('M5 21H18L17 26H6Z', main),
    line('M4 27H18', gold, 2.1),
    hand(main),
  ].join('')
}

export function court(rank: number, red: boolean): string {
  const main = red ? scarlet : blue
  const trim = red ? blue : scarlet
  const portrait = rank === 13 ? king(main, trim) : rank === 12 ? queen(main, trim) : jack(main, trim)
  const belt = shape('M5 73H95V77H5Z', gold, 1.4)
    + shape('M36 75L50 69 64 75 50 81Z', ink, 1)
    + gem(50, 75, 5, 4.5, ivory) + gem(50, 75, 2.5, 2.6, scarlet)
  return `<g stroke-linecap="round" stroke-linejoin="round"${red ? '' : ' transform="translate(100 0) scale(-1 1)"'}>
    ${portrait}<g transform="rotate(180 50 75)">${portrait}</g>${belt}</g>`
}
