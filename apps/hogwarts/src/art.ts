// The same illustration can appear several times on one table. No shared SVG IDs.
const ink = '#161a32'
const ivory = '#fff0bd'
const gold = '#e6ae4b'
const brass = '#9b5b2b'
const jade = '#2c9383'
const wine = '#933149'
const plum = '#67558e'
const blue = '#4569a0'
const frost = '#a4e7e4'
const white = '#fff8dd'
const skin = '#f6c395'
const shade = '#c87a65'
const chestnut = '#60333a'
const svg = (body: string, width = 144) =>
  `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 ${width} 100"
  fill="none" stroke="${ink}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`
const path = (d: string, color: string, edge = ink, weight = 2) =>
  `<path d="${d}" fill="${color}" stroke="${edge}" stroke-width="${weight}"/>`
const line = (d: string, color = ink, weight = 2) => path(d, 'none', color, weight)
const flat = (d: string, color: string) => path(d, color, 'none')
const dot = (x: number, y: number, r: number, color: string, edge = 'none', weight = 2) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" stroke="${edge}" stroke-width="${weight}"/>`
const group = (transform: string, shape: string) => `<g transform="${transform}">${shape}</g>`
const repeat = (count: number, draw: (n: number) => string) =>
  Array.from({ length: count }, (_, i) => draw(i)).join('')
const star = (x: number, y: number, r: number, color = ivory) =>
  group(`translate(${x} ${y}) scale(${r / 10})`, flat('M0-12Q1-2 9 0Q1 2 0 12Q-1 2-9 0Q-1-2 0-12Z', color))

// Portrait medallions. The shoulders follow the lower arc of the enamel setting.
function setting(hue: string) {
  return dot(50,50,48,ink,brass,1.5) + dot(50,50,46,hue,gold,2.1) +
    repeat(18, i => group(`rotate(${i * 20} 50 50)`, flat('M48 6L50 40L53 6Z', '#fffad317'))) +
    dot(50,50,38,'none','#ffe7a66e',.9) + dot(50,50,42,'none',ivory,.7) +
    star(13,49,4) + star(85,39,4.5) + star(78,20,2.3) + star(19,31,2.3) +
    dot(16,60,1,white) + dot(82,57,1.4,white)
}
function shoulders(house: string) {
  return path('M17 79Q20 72 39 68L40 58H60L61 68Q80 72 83 79Q50 112 17 79Z', '#293450') +
    path('M40 57H60V72L50 80L40 72Z', shade) +
    path('M38 66L50 75L62 66L66 74L50 90L34 74Z', white) +
    path('M45 77L50 74L55 77L53 81L57 93Q50 95 43 93L47 81Z', house, ink, 1.5) +
    line('M46 86L53 83M45 92L54 88', gold, 2.4) +
    path('M38 65L27 71L33 75L27 79L45 92ZM62 65L73 71L67 75L73 79L55 92Z', '#455373') +
    line('M30 71L36 68L40 82M70 71L64 68L60 82', '#9dabc0', 1.2)
}
function face(villain: boolean, blush: boolean) {
  return path('M30 39Q22 35 23 45Q24 53 31 52M70 39Q78 35 77 45Q76 53 69 52', shade) +
    path('M28 34C28 17 72 17 72 34L70 50Q69 61 55 68Q50 71 45 68Q31 61 30 50Z', skin) +
    flat('M29 36L31 49Q32 59 44 66L54 68Q67 62 69 51L71 32L64 30Q68 57 53 62Q45 66 36 53L34 39L44 36L50 31L59 36L68 38L69 25L31 27Z', '#d58a70') +
    line(villain ? 'M34 38L45 41M55 41L66 38' : 'M34 40Q38 37 44 39M56 39Q62 37 66 40', '#61323a', 2.3) +
    [40,60].map(x => dot(x,46,3.2,ink) + dot(x-.8,44.9,1,white)).join('') +
    line('M50 47L48 52L51 53', '#a85041', 1.65) +
    line(villain ? 'M45 60Q50 57 55 59' : 'M44 57Q50 61 56 57', chestnut, 1.9) +
    (blush ? dot(37,52,3.3,'#ec826677') + dot(63,52,3.3,'#ec826677') : '')
}
function student(id: string) {
  const scarf = path('M29 69Q51 76 69 66L69 77Q53 88 31 80Z', wine) +
    path('M61 77L73 87L63 92L53 81Z', wine) +
    line('M38 73L39 80M54 73L56 80M58 84L66 81', gold, 4)
  const hair: Record<string, string> = {
    harry: path('M27 44L21 33L26 33L24 25L30 26L27 20L40 19L37 13L50 16L55 10L63 18L68 16L70 23L78 25L74 31L77 37L70 43L68 35L58 29L61 35L50 30L42 36L43 31L32 39L31 46Z', '#242138') +
      flat('M30 29L38 23L35 22L48 22L43 25L51 24L39 29L41 26ZM53 19L61 22L65 29Z', '#535474') +
      line('M54 34L51 38L55 37L53 41', '#af4237', 1.5) +
      dot(39,46,8.5,'#fff5ce20',ink,2.5) + dot(61,46,8.5,'#fff5ce20',ink,2.5) +
      line('M47 45Q50 42 53 45M26 42L30 44M70 44L74 42', ink, 2.4) +
      line('M33.5 44L37 41M55 44L59 41', white, 1.4) + scarf,
    ron: path('M27 43L21 34L26 34Q18 19 41 16L39 12L52 15Q64 9 70 21L76 23L73 26Q79 34 71 46L67 32L61 27L55 36L55 30L40 37L43 31L32 37L30 46Z','#be522b') +
      flat('M27 30Q29 19 46 20L37 24L47 22L31 31L36 26ZM45 29L54 18L63 18L57 23L60 21L55 28L56 22Z','#ff9d41') +
      [35,39,43,57,61,65].map((x,i) => dot(x,51 + i % 2 * 2,1.05,'#b0563c')).join('') +
      line('M37 67L27 73M63 67L73 73', gold, 2),
    hermione: path('M26 48C19 42 19 34 24 30C20 22 31 15 37 16Q44 8 51 15Q67 10 70 22Q82 24 76 35L72 45L67 38L63 30L65 37L55 31L54 35L43 29L45 35L33 32Z','#7e4036') +
      flat('M25 32Q25 23 37 20L31 29L33 23ZM36 28Q46 12 51 20L45 20L43 26L41 22ZM53 19Q66 15 68 29L62 22L63 26Z','#c37c45') +
      line('M34 44L37 46M66 44L63 46',ink,1.8) +
      line('M24 37Q16 45 22 52T21 65L27 62M73 33Q82 38 76 49T80 63L75 67', '#b97444', 2),
    neville: path('M27 40C19 29 28 17 43 15L54 17Q67 12 73 26L74 42L68 39L63 29L60 34L49 30L41 35L41 31L31 37L30 44Z','#633b35') +
      flat('M28 32Q30 19 46 19L37 24L47 21L35 30L36 26ZM53 21Q65 15 70 29L63 23L65 29Z','#a96c41') +
      path('M27 76Q30 68 37 77Q39 83 31 86Z', jade) + line('M24 79L33 84',ivory,1.4),
    draco: path('M27 44Q18 23 37 16Q50 8 63 18Q77 20 73 43L68 39L64 26Q55 35 31 32L31 42Z', '#f7ddb0') +
      flat('M28 29Q33 16 53 16L36 24L57 17Q51 25 28 29M62 20Q71 22 71 34Z', white) +
      line('M34 30Q51 28 58 22M66 26L70 35','#bb8955',1.5),
  }
  const waves = path('M49 15Q34 7 28 22Q12 25 19 42Q10 51 18 58Q9 75 28 78L52 70L73 78Q92 76 82 59Q91 47 81 41Q86 22 71 23Q68 9 49 15Z','#633339')
  return (id === 'hermione' ? waves : '') + shoulders(id === 'draco' ? jade : wine) +
    face(id === 'draco', id !== 'draco') + (hair[id] ?? '')
}

function professor() {
  return shoulders(plum) + face(true, false) +
    path('M27 40Q17 33 23 26Q19 17 37 16Q49 5 64 16Q77 16 75 27Q81 34 72 40L61 33L47 32Z',plum) +
    path('M22 30Q43 20 73 21L75 27Q50 30 28 39Z','#9576b0') +
    line('M30 21Q42 15 60 17M41 14L53 18M34 30L54 25L69 24', '#d9b3d4', 1.8) +
    path('M50 29L55 34L50 40L45 34Z',gold) +
    line('M35 42L38 43M62 43L65 42M44 55L40 59M56 55L59 59', '#98584c', 1.3) +
    path('M36 72L50 78L64 72L61 85L50 81L39 85Z',plum) + dot(50,79,4,gold,ink,1.4)
}
function duo() {
  const thug = (color: string) => path('M19 93V76Q19 68 40 65L61 65Q81 68 81 76V93Z', '#223543') +
    path('M38 64L50 72L61 64L59 81L50 88L41 81Z', jade) + face(true, false) +
    path('M27 44Q14 15 42 15Q65 6 73 24L73 42L66 33L65 28L55 32L42 30L34 34L32 42Z',color) +
    line('M35 23L48 20M38 26L58 20','#e3b97866',2)
  return group('translate(-3 11) scale(.66)',thug('#6b4034')) +
    group('translate(38 17) scale(.62)',thug('#382c34')) +
    path('M15 71L36 74L50 68L66 77L85 72L82 81Q49 111 18 81Z','#213844') +
    path('M50 70L57 81L50 91L43 81Z',jade,gold,1.6)
}

const enamel: Record<string, string> = {
  harry: '#285583', hermione: '#783259', ron: '#824332', neville: '#266b62',
  draco: '#145756', quirrell: '#4c325e', crabbe: '#3b465b',
}
export function portrait(id: string): string {
  const body = id === 'quirrell' ? professor() : id === 'crabbe' ? duo() : student(id)
  return svg(setting(enamel[id] ?? '#495c79') + body +
    dot(50,50,45,'none',ink,2.5) + dot(50,50,46.6,'none',gold,1.7) +
    line('M14 21Q27 4 48 3M85 80Q74 94 52 97', ivory, 1.3) +
    path('M46 94L50 90L54 94L50 98Z',gold,ink,1.4),100)
}

function halo(color: string) {
  return path('M17 51Q41 44 43 23Q72 1 101 23Q103 44 127 51Q103 57 101 77Q72 99 43 77Q41 57 17 51Z',ink,gold,1.3) +
    dot(72,50,45,ink,gold,1.2) + dot(72,50,42,color,ivory,1.2) +
    repeat(12,i => group(`rotate(${i * 30} 72 50)`,flat('M67 9L72 42L77 9L72 15Z','#ffffff21'))) +
    dot(72,50,34,'none','#fffad34d',1) + star(30,50,5) + star(114,50,5) +
    star(43,25,3.8) + star(104,65,4.2) + star(89,20,2.4) + star(47,76,3) +
    dot(39,60,1.3,white) + dot(97,75,1,white)
}
function bird(red: boolean) {
  const plumage = red ? '#42536d' : '#91604a'
  return halo(red ? '#417369' : '#495c88') +
    path('M60 67L40 88L64 80L72 66Z',plumage) +
    line('M39 79Q83 81 108 69',ink,5) + line('M39 78Q83 80 108 68',brass,2) +
    line('M66 63L64 77M77 63L76 76', gold, 3) +
    path('M90 39L106 43L89 47Z',gold) +
    path('M46 69Q53 57 57 37C62 14 95 19 96 39Q93 56 89 61Q76 81 46 69Z',plumage) +
    flat('M94 41Q93 66 73 70Q66 57 73 48Q84 47 94 41Z',red ? '#f48544' : ivory) +
    path('M71 41Q83 60 41 72Q44 65 54 50Q61 41 71 41Z',red ? '#687f91' : '#bf8751') +
    line('M50 63L63 52M58 62L69 54',ivory,1.8) +
    dot(85,36,5,ink,ivory,1.3) + dot(84,34,1.6,white) +
    flat('M75 26L84 29L69 31L61 38Q63 27 75 26Z',red ? '#96b5bc' : '#e2b471')
}
function owl(snow: boolean) {
  const base = snow ? white : '#bd8054', wing = snow ? '#c1d9df' : '#824833'
  return halo(snow ? '#4868a3' : '#524879') +
    path('M48 82Q43 60 55 42H89Q105 57 95 83L84 76Q72 85 60 76Z',wing) +
    path('M55 48Q51 76 72 83Q93 76 89 48Z',base) +
    line('M59 66L63 69L67 66M69 72L72 75L75 72M77 66L81 69L85 66',snow ? '#7b8fa7' : chestnut,2) +
    path('M44 21L59 24Q72 18 85 24L100 21L96 34Q102 56 72 64Q42 56 48 34Z',base) +
    flat('M52 29L67 31L72 38L77 31L93 29L85 52L72 57L59 52Z',wing) +
    [60,84].map(x => dot(x,41,9, gold,ink,2.4) + dot(x,41,5,ink) + dot(x-2,39,1.6,white)).join('') +
    path('M67 48L72 45L77 48L72 56Z',gold) +
    line('M52 73L50 77M92 73L94 77', base, 2.4)
}
function teacher(beard: string, coat: string, head: string) {
  return halo(coat) + path('M39 75Q42 59 59 58H85Q101 59 105 75L91 85L72 89L53 85Z',coat) +
    line('M53 62L48 75M91 62L96 75',gold,2.5) +
    path('M51 34Q72 19 93 34L88 64L72 74L56 64Z',skin) +
    path('M53 44L62 55L71 51L82 55L91 44Q98 62 88 78L88 72L79 85L78 80L71 91L65 80L64 85L55 72L55 78Q45 61 53 44Z',beard) +
    line('M57 61L63 72M86 61L80 74M73 67V82','#e3b781',1.8) +
    line('M59 42L67 41M77 41L85 42',beard,3) +
    dot(64,46,2,ink) + dot(80,46,2,ink) + line('M72 46L69 52H74',shade,1.5) +
    line('M67 58Q72 62 77 58',ink,1.8) + head
}

const wing = path('M58 48Q35 19 5 25L17 32L8 33L22 40L16 43L30 49L26 52L54 56Z',white) +
  line('M16 30Q42 37 53 49M24 39L48 49M31 48L42 51','#b08856',1.6)
const snitch = wing + group('translate(144) scale(-1 1)',wing) +
  dot(72,52,19,gold,ink,2.5) + dot(72,52,14,'none',brass,2) +
  path('M55 46Q72 60 89 46L86 54L72 63L58 54Z',ivory,brass,1.7) +
  dot(72,55,5,gold,brass,1.7) + star(66,41,6,white)
const chest = path('M38 61L40 26Q72 15 104 26L106 61Z',chestnut) +
  path('M45 51L46 31Q72 23 98 31L99 51Z','#3c2732',gold,1.6) +
  path('M43 49H101L111 64L106 81L38 81L33 64Z','#a54438') +
  path('M34 65L45 49H99L110 65Z',ink,gold,1.8) +
  dot(51,57,9,'#5b6780',ink) + dot(93,57,9,'#5b6780',ink) +
  dot(72,54,13,'#c84c39',ink) + line('M62 50Q68 45 76 46','#ffb467',2) +
  path('M34 65H110L106 81H38Z','#723436') +
  line('M46 66V80M98 66V80M43 29V45M101 29V45',gold,3) +
  path('M67 65H77V74L72 77L67 74Z',gold) + dot(72,70,2,ink)
const ringKey = group('rotate(39 72 50)',
  path('M68 45H76V71H87V80H80V76H76V84H68Z', gold) +
  dot(72,33,16,gold,ink,2.7) + dot(72,33,9,'#823144',ink,2) +
  line('M70 52V79M60 30Q63 20 73 20',ivory,2.4) +
  path('M64 49H80V55H64Z',gold) + star(72,33,6))
const wand = path('M39 82L78 43L81 46L45 89Z','#8c462c') +
  path('M36 80L49 69L57 77L46 90Z',chestnut) +
  line('M49 73L53 77M44 78L48 82M40 82L44 86',gold,2.5)

function alley() {
  const block = (x: number, y: number, roof: string, wall: string, lean: number) =>
    group(`translate(${x} ${y}) skewX(${lean})`,
      path('M-16 0H16V45H-16Z',wall) +
      path('M-20 1L0-21L20 1H12L10-2L7 1Z',roof) +
      path('M-13-7V-20H-7V-14Z',ink) +
      line('M-15 17H16M-12 20H13M-10-6L-1-16L7-8',gold,1) +
      [-8,7].map(i => path(`M${i-3} 5h7v8h-7z`,ivory) + line(`M${i} 5v8`, brass,.8)).join('') +
      path('M-12 26H11V39H-12Z','#f0a459') +
      line('M-5 27V39M4 27V39',ink,1.3) +
      path('M-18 25L-14 19H15L19 25Z', roof))
  return flat('M0 0H144V100H0Z','#21335a') +
    dot(75,26,17,ivory) + dot(82,20,16,'#21335a') +
    star(53,12,2.4) + star(85,31,2.5) + star(98,10,2) +
    flat('M0 51L28 35L41 40L46 24L52 44L57 34L64 46L71 38L76 46L84 41L91 24L100 40L109 32L120 55L144 31V100H0Z','#51618a') +
    flat('M0 60H144V100H0Z','#3c4259') +
    flat('M68 57H80L128 100H24Z','#9a7661') +
    line('M6 97L70 60L43 99M131 95L77 61L100 98M63 99L72 63M79 70L82 78M89 87L95 99','#d6985f',1.8) +
    line('M60 74L83 74M54 82L95 82M47 93L115 93M72 87L89 87M54 97H65','#574457',1.8) +
    group('translate(30 12) scale(.67)',block(39,44,wine,'#724456',-5) + block(93,39,'#376576','#506779',5)) +
    block(37,34,'#446380','#40546b',-9) + block(104,32,'#7a3845','#764852',8) +
    group('translate(6 25) scale(1.48)',block(7,0,'#5b394c','#49344a',-3)) +
    group('translate(139 21) scale(1.56)',block(-6,0,'#185563','#284557',4)) +
    line('M22 18Q71 57 126 23',ink,1.6) +
    repeat(8, i => dot(30+i*12, 39 - .0064*(i*12-44)**2,1.65,ivory)) +
    line('M24 37H46V45M107 39H95V44',ink,3.8) +
    path('M37 45H54L51 58H40Z',gold,ink,1.8) +
    line('M45 46V58M40 47H51',brass,1.2) + star(45,53,4,white) +
    dot(95,50,7,'#102b3a',gold,1.2) + star(95,50,4) +
    path('M0 0H144V100H0Z','none',ink,4)
}

function mirror() {
  const column = path('M46 23L51 7L56 23L53 27V81L57 89H43L48 81V27Z',gold,ink,1.5) +
    line('M51 15V82M46 25H55M46 80H55',ivory,1.5)
  return flat('M0 0H144V100H0Z','#282039') +
    path('M0 9L35 25V75L0 92ZM144 9L109 25V75L144 92Z','#443450') +
    flat('M0 90L38 71H106L144 90V100H0Z','#363456') +
    line('M0 98L64 72L41 100M86 72L105 100M90 73L144 96M12 85H132M2 91H142','#92775e',1) +
    repeat(2, i => group(i ? 'translate(144) scale(-1 1)' : 'translate(0)',
      path('M9 65V29L18 17L27 36V65Z','#4a7992') +
      line('M16 23V65M20 22V65M8 36L28 42M8 53L27 56',ink,1.8) +
      path('M4 0H10V79L4 84ZM28 0H34V72L28 75Z','#1d1b32') +
      line('M32 10V63',brass,1) + dot(36,57,9,'#ffb94222') + dot(36,57,4,'#ffbc5f55') +
      path('M32 73V62H35V73ZM38 72V58H41V72Z',ivory,brass,1) +
      star(33,58,3,gold) + star(40,54,3,gold))) +
    path('M49 85V26Q65 18 72 5Q79 18 95 26V85Z',gold) +
    path('M55 80V29Q62 26 72 15Q82 26 89 29V80Z','#346184') +
    flat('M56 31L71 20L56 57ZM56 67L77 23L85 30L61 80H56ZM71 80L88 43V58L79 80Z','#70bdbf') +
    star(69,42,6,white) + star(80,51,3,white) + star(63,68,2,white) +
    column + group('translate(144) scale(-1 1)',column) +
    path('M44 80H100V86H44Z',gold) + dot(72,81,4,wine,ivory,1.5) +
    path('M0 0H144V100H0Z','none',ink,4)
}

const artById: Record<string, () => string> = {
  alohomora: () => halo(wine) + ringKey + star(96,17,7,white),
  hedwig: () => owl(true),
  owl: () => owl(false),
  sparrow: () => bird(false),
  robin: () => bird(true),
  dumbledore: () => teacher('#f9efce','#405179',
    path('M49 38L52 22Q72 7 92 22L95 38Q72 30 49 38Z',plum) +
    path('M48 32Q72 25 96 32L96 38Q72 32 48 38Z',gold) +
    path('M72 21L78 30L72 37L66 30Z',jade,gold,1.2) +
    line('M57 45Q64 56 71 45M73 45Q80 56 87 45','#977035',1.6)),
  hagrid: () => teacher('#523032','#865035',
    path('M51 64Q36 62 43 48Q36 39 44 31Q41 18 57 20Q62 8 73 17Q87 8 90 21Q105 22 101 34Q111 42 100 52Q105 63 92 64L88 37L82 39L75 30L67 37L57 33Z',chestnut) +
    line('M47 48Q43 34 52 33M56 27Q58 21 65 23M98 49Q100 36 94 33M77 22Q86 18 88 29','#ac6a43',2.2)),
  snitch: () => halo('#246876') + snitch,
  quidditch: () => halo('#2d6d66') + chest + group('translate(43 11) scale(.4)', snitch),
  bolt: () => halo('#824452') +
    path('M48 64Q69 41 103 21L112 22L82 40L53 69Z','#ad542b') +
    line('M59 56L79 39L103 24','#ffbc65',2.1) +
    path('M54 55Q25 55 12 86L28 80L25 88L38 79L35 86Q51 82 62 65Z','#bc7238') +
    line('M24 76Q37 62 50 61M37 73L52 65M44 76L56 68',ivory,1.8) +
    path('M48 56L55 51L65 64L58 70Z',gold) + line('M52 55L61 66',brass,2) + star(111,21,6),
  cloak: () => halo(plum) +
    path('M59 38Q54 13 73 12Q92 20 86 41Q92 66 114 75Q97 73 89 88Q67 77 54 88Q47 75 29 78Q47 62 59 38Z','#538397') +
    path('M60 40Q64 21 73 20Q80 25 83 40L72 49Z','#203344',frost,1.6) +
    flat('M69 50L56 83L46 77ZM74 50L88 84L79 80ZM81 49L105 73L94 76Z','#263e67') +
    line('M59 44L72 49L85 44M35 74Q49 73 55 83Q69 74 87 83Q100 71 109 74',frost,2) +
    star(60,63,4) + star(88,66,3) + dot(72,47,5,gold,ink),
  rook: () => halo('#654574') +
    path('M46 19H57V28H66V19H78V28H87V19H98V38L87 46L89 66L97 73V83H47V73L55 66L57 46L46 38Z',ivory) +
    flat('M78 20V37L71 46L76 66L82 72V82H96V74L88 66L86 44L97 37V20H88V30H78Z','#cc985d') +
    path('M53 40H91V47H53ZM51 66H93V73H51Z',gold) +
    flat('M68 61V54Q72 47 76 54V61Z',ink) + line('M53 78H76',white,3),
  whistle: () => halo('#1e706b') +
    group('rotate(-27 72 50)',path('M28 34H89L101 59L72 63L65 54H28Z',gold) +
      path('M28 34H89L101 43H41Z',ivory) + path('M28 34L39 43V54H28Z',brass) +
      path('M48 35H61L67 40H54Z',ink) + dot(88,57,20,gold,ink,2.4) +
      dot(88,57,15,'none',brass,2) + star(88,57,10,ivory) +
      dot(114,58,6,'none',ink,6) + dot(114,58,6,'none',gold,3)),
  quill: () => halo('#3b5283') +
    path('M44 67L52 62H72L79 67L83 82H40Z','#255967') +
    path('M48 56H74V64H48Z',gold) + line('M48 71L46 77',frost,3) +
    path('M58 53C64 26 79 15 111 11L105 24L95 28L104 29L92 42L82 43L85 47L66 53Z',ivory) +
    flat('M65 50L105 17L92 37L78 42L82 42Z','#c88b42') +
    line('M53 66Q66 42 101 19',brass,2.4) + star(62,74,5,gold),
  notes: () => halo('#456d71') +
    path('M27 29Q49 20 72 33Q95 20 117 29L114 79Q94 72 72 84Q49 72 30 79Z',wine) +
    path('M32 22Q52 16 72 29Q92 16 112 22L109 70Q92 64 72 77Q52 64 35 70Z',ivory) +
    line('M72 29V76M42 34L63 38M42 40L63 44M43 46L60 50M44 54L58 57M83 58L101 54M82 64L98 60',brass,1.7) +
    dot(92,41,10,'none',wine,1.7) + star(92,41,8,wine) + flat('M56 67L56 86L62 82L68 89V72Z',wine),
  remembrall: () => halo('#1c6169') +
    dot(72,50,31,'#862a43',ink,2.6) + dot(70,47,25,'#d95149') +
    path('M52 52Q55 29 77 37Q100 49 77 60Q62 64 62 51Q68 42 74 47Q66 48 72 53Q85 51 77 42Q62 34 52 52Z','#ffb369','none') +
    path('M41 48Q71 64 103 48V55Q73 70 41 55Z',gold) +
    line('M50 39Q55 26 68 25',ivory,3.8) + star(56,32,5,white) + dot(72,59,4,ivory,brass),
  shears: () => halo('#287466') +
    path('M68 47Q93 20 110 16Q99 35 75 53L64 74L55 68Z','#b7dae0') +
    path('M76 47Q55 16 35 16Q47 38 69 53L80 74L89 68Z',white) +
    dot(51,73,11,'none',ink,9) + dot(51,73,11,'none',gold,5) +
    dot(93,73,11,'none',ink,9) + dot(93,73,11,'none',gold,5) +
    dot(72,49,6,gold,ink) + dot(72,49,2,brass),
  hat: () => halo('#555082') +
    path('M20 74Q23 70 42 68L54 43L58 29L86 13L103 27L82 25L81 35L91 55L96 67Q124 67 124 72Q113 84 78 85Q30 86 20 74Z','#8a4c38') +
    flat('M53 51L67 31L84 18L96 24L78 22L74 35L82 43L74 47L60 43ZM29 74L74 78L115 73Q83 90 29 74Z','#c27d45') +
    line('M42 67Q69 80 96 67M53 48L78 53M62 36L80 34','#4f2e31',2.4) +
    flat('M57 42L68 48L59 48ZM71 47L84 39L80 46ZM52 61Q60 52 69 57L87 54Q78 58 76 63L69 60L57 60Z',ink) +
    line('M49 66L67 67M79 65L86 62',gold,2),
  reparo: () => halo('#90374e') +
    path('M44 35H70L64 44L70 57L60 72L53 67Z',ivory) +
    path('M78 35H96L92 44Q121 44 103 62L90 64L85 72H68L78 57L72 44Z','#f8ca77') +
    path('M93 50Q105 46 100 55L91 58Z',wine) +
    line('M49 41H62M79 41H90M56 64L60 66M77 67H83',brass,2) +
    line('M37 51Q27 29 54 22M107 62Q105 79 80 81',ivory,2.7) +
    flat('M43 18L59 20L51 31ZM89 73L76 81L90 88Z',ivory) + star(71,45,7,white),
  lumos: () => halo('#325786') + dot(80,41,26,'#fed0744f') +
    repeat(8, i => group(`rotate(${i * 45} 80 41)`,line('M80 14V9',gold,2.2))) +
    wand + star(80,41,31,gold) + star(80,41,23,white) + star(58,22,4) + star(97,64,5),
  counter: () => halo('#7c3650') +
    path('M72 14L102 26Q104 67 72 85Q40 67 42 26Z',gold) +
    path('M72 22L95 31Q96 62 72 77Q48 62 49 31Z','#266875') +
    flat('M72 24L94 32Q94 59 72 75Z','#458999') +
    path('M72 30L77 44L89 48L77 52L72 65L67 52L55 48L67 44Z',ivory) +
    line('M32 23L50 40M30 33L42 45M111 22L94 39M109 36L102 46',ivory,2.6),
  name: () => halo('#213847') +
    path('M51 61Q37 42 48 28Q57 16 72 16Q89 16 97 30Q106 46 91 61L82 64L80 77H64L62 64Z','#a4d6c6') +
    flat('M53 38L67 43Q68 57 55 54Q50 49 53 38ZM91 38L77 43Q76 57 89 54Q94 49 91 38ZM72 49L67 60L72 58L77 60Z',ink) +
    line('M66 70L67 77M72 70V78M78 70L77 77M50 33Q59 19 74 20',white,2.1) +
    path('M36 64Q46 51 59 62Q72 74 87 70L100 65Q98 78 84 81Q67 86 53 70L43 65Z','#2e967b') +
    dot(45,62,1.5,ivory) + line('M39 64L28 66L23 62M28 66L24 70','#bd524d',2.2),
  expulso: () => halo('#542d47') +
    path('M73 9L80 34L104 16L97 40L127 39L97 54L115 81L85 67L78 91L67 70L40 82L50 60L17 53L46 44L34 16L62 33Z','#d54842') +
    flat('M69 21L78 40L94 31L89 46L106 48L86 56L93 67L77 59L72 78L64 59L40 55L58 49L50 35L69 43Z',gold) +
    star(71,51,17,white) + star(104,29,5) + star(40,67,4),
  flipendo: () => halo('#3f315b') +
    group('rotate(-27 53 54)',path('M36 32H70V77H36Z',ivory) + path('M41 37H65V72H41Z',wine) + star(53,54,9)) +
    group('rotate(28 89 47)',path('M73 24H107V69H73Z',ivory) + path('M78 29H102V64H78Z',plum) + star(90,47,9)) +
    path('M31 53Q55 78 111 53L103 47L125 43L116 67L112 60Q60 87 31 53Z',frost) +
    line('M50 25L46 15M59 23L64 13M91 77L96 85',ivory,2.4),
  alley,
  mirror,
}

export function art(id: string): string {
  if (Object.hasOwn(enamel, id)) return portrait(id)
  return svg(Object.hasOwn(artById, id) ? artById[id]!() : halo(blue) + star(72,50,25))
}
