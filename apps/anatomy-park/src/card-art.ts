// The same silhouettes are used on full-size cards and in the compact combat row.
// All the shading is local so any number of copies can share a page without SVG ids.
const ink = '#10172b', white = '#fff7da', ice = '#d5faff', steel = '#6696b9'
const red = '#ff6d73', ruby = '#ae334f', pink = '#ff8db1', violet = '#c49bff'
const purple = '#684a98', mint = '#3de5cf', teal = '#168687'
const lime = '#caff52', leaf = '#69b344', gold = '#ffc459', orange = '#e56c39'

const path = (d: string, fill: string, width = 4) =>
  `<path d="${d}" fill="${fill}" stroke-width="${width}"/>`
const paint = (d: string, color: string) => path(d, color, 0)
const line = (d: string, color = ink, width = 3) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}"/>`
const dot = (x: number, y: number, r: number, fill: string, width = 0) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke-width="${width}"/>`
const group = (transform: string, contents: string) => `<g transform="${transform}">${contents}</g>`
const mirror = (half: string) => half + group('translate(160 0) scale(-1 1)', half)
const star = (x: number, y: number, size: number, color = white) =>
  group(`translate(${x} ${y}) scale(${size / 10})`, path('M0-12Q1-2 10 0Q1 2 0 12Q-1 2-10 0Q-1-2 0-12Z', color, 1.8))
const cross = (x: number, y: number, size: number, color: string) =>
  group(`translate(${x} ${y}) scale(${size / 10})`, paint('M-4-10H4V-4H10V4H4V10H-4V4H-10V-4H-4Z', color))

const art: Record<string, string> = {
  'ap-swipe':
    path('M13 68Q22 28 93 9Q43 30 33 55L53 42Q37 58 33 71Z', red, 3) +
    paint('M13 91Q26 57 57 43Q28 68 13 91M65 95Q105 80 134 50Q118 78 65 95', gold) +
    group('translate(0 4) rotate(-27 80 55)',
      path('M13 45H86L94 51V62L85 67H12Q3 56 13 45Z', steel) +
      paint('M11 57H86V65H13Z', '#395778') +
      line('M17 49H77', ice, 4) +
      line('M39 54L35 61M47 54L43 61M55 54L51 61M63 54L59 61M71 54L67 61') +
      dot(21, 56, 4, mint, 2) +
      path('M86 46H105Q140 46 154 33Q147 67 114 67H104L98 59H86Z', ice) +
      paint('M103 60Q130 61 149 42Q135 68 105 65Z', steel) +
      line('M97 52H119', '#388a9c', 3) +
      path('M79 44H89V68H79Z', mint, 3)) +
    star(118, 22, 11) + star(142, 41, 5, gold),

  'ap-vial':
    group('translate(0 4) rotate(28 80 55)',
      path('M60 17H100V82A20 20 0 0 1 60 82Z', ice) +
      paint('M88 25H98V81Q97 96 81 99L71 96Q90 93 88 76Z', steel) +
      path('M65 50Q73 56 95 39V82A15 15 0 0 1 65 82Z', gold, 2.5) +
      paint('M66 74Q83 81 93 55V82A13 13 0 0 1 66 82Z', orange) +
      line('M68 50Q76 55 92 43', '#fff880', 4) +
      line('M70 31V43M70 58V78', '#fffde2', 4) +
      dot(83, 60, 4, white) + dot(78, 71, 2, white) + dot(86, 82, 3, gold) +
      line('M97 31H90M97 40H93M97 50H90M97 60H93M97 70H90', ink, 2.5) +
      path('M55 10Q55 6 59 6H101Q105 6 105 10V21Q105 25 101 25H59Q55 25 55 21Z', red) +
      paint('M57 16H103V22H57Z', ruby) +
      line('M64 11V17M72 11V17M80 11V17M88 11V17M96 11V17', ink, 2.6)) +
    star(42, 34, 10, gold) + dot(32, 54, 4, ice, 2) + star(113, 78, 8) +
    dot(122, 59, 5, gold, 2.5),

  'ap-bandage':
    path('M40 43Q52 36 87 49Q114 58 136 40L142 74Q122 96 90 91L41 82Z', white) +
    paint('M54 68Q107 96 140 64L140 73Q117 95 87 88L55 81Z', '#c4b099') +
    line('M101 61Q117 63 130 54M111 73L114 79M118 70L121 76M125 67L128 73', '#aa8c79', 2.4) +
    group('rotate(18 64 54)',
      path('M25 35C25 8 103 8 103 35V75C103 102 25 102 25 75Z', white) +
      paint('M27 44Q56 68 101 45V76Q94 92 71 92L76 59Q45 61 28 50Z', '#d2bca4') +
      path('M25 35C25 9 103 9 103 35S25 61 25 35Z', '#fffbed', 3.8) +
      path('M47 35C47 24 81 24 81 35S47 46 47 35Z', '#957365', 3.5) +
      paint('M50 37Q64 29 78 37Q67 44 50 37Z', ink) +
      line('M34 34Q38 22 66 22M40 43Q57 52 79 46M32 63L44 67M32 69L43 73M88 62L96 59M88 68L96 65', '#aa8c79', 2) +
      cross(65, 73, 15, ruby)) +
    star(120, 27, 9, mint) + star(19, 76, 6),

  'ap-serum':
    group('rotate(-12 80 56)',
      path('M63 18H97V33L114 47Q119 51 119 58V83Q119 100 104 100H56Q41 100 41 83V58Q41 51 46 47L63 33Z', ice) +
      paint('M90 26H95V34L112 49Q117 53 117 58V82Q117 98 102 98H66L98 87V52L90 39Z', steel) +
      path('M47 56Q61 46 79 54Q99 63 113 53V84Q113 94 102 94H57Q47 94 47 84Z', mint, 2.5) +
      paint('M49 73Q90 96 111 60V83Q111 92 102 92H57Q49 92 49 84Z', teal) +
      line('M49 58Q61 51 77 57M55 64V76M69 32L58 42', '#fffde6', 4) +
      dot(101, 67, 4, ice) + dot(95, 78, 2, ice) +
      dot(80, 68, 20, white, 3) + cross(80, 68, 13, red) +
      path('M60 8H100V23H60Z', gold) +
      line('M68 12V18M76 12V18M84 12V18M92 12V18', orange, 3)) +
    star(31, 31, 10, mint) + star(121, 37, 8) + dot(129, 22, 3, mint, 1.8),

  'ap-armor':
    mirror(path('M58 41Q30 34 22 52L15 69L35 77L38 96L55 99L61 70Z', purple) +
      path('M57 42Q26 32 19 53L16 64L41 71L57 56Z', violet) +
      paint('M22 51L19 62L40 68L49 56L39 61Z', purple) +
      line('M26 50Q31 42 46 45', white, 3) +
      path('M20 74L39 81L32 99L11 91Z', gold, 3.5) +
      line('M19 82L30 86')) +
    path('M40 47L61 38H99L120 47L111 79L105 99H55L49 79Z', violet) +
    paint('M44 51L76 68L116 50L105 92H55Z', purple) +
    path('M51 46V34Q51 6 80 6T109 34V46Q80 66 51 46Z', gold) +
    path('M57 28Q57 20 80 20T103 28V40Q80 54 57 40Z', teal, 3.5) +
    paint('M59 30Q64 20 97 24L81 44L59 39Z', mint) +
    line('M66 34L75 25M76 36L84 28', ice, 3) +
    line('M59 49Q80 62 101 49M58 90H102', ink, 4) +
    path('M58 62L80 57L102 62L99 80L80 87L61 80Z', '#393756', 3) +
    cross(80, 72, 10, lime) + dot(51, 56, 3, gold) + dot(109, 56, 3, gold),

  'ap-laser':
    group('rotate(-17 80 55)',
      path('M35 53L60 57L51 91H26Z', '#37516c') +
      line('M37 70H48M35 78H46', steel) +
      path('M24 28H76L91 42V64H43L24 54Z', gold) +
      paint('M26 45L48 54H89V62H43L26 53Z', orange) +
      path('M18 33H32V55H18Z', steel, 3.5) +
      path('M65 34H106V57H65Z', red) +
      path('M70 31H81V60H70ZM94 31H104V60H94Z', ice, 3.5) +
      line('M37 34H56', white, 3) +
      dot(49, 47, 9, ink) + dot(49, 47, 5, mint) +
      path('M107 40L142 43L142 48L107 51Z', '#ff566c', 3) +
      line('M108 45H142', white, 3) +
      path('M139 46L127 34L141 38L148 22L148 38L156 43L148 49L151 65Z', gold, 2.5) +
      dot(144, 45, 5, white)) +
    line('M16 56L28 50M12 69L22 65M84 89L109 77', red, 4),

  'ap-gadget':
    group('rotate(12 80 56)',
      line('M49 36L36 18M105 29L112 5', ink, 6) +
      dot(36, 18, 6, red, 3) + dot(112, 5, 4, white, 2) +
      path('M32 30Q32 24 40 24H120Q128 24 128 30V87Q128 94 120 94H40Q32 94 32 87Z', steel) +
      path('M28 34Q28 28 35 28H115Q122 28 122 34V89Q122 96 115 96H35Q28 96 28 89Z', gold) +
      paint('M30 80Q68 89 120 77V90Q120 94 115 94H35Q30 94 30 90Z', orange) +
      path('M37 37H89V81H37Z', '#183e4c', 3.5) +
      line('M40 50H86M40 68H86M50 40V78M65 40V78M80 40V78', teal, 1.5) +
      line('M41 62H51L56 52L63 71L69 44L75 59H85', lime, 4) +
      dot(105, 50, 10, ruby, 3) + dot(103, 47, 6, red) + dot(101, 45, 2.5, white) +
      line('M98 68H112M98 75H112M98 82H112M42 88H61') +
      dot(78, 88, 3, lime, 1.5)) +
    star(135, 32, 8, mint) + star(22, 81, 6),

  'ap-intern':
    line('M80 25L91 9', ink, 5) + dot(92, 9, 6, red, 3) +
    mirror(path('M55 66Q32 61 24 74L28 85Q36 77 57 81Z', steel) +
      path('M30 33H52V56H30Q21 44 30 33Z', gold) +
      path('M29 79Q18 64 12 78L20 79L22 87L15 91Q29 98 32 84Z', ice, 3)) +
    path('M52 59H108L102 91L88 102H72L58 91Z', ice) +
    paint('M100 72L103 64H57L59 78H92L88 99L100 90Z', steel) +
    cross(79, 87, 10, red) +
    path('M37 39Q37 17 58 17H102Q123 17 123 39V54Q123 69 102 69H58Q37 69 37 54Z', ice) +
    paint('M39 52Q64 68 111 57L116 26Q124 39 120 56Q116 67 104 67H57Q40 67 39 52', steel) +
    path('M45 42Q45 30 57 30H103Q115 30 115 42V49Q115 60 103 60H57Q45 60 45 49Z', '#21334c', 3) +
    line('M60 40V48M100 40V48', mint, 7) + line('M74 48Q80 55 86 48', lime, 3) +
    line('M48 27Q53 22 63 22', white, 3) + star(136, 18, 8, gold),

  'ap-scalpel':
    path('M18 72C18 51 142 51 142 72V85C142 109 18 109 18 85Z', steel) +
    path('M18 72C18 48 142 48 142 72S18 96 18 72Z', ice, 3) +
    path('M28 73C28 57 132 57 132 73C132 88 28 88 28 73Z', mint, 2.5) +
    line('M31 87Q42 93 69 94M112 92L123 89', white, 3) +
    dot(110, 75, 4, teal) + dot(52, 70, 5, teal) + dot(98, 68, 3, white) +
    path('M61 56Q56 42 74 40Q77 29 94 37Q106 46 95 59Q89 66 86 65V75Q82 80 78 75L76 63Q66 64 61 56', pink, 3.5) +
    line('M70 53Q77 43 90 48M84 48L85 55', ruby, 3) +
    path('M15 20L26 8L72 41L76 51L63 47Z', ice) +
    path('M22 11L31 7L77 32L79 42L67 37Z', steel, 3) +
    line('M22 20L45 35', steel, 3) +
    path('M139 8L146 17L118 41L113 38L99 53Q93 51 90 40L103 29L112 27Z', ice) +
    paint('M94 41L109 32L97 49Z', steel) +
    line('M116 29L137 13', purple) + star(89, 15, 8),

  'ap-mite':
    mirror(path('M50 46L25 29L9 50L24 42L43 62L16 57L7 82L23 68L45 76L27 85L31 101L40 88L64 80Z', violet, 3.6) +
      path('M51 34Q33 18 40 7Q56 12 66 30Z', gold) +
      paint('M44 17L60 27L55 32Z', orange)) +
    path('M33 59Q32 17 78 15Q119 13 127 49Q133 81 108 89Q88 99 53 89Q35 84 33 59Z', red) +
    paint('M35 55Q54 82 96 73Q119 68 123 43Q136 92 81 92Q35 93 35 55Z', ruby) +
    line('M47 36Q52 26 74 22', '#ffb79b', 5) +
    mirror(dot(47, 66, 4, ruby) + dot(55, 72, 2.5, ruby) +
      path('M43 40Q61 40 77 53C77 74 43 68 43 40Z', gold, 3) +
      dot(64, 54, 6, ink) + dot(62, 52, 2, white) +
      path('M60 74L74 79L68 102Q55 95 60 74Z', white, 3.5)) +
    line('M56 76Q80 67 104 76', ink, 5) +
    dot(80, 34, 8, white, 3) + dot(80, 36, 4, ink) + dot(79, 34, 1.5, white),

  'ap-crawler':
    path('M70 71Q97 37 124 59Q139 65 145 38Q159 63 138 77Q116 103 67 94Z', leaf) +
    path('M72 71Q75 29 101 29T131 66L122 79L90 88Z', lime) +
    paint('M95 41Q122 51 121 76L110 77Q118 55 95 41Z', leaf) +
    line('M88 46Q95 37 111 40', white, 4) +
    path('M47 45Q45 13 33 13M74 39Q84 16 103 13', 'none', 5) +
    dot(33, 13, 7, violet, 3.5) + dot(103, 13, 7, violet, 3.5) +
    path('M24 72Q13 42 45 30Q77 18 90 51Q96 67 111 79Q122 87 134 77Q130 100 85 98H47Q32 98 24 72Z', lime) +
    paint('M24 61Q39 87 69 59Q80 52 88 70Q103 92 128 87Q109 104 44 95Q30 92 24 61Z', leaf) +
    line('M29 48Q35 38 51 35', white, 4) +
    dot(41, 54, 11, white, 3) + dot(67, 49, 14, white, 3.5) +
    dot(37, 55, 5, ink) + dot(61, 50, 7, ink) + dot(61, 47, 2.5, white) +
    path('M32 73Q51 76 74 64Q78 88 55 89Q40 89 32 73Z', ink, 2) +
    paint('M40 75L51 74L47 82ZM57 72L69 68L66 77Z', white) +
    path('M54 83Q70 73 79 92Q77 103 67 98Q63 88 54 88Z', pink, 3) +
    dot(91, 83, 4, teal) + dot(101, 88, 3, teal),

  'ap-organ':
    path('M45 58C15 62 25 85 11 85Q26 99 35 80T58 74M115 57C143 48 141 75 153 68Q145 90 128 74L106 73Z', violet) +
    path('M66 41Q47 15 58 10Q75 6 79 32L84 34Q84 8 103 8L115 20Q95 22 99 43Z', purple) +
    path('M42 54Q31 40 38 22L57 20L60 41Q66 30 78 30L80 12L96 15L93 36Q103 44 109 29L127 34Q125 47 118 56Q132 80 86 104Q32 93 42 54Z', red) +
    path('M38 22Q43 13 57 20Q54 29 38 22ZM80 12Q92 6 96 15Q90 20 80 12ZM109 29Q118 22 127 34Q116 40 109 29Z', ruby, 3) +
    paint('M43 56Q64 89 95 70Q115 60 116 49Q129 84 86 101Q35 86 43 56Z', ruby) +
    line('M51 43L68 56M46 67L58 73L56 80M104 71L112 72L110 80M104 45L108 38', purple, 3) +
    line('M47 33V43M66 37L74 35', '#ffbaa2', 4) +
    dot(81, 54, 22, white, 4) + dot(84, 55, 15, mint, 3) +
    dot(86, 56, 9, ink) + dot(81, 50, 4, white) + dot(91, 60, 2, white) +
    path('M67 81L101 76Q91 96 67 81Z', ink, 2) +
    paint('M75 81L82 81L80 87ZM87 79L96 78L91 85Z', white),

  'ap-spasm':
    path('M76 95Q36 82 24 54C12 21 55 6 76 35C107 0 147 32 126 62Q113 82 76 95Z', red) +
    paint('M25 43Q39 71 65 67L77 74Q111 68 131 44Q130 69 76 93Q29 73 25 43Z', ruby) +
    line('M32 39Q39 23 58 31M112 30L118 34', '#ffd6bd', 5) +
    path('M78 8L52 58H74L63 102L109 45H85L106 8Z', gold) +
    paint('M81 12L60 54H68L92 12Z', white) +
    line('M8 26L21 34M8 52H16M139 47L151 38M137 61L148 65', gold, 4),

  'ap-infestation':
    microbe(121, 71, .61, violet, purple) + microbe(118, 24, .43, gold, orange) +
    microbe(57, 55, 1, lime, leaf) + star(21, 17, 7) + star(88, 94, 6, mint),

  'ap-fever':
    path('M49 94Q22 78 39 38Q41 52 51 51Q45 21 71 7Q67 27 94 32Q100 30 101 15Q142 59 119 82Q105 104 73 101Z', red) +
    paint('M62 95Q38 81 53 60L65 67Q59 46 79 32L82 51Q104 55 108 40Q130 71 105 93Z', gold) +
    paint('M68 92Q61 75 78 62L84 71L97 59Q109 78 100 90Z', '#fff598') +
    group('rotate(28 82 56)',
      path('M68 66V18A14 14 0 0 1 96 18V66A21 21 0 1 1 68 66Z', ice) +
      line('M82 34V81', ruby, 10) + dot(82, 82, 14, ruby) + dot(78, 78, 5, pink) +
      line('M91 22H84M91 35H89M91 47H88M91 59H89', ink, 3)) +
    path('M22 51Q13 42 27 29Q24 43 31 44Z', gold, 3) + star(134, 30, 8, gold),

  'ap-collapse':
    line('M60 79C47 108 16 97 20 79', ink, 9) +
    line('M60 79C47 108 16 97 20 79', steel, 3) +
    path('M12 72L25 67L30 79L17 84Z', gold, 3) + line('M14 71L11 64M22 68L19 61') +
    group('rotate(-10 80 55)',
      path('M38 20H119L133 33V87L122 95H37Q30 95 30 88V28Q30 20 38 20Z', steel) +
      path('M38 20H113Q121 20 121 28V81Q121 88 113 88H38Q30 88 30 81V28Q30 20 38 20Z', violet) +
      path('M44 31Q68 26 94 31Q101 54 94 77Q68 82 44 77Q37 54 44 31Z', '#273052', 3) +
      line('M49 43L60 54M60 43L49 54M78 43L89 54M89 43L78 54M58 68L65 62L73 68L81 62', red, 4.5) +
      path('M84 19L73 31L76 39L67 51L66 38L59 32L62 19Z', ink, 2) +
      dot(109, 43, 6, red, 3) + line('M106 59H113M106 67H113M106 75H113')) +
    path('M124 22L148 7L139 24L152 27L130 43L136 28Z', gold, 2.8) +
    line('M15 22L26 33M13 40L23 43M121 93L131 101', gold, 4),

  'portal-gun':
    group('rotate(-10 80 55)',
      path('M40 52L74 57L60 96H32Z', purple) +
      path('M58 65Q77 90 91 61Z', mint, 3.5) +
      line('M44 74L55 77M42 82L53 85', violet) +
      path('M17 29L34 21H90L109 32V62L90 69H35L17 58Z', ice) +
      paint('M19 48H101L103 62L89 67H36L19 57Z', steel) +
      path('M24 28L42 26V58L24 55Z', violet, 3.5) +
      path('M49 34H89V54H49Z', ink, 3) +
      line('M56 40V48M65 40V48M74 40V48M83 40V48', lime, 4) +
      path('M92 21L109 12L122 17V76L107 81L92 73Z', purple) +
      path('M106 20Q119 1 133 18Q150 44 133 73Q119 92 106 73Q90 47 106 20Z', lime) +
      path('M114 25Q122 13 130 27Q138 48 129 66Q123 78 115 67Q103 49 114 25Z', teal, 3) +
      line('M117 33Q130 21 129 47Q128 68 118 59Q112 50 120 42', lime, 4) +
      dot(124, 48, 3, white)) +
    star(142, 59, 9, lime) + star(132, 83, 5, mint),

  deck:
    mirror(path('M73 40Q50 42 9 23Q12 36 23 44L17 44Q23 56 34 60L27 61Q41 76 64 77Z', gold) +
      paint('M19 39L56 52L47 54L30 49L52 63L42 64L58 70L70 48Z', orange) +
      line('M26 37L44 45', white, 3)) +
    path('M80 5L122 28V66L80 104L38 66V28Z', mint) +
    path('M80 15L113 33V62L80 93L47 62V33Z', '#173856', 3) +
    line('M65 28C65 54 95 51 95 76M95 28C95 54 65 51 65 76', lime, 6) +
    line('M72 32H88M76 41H84M72 71H88M76 63H84', mint, 3.5) +
    star(80, 52, 10, white),
}

function microbe(x: number, y: number, scale: number, body: string, shadow: string) {
  const spikes = Array.from({ length: 10 }, (_, n) =>
    group(`rotate(${n * 36 + 6})`, line('M0-29V-44', ink, 8) +
      line('M0-30V-42', shadow, 4) + dot(0, -44, 5, body, 3))).join('')
  return group(`translate(${x} ${y}) scale(${scale})`,
    spikes + dot(0, 0, 34, body, 4) +
    paint('M-32-3Q-7 24 31-9Q34 16 14 28Q-20 43-32-3Z', shadow) +
    line('M-24-17Q-15-28-3-26', white, 4) +
    dot(-11, -5, 9, white, 3) + dot(10, -9, 11, white, 3) +
    dot(-8, -4, 5, ink) + dot(8, -7, 6, ink) +
    path('M-16 13Q-5 20 16 6Q9 31-16 13Z', ink, 2) +
    paint('M-7 15L2 13L-1 19Z', white))
}

export function cardArt(id: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 110" aria-hidden="true" fill="none" stroke="${ink}" stroke-linecap="round" stroke-linejoin="round">${art[id] ?? ''}</svg>`
}
