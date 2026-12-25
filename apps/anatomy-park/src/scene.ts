// The same little world appears on the cover and on the sector card.
let nextScene = 0
const repeat = (size: number, draw: (n: number) => string) =>
  Array.from({ length: size }, (_, i) => draw(i)).join('')
const ink = '#10172b'
const lemon = '#fff7b2'
const palette = ['#fa596f', '#4ce9d2', '#ffbc4c', '#ce90ff']

const lights = (path: string, gap: number, size = 5) =>
  `<path d="${path}" fill="none" stroke="${lemon}" stroke-width="${size}" stroke-dasharray=".1 ${gap}"/>`

const star = (x: number, y: number, size: number, color = lemon) =>
  `<path class="park-glint" transform="translate(${x} ${y}) scale(${size / 10})" d="M0-12Q1-1 10 0Q1 1 0 12Q-1 1-10 0Q-1-1 0-12Z" fill="${color}" stroke="none"/>`

function cell(x: number, y: number, angle: number, scale: number) {
  return `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})"><g class="park-cell">
    <path d="M-39-5C-40 21-15 25 6 25C27 25 44 14 39-5Z" fill="#91234d"/>
    <ellipse cy="-4" rx="40" ry="22" fill="url(#@cell)"/>
    <ellipse cy="-4" rx="23" ry="10" stroke="#ba294c" stroke-width="2" fill="#ab254e"/>
    <path d="M-22-2Q-8-12 21-2Q1 10-22-2" stroke="none" fill="#e43759"/>
    <path d="M-30-13Q-18-22 5-21M13-20l4 1" stroke="#ffbd9a" stroke-width="4" fill="none"/>
  </g></g>`
}

const gradients = `
  <radialGradient id="@sky">
    <stop stop-color="#21dace" stop-opacity=".85"/><stop offset=".46" stop-color="#167a96" stop-opacity=".77"/>
    <stop offset=".8" stop-color="#174473" stop-opacity=".51"/><stop offset="1" stop-color="#174473" stop-opacity="0"/>
  </radialGradient>
  <radialGradient id="@cell" cx=".35" cy=".2" r=".82">
    <stop stop-color="#ffbb82"/><stop offset=".6" stop-color="#ff5c60"/><stop offset="1" stop-color="#dc2459"/>
  </radialGradient>
  <radialGradient id="@glow">
    <stop stop-color="#eaff86"/><stop offset=".26" stop-color="#91ff68"/>
    <stop offset=".62" stop-color="#22d6a5"/><stop offset="1" stop-color="#225576" stop-opacity=".05"/>
  </radialGradient>
  <linearGradient id="@beam" x2="0" y2="1">
    <stop offset=".16" stop-color="#77ffed" stop-opacity="0"/><stop offset=".85" stop-color="#77ffed" stop-opacity=".5"/>
  </linearGradient>
  <linearGradient id="@gum" x2="0" y2="1">
    <stop stop-color="#ff9f87"/><stop offset=".31" stop-color="#ff6166"/><stop offset=".63" stop-color="#e83665"/>
    <stop offset="1" stop-color="#90245a"/>
  </linearGradient>
  <linearGradient id="@white" x2=".22" y2="1">
    <stop stop-color="#ffefbb"/><stop offset=".38" stop-color="#fffddd"/><stop offset=".75" stop-color="#fff6c9"/>
    <stop offset="1" stop-color="#95e4db"/>
  </linearGradient>
  <linearGradient id="@road" x2=".17" y2="1">
    <stop stop-color="#ffcd5b"/><stop offset=".45" stop-color="#ff866b"/><stop offset=".8" stop-color="#fa476d"/>
    <stop offset="1" stop-color="#ac295e"/>
  </linearGradient>
  <linearGradient id="@ground" x2="0" y2="1">
    <stop stop-color="#25c6bb"/><stop offset=".34" stop-color="#177f8e"/><stop offset=".85" stop-color="#13375b"/><stop offset="1" stop-color="#18223f"/>
  </linearGradient>
  <pattern id="@dots" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(32)">
    <circle cx="4" cy="4" r="1.7" fill="#102041" stroke="none"/>
  </pattern>`

function wheel() {
  const spokes = repeat(12, n => `<g transform="rotate(${n * 30})">
    <path d="M0-116V0M-29-108L0-77L29-108" stroke="#154263" stroke-width="5"/>
    <path d="M0-116V0M-29-108L0-77L29-108" stroke="#76e2cf" stroke-width="2"/>
    <path d="M0-104L23-84L43-89M0-104L-23-84L-43-89" stroke="#159aab" stroke-width="2.5"/>
  </g>`)
  const cabins = repeat(12, n => `<g transform="rotate(${n * 30}) translate(0 -112) rotate(${-n * 30})" stroke-width="3">
    <circle r="4" fill="#ffe997"/>
    <path d="M-12 19L-5 3H5L12 19" fill="#15415b"/>
    <path d="M-6 10L-3 5L2 6L0 11Z" fill="#a5fbec" stroke="none"/>
    <path d="M-14 14L-11 24Q0 29 11 24L14 14Z" fill="${palette[n % 4]}"/>
    <path d="M-16 13Q0 15 16 13" fill="none"/>
    <path d="M-8 18L-6 21" stroke="#ffefb9"/>
  </g>`)
  return `<g transform="translate(270 183) rotate(-8)" fill="none">
    <circle r="124" stroke="#50d6d3" stroke-width="1" opacity=".6"/>
    <circle r="115" stroke-width="15"/>
    <circle r="115" stroke="#e55b5d" stroke-width="7"/>
    <circle r="77" stroke="#194559" stroke-width="6"/>
    <circle r="77" stroke="#51d2d7" stroke-width="2"/>
    ${spokes}
    <circle r="100" stroke-width="11"/>
    <circle r="100" stroke="#ffb454" stroke-width="5"/>
    <circle r="115" stroke="#fff9b8" stroke-dasharray=".2 7.3" stroke-width="3"/>
    <circle r="36" stroke="#365272" stroke-width="5"/>
    ${cabins}
    <g transform="rotate(8)">
      <path d="M-66 161L-5-7H6L72 161H49L0 23L-43 161Z" fill="#297492" stroke-width="6"/>
      <path d="M-57 158L1-2L62 157" stroke="#79f6dc" stroke-width="4"/>
      <circle r="28" fill="#c83157"/>
      <circle r="22" fill="#ffb549"/>
      <path d="M0-17L5-6L17-5L8 4L11 15L0 9L-11 15L-8 4L-17-5L-5-6Z" fill="#ffffbf" stroke-width="2"/>
    </g>
  </g>`
}

function flag(x: number, y: number, h: number, color: string, flip = false) {
  return `<g transform="translate(${x} ${y}) scale(${flip ? -1 : 1} 1)" stroke-width="3">
    <path d="M0 ${h}V0" fill="none"/>
    <path d="M0 4Q13-6 27 3Q36 8 45-1L39 11L46 16Q35 24 22 17Q10 11 0 19Z" fill="${color}"/>
    <path d="M5 6q8-5 16-2" fill="none" stroke="#fff6af" stroke-width="2"/>
    <circle r="4" fill="#ffb63d"/>
  </g>`
}

function ride() {
  const rail = 'M545 319C643 310 733 287 787 236C872 155 803 69 730 114C646 167 721 295 814 234C898 179 854 81 798 61C705 27 675 247 573 256'
  const ties = repeat(6, n => {
    const x = n * 44 + 611
    return `<path d="M${x} 254l44 69v-71l-44 66z" stroke="#215274" stroke-width="6"/>`
  })
  const carts = [[722, 101, -54], [753, 69, -25], [799, 71, 23]]
    .map(([x, y, angle], n) => `<g transform="translate(${x} ${y}) rotate(${angle})" stroke-width="3.3">
      <g transform="rotate(${n * 10 - 8})">
        <path d="M-6-20Q-21-26-20-36M5-19Q19-24 18-36" fill="none"/>
        <path d="M-11-8Q-15-30-7-32Q3-37 9-30Q13-23 10-7Z" fill="${['#ca95f4', '#78efc2', '#caff52'][n]}"/>
        <ellipse cx="3" cy="-25" rx="5.6" ry="6.4" fill="white" stroke-width="1.5"/>
        <circle cx="5" cy="-24" r="2" stroke="none" fill="${ink}"/>
        <path d="M-2-16l7 1" stroke-width="2.5"/>
      </g>
      <path d="M-21-13Q0-8 21-15L17-1H-16Z" fill="#fa5663"/>
      <path d="M-15-9H13" stroke="#ffd779" stroke-width="2.7"/>
      <circle cx="-10" cy="1" r="4" fill="#55dfdc"/><circle cx="10" cy="1" r="4" fill="#55dfdc"/>
    </g>`).join('')
  return `<g fill="none">
    ${ties}
    <path d="M635 322V219M680 315V164M725 294V97M770 293V69M815 317V78M850 294V135M682 222L769 72L845 225M687 154L815 262" stroke="#183452" stroke-width="9"/>
    <path d="M635 322V219M680 315V164M725 294V97M770 293V69M815 317V78M850 294V135M682 222L769 72L845 225M687 154L815 262" stroke="#2693a2" stroke-width="4"/>
    <path d="${rail}" stroke-width="19"/>
    <path d="${rail}" stroke="#ffb84f" stroke-width="11"/>
    <path d="${rail}" stroke="#90324d" stroke-width="6" stroke-dasharray="3 7"/>
    <path d="${rail}" transform="translate(0 -5)" stroke="#fff29c" stroke-width="3"/>
    ${carts}
  </g>`
}

// The teeth are individual curved shapes fitted around the gate.
function gate() {
  const upper = [
    'M352 267Q345 218 374 201L394 223Q373 240 370 272Q356 278 352 267',
    'M368 211Q381 172 412 172L433 202Q404 214 395 247Q375 236 368 211',
    'M405 178Q417 150 451 152L472 190L444 230Q430 230 405 178',
    'M449 156Q471 140 500 151L502 207Q495 214 465 212Q450 210 449 156',
    'M500 151Q540 141 553 155Q559 171 544 207Q533 215 508 211Q497 209 500 151',
    'M551 157Q581 150 602 177L572 222Q564 234 553 214L544 203Q555 185 551 157',
    'M596 175Q634 184 640 215Q628 238 607 247Q602 223 577 211Q594 194 596 175',
    'M638 208Q657 218 656 266Q646 281 637 270Q634 242 615 234Z',
  ]
  const bottom = `<g>
    <path d="M363 311Q363 288 374 280Q390 281 401 294Q398 256 406 249Q417 242 442 301Q447 281 465 285Q484 292 483 328L390 331Z" fill="url(#@white)"/>
    <path d="M375 286L387 296M410 258L419 276M454 295L461 297" stroke="#fff" stroke-width="5"/>
  </g>`
  return `<g>
    ${flag(401, 90, 101, '#43e7cc', true)}${flag(613, 94, 103, '#ffb549')}
    <path d="M322 343C265 300 308 165 416 124Q465 106 504 126Q555 108 597 129C702 162 737 292 680 342Q538 413 322 343Z" fill="#692658" stroke-width="10"/>
    <path d="M337 333Q294 304 333 231C361 172 434 139 504 152C584 132 658 184 682 235Q715 311 662 341Q512 399 337 333" fill="#501842"/>
    <path d="M356 304Q388 187 501 193Q619 185 655 302Z" fill="#221839" stroke="none"/>
    <ellipse cx="502" cy="298" rx="115" ry="99" fill="url(#@glow)" opacity=".72" stroke="none"/>
    <path d="M444 310V280C448 203 554 206 561 280V310Z" fill="#0c3851" stroke-width="8"/>
    <path d="M455 310V280C457 215 547 219 549 280V310" fill="url(#@glow)" stroke="#64ffe8" stroke-width="5"/>
    <path d="M464 272Q481 230 522 252Q552 268 537 310H469Q457 287 482 268Q511 249 525 285Q528 297 519 301" stroke="#edffb7" fill="none" stroke-width="4"/>
    <path d="M344 226Q386 125 498 152Q612 121 661 227L659 274Q612 200 500 200Q382 203 344 275Z" fill="#a02857"/>
    <g fill="url(#@white)" stroke-width="4.3">${upper.map(d => `<path d="${d}"/>`).join('')}</g>
    <path d="M460 181L467 198M514 181L513 195M423 192L430 205M579 187L572 199" fill="none" stroke="#fff" stroke-width="5"/>
    <path d="M317 313C268 251 341 132 434 115Q470 109 501 123Q545 103 601 124C679 155 723 255 686 309L653 296C675 251 641 206 605 188Q568 166 526 176Q504 183 482 177Q432 167 394 192Q341 224 356 291Z" fill="url(#@gum)" stroke-width="7"/>
    <path d="M315 278Q304 215 373 158Q433 108 489 134M523 131Q575 115 630 156Q664 179 677 218" stroke="#ffb386" stroke-width="8" fill="none"/>
    <path d="M337 207Q345 187 377 163M389 155l12-6M549 129Q570 129 591 137M603 143l9 5" stroke="#fff1bc" stroke-width="5.5" fill="none"/>
    <path d="M332 280Q338 221 384 195Q429 158 489 170Q506 174 526 168Q587 160 628 194Q673 228 681 267" stroke="#902451" stroke-width="8" fill="none"/>
    ${lights('M332 266Q345 187 423 165Q458 155 496 166Q552 144 611 179Q661 205 675 271', 15, 5.5)}
    ${bottom}<g transform="translate(1004 0) scale(-1 1)">${bottom}</g>
    <path d="M302 304Q299 278 328 277Q352 274 378 305Q493 333 627 304Q669 257 700 289Q732 332 651 357Q510 408 355 352Q316 340 302 304" fill="url(#@gum)" stroke-width="7"/>
    <path d="M321 296Q337 281 363 307M642 309Q673 279 687 298" stroke="#ffb98e" stroke-width="8" fill="none"/>
    <path d="M331 316Q395 345 427 336M654 322Q624 338 595 337" stroke="#b62953" stroke-width="5" fill="none"/>
    <g transform="translate(502 130)">
      <path d="M-62-6L-18-4L-10-24L9-24L20-4L62-6L50 10L26 13L15 25L-15 25L-26 13L-50 10Z" fill="#e87b37"/>
      <path d="M-62-8L-26-7M27-7L62-8" stroke="#ffdb6a" stroke-width="5"/>
      <circle r="32" fill="#ffb13c" stroke-width="5"/><circle r="24" fill="#264361" stroke-width="3"/>
      <path d="M0-23L6-7L23-7L10 4L14 19L0 10L-14 19L-10 4L-23-7L-6-7Z" fill="#fff296" stroke-width="2.5"/>
    </g>
  </g>`
}

function heart() {
  return `<g transform="translate(504 216)">
    <circle r="189" fill="url(#@glow)" stroke="none"/>
    <circle r="147" fill="#192d52" stroke-width="9"/>
    <circle r="143" fill="none" stroke="#52e6bf" stroke-width="6"/>
    <circle r="131" fill="none" stroke="#ffda77" stroke-dasharray="2 14" stroke-width="7"/>
    ${repeat(12, n => `<path transform="rotate(${n * 30})" d="M-12-139L-8-158H8L12-139Z" fill="#38b9bc"/>`)}
    <path d="M-86-45Q-121-129-47-153V-188L-18-189V-146L-5-147V-179L23-180L22-145L37-138L54-172L78-158L57-115Q83-94 72-47Z" fill="url(#@gum)" stroke-width="7"/>
    <path d="M-78-90Q-81-128-39-145L-38-174M3-164V-148M59-157L45-129" fill="none" stroke="#ffba8d" stroke-width="7"/>
    <path d="M-45-36C-39-105 46-123 87-131L98-101Q23-89 29-20Z" fill="#35c9cf" stroke-width="7"/>
    <path d="M-26-76Q-6-102 59-117" stroke="#afffea" stroke-width="6" fill="none"/>
    <path d="M-71-41C-58-74-16-71-3-45C29-90 110-71 95-5Q88 46 3 107Q-126 35-71-41Z" fill="url(#@gum)" stroke-width="8"/>
    <path d="M-60-35Q-38-64-18-43M14-41Q40-62 62-44" fill="none" stroke="#ffe0a4" stroke-width="9"/>
    <path d="M-58 26Q-41 56 1 85Q47 52 65 23Q41 44 2 44Q-25 46-58 26" stroke="none" fill="#ba2358"/>
    <path d="M-92 9L-43 9L-25-6L-12 25L4-30L22 30L39 0L48 7L97 7" fill="none" stroke-width="11"/>
    <path d="M-92 9L-43 9L-25-6L-12 25L4-30L22 30L39 0L48 7L97 7" fill="none" stroke="#d7ff70" stroke-width="5"/>
    <path d="M-140 103Q-202 14-137-33L-110-16Q-153 29-96 85L-85 109M140 103Q202 14 137-33L110-16Q153 29 96 85L85 109" fill="#23b5b4" stroke-width="8"/>
    <path d="M-129-21Q-171 31-121 93M129-21Q171 31 121 93" fill="none" stroke="#a2ffe1" stroke-width="6"/>
    ${star(82, -64, 22)}${star(-96, 55, 17)}
  </g>`
}

const ground = `
  <path d="M127 324Q148 291 215 303Q263 267 368 278L688 275Q787 246 819 293Q922 287 910 349Q928 402 833 408Q788 450 673 428Q559 486 436 451Q339 465 260 423Q171 433 151 391Q65 381 127 324Z" fill="url(#@ground)" stroke-width="9"/>
  <path d="M142 342Q222 288 301 325Q328 359 400 383Q460 409 586 385Q717 352 745 302Q837 270 900 353Q826 334 768 384Q716 373 665 405Q637 437 563 432Q361 444 297 386Q260 348 142 342Z" fill="#1db2ae" stroke="none"/>
  <path d="M160 358Q333 417 485 425Q690 456 792 366Q811 352 880 356Q872 435 733 421Q577 484 451 437Q295 475 160 358Z" fill="url(#@dots)" stroke="none"/>
  <path d="M186 344Q256 317 301 355M706 348Q807 294 849 345M249 364L264 369M660 369L684 361" fill="none" stroke="#85f7ce" stroke-width="6"/>
`

function road() {
  const shape = 'M475 300C461 333 357 336 373 388C388 434 549 422 488 466Q572 490 692 434C651 386 518 406 503 377C496 360 576 340 529 300Z'
  return `<g>
    <path d="${shape}" fill="url(#@road)" stroke-width="7"/>
    <path d="M475 300Q500 293 529 300" fill="none" stroke="#ffe980" stroke-width="6"/>
    <path d="M477 309C455 342 345 349 394 397Q411 412 480 420M535 316C544 339 488 354 494 376Q498 399 542 402" stroke="#ffce78" fill="none" stroke-width="6"/>
    <path d="M490 308Q487 326 469 333M451 341Q432 349 429 356M432 373Q438 384 459 386M481 397Q511 401 523 405M551 418Q585 428 583 453" stroke="#fff1a7" stroke-width="6" fill="none"/>
    <path d="M633 434Q657 430 660 425M432 412L445 414" stroke="#ff9e7d" stroke-width="6"/>
    ${[[424, 330, .57], [548, 332, .57], [359, 373, .9], [544, 388, .93], [646, 411, 1.14]].map(([x, y, scale]) =>
      `<g transform="translate(${x} ${y}) scale(${scale})">
        <ellipse rx="15" ry="5" fill="#39235c" stroke="none"/>
        <path d="M-6 0L-4-28H4L6 0Z" fill="#ef7249"/>
        <path d="M-8-22H8L12-34L0-44L-12-34Z" fill="#ffb332"/>
        <path d="M-5-26H5L7-34L0-39L-7-34Z" fill="#fffdb1" stroke="none"/>
      </g>`).join('')}
  </g>`
}

function tower(x: number, y: number, scale: number) {
  return `<g transform="translate(${x} ${y}) scale(${scale})">
    ${flag(0, -44, 44, '#ff7982')}
    <path d="M-35 47H35V154H-35Z" fill="#1ba9b2"/>
    <path d="M-24 65H-11V139H-24ZM2 65H16V139H2Z" fill="#225176"/>
    <path d="M-43 54Q-20 43 0 0Q15 37 43 54Q0 68-43 54" fill="#fa566a"/>
    <path d="M-20 55L0 6L17 56Q0 61-20 55" stroke="none" fill="#ffdb7c"/>
    ${lights('M-34 51Q1 61 34 51', 9, 4)}
  </g>`
}

function coral(x: number, y: number, rot: number, scale: number, other = false) {
  const tips = other ? '#ffc25e' : '#58ffe1'
  return `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${scale})">
    <path d="M-16 0C-8-54-54-34-60-72C-63-96-39-94-41-77Q-38-67-18-65Q-21-84-33-100C-42-126-15-137-9-112Q-5-78 3-61Q22-72 19-90C17-109 42-108 40-87Q39-62 12-43Q14-29 10-19Q19-36 37-45C62-62 70-32 44-27Q21-14 21 5Z" fill="${other ? '#ea4367' : '#2496a3'}" stroke-width="6"/>
    <path d="M-48-81Q-54-73-39-65M-25-111Q-19-108-17-93M28-92Q27-88 30-88M48-39L41-36" fill="none" stroke="${tips}" stroke-width="5"/>
    <path d="M-2-29Q-4-60-14-81M-14-58L-27-61" fill="none" stroke="${other ? '#ac2658' : '#166379'}"/>
  </g>`
}

function hills() {
  return `<g>
    ${coral(209, 364, -32, .92)}${coral(125, 349, -29, .6, true)}
    ${coral(833, 358, 16, 1.07, true)}${coral(888, 351, 35, .76)}
    ${coral(338, 401, -32, .54, true)}${coral(737, 379, 17, .54)}
    <path d="M66 348Q67 326 100 328Q135 330 155 350Q200 331 229 369Q256 358 274 387Q331 376 371 420Q419 419 451 449Q372 472 329 453Q255 458 234 428Q154 432 132 401Q50 404 66 348Z" fill="#803060" stroke-width="7"/>
    <path d="M66 347Q100 312 153 353Q200 328 227 373Q263 359 273 391Q317 377 357 410Q315 399 284 422Q226 391 193 409Q174 375 146 389Q93 391 66 347" fill="url(#@gum)"/>
    <path d="M82 345Q104 334 131 350M170 353Q191 347 207 365M247 379L254 382M288 396Q304 391 317 397" stroke="#ffc588" stroke-width="7" fill="none"/>
    <path d="M711 404Q770 362 802 374Q821 338 867 352Q908 306 948 351Q974 408 877 406Q840 443 798 428Q758 459 688 433Z" fill="#722758" stroke-width="7"/>
    <path d="M702 413Q761 361 807 377Q825 329 867 354Q915 306 945 352Q940 383 882 378Q850 404 818 391Q799 414 750 401Z" fill="url(#@gum)"/>
    <path d="M898 341Q914 332 929 348M823 361Q836 345 857 357M772 382L785 381" stroke="#ffb28e" stroke-width="6" fill="none"/>
    <path d="M95 381Q133 404 171 389Q195 429 245 412Q256 433 316 435Q333 450 404 443M746 424Q790 421 809 406Q858 415 872 394Q896 402 921 389" stroke="#bd4385" stroke-width="5" fill="none"/>
  </g>`
}

function atmosphere() {
  const sky = repeat(58, i => {
    const x = Math.round(500 + 453 * Math.sin(i * 35.1))
    const y = Math.round(236 + 209 * Math.cos(i * 47.765))
    return `<circle cx="${x}" cy="${y}" r="${i % 3 + .8}" fill="${i % 2 ? '#3adde4' : '#ffeaa1'}" opacity="${.28 + i % 4 * .2}"/>`
  })
  const bubbles = [[70, 260, 12], [120, 213, 6], [99, 145, 18], [141, 83, 7], [359, 54, 7], [584, 48, 14],
    [620, 69, 6], [882, 73, 9], [942, 206, 17], [911, 231, 6], [810, 463, 8], [249, 467, 7]]
    .map(([x, y, r]) => `<g transform="translate(${x} ${y}) scale(${r! / 10})">
      <circle r="10" stroke="#49c9ce" stroke-width="1" fill="#46b9d1" fill-opacity=".12"/>
      <path d="M-7-2Q-6-6-3-7M3 7L5 6" stroke="#b4fff3" stroke-width="2" fill="none"/>
    </g>`).join('')
  return `<g stroke="none">
    <ellipse cx="507" cy="248" rx="480" ry="250" fill="url(#@sky)"/>
    <path d="M364 300L195 15L298 26Z M446 300L330 4H425Z M570 262L638 9H711Z M685 284L909 17L965 87Z" fill="url(#@beam)"/>
    ${sky}${bubbles}
  </g>`
}

export function scene(core = false): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 500" aria-hidden="true"
      stroke="${ink}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" fill="none">
    <defs>${gradients}</defs>
    ${atmosphere()}
    ${tower(368, 126, .9)}${tower(655, 139, .97)}
    ${wheel()}${ride()}
    ${tower(190, 229, .75)}${tower(806, 225, .69)}
    ${ground}
    ${core ? heart() : gate()}
    ${road()}${hills()}
    ${cell(426, 52, -24, .69)}${cell(80, 207, 32, .91)}${cell(911, 135, -24, .86)}
    ${cell(175, 415, -17, 1.2)}${cell(880, 425, 27, .73)}
    ${star(132, 133, 12)}${star(510, 65, 16)}${star(637, 131, 12)}${star(316, 126, 14)}
    ${star(903, 272, 14)}${star(384, 405, 12)}${star(189, 388, 17)}${star(820, 373, 13)}
    ${star(682, 383, 7, '#caff52')}${star(744, 156, 14, '#caff52')}${star(278, 262, 8, '#bafff9')}
  </svg>`
  return svg.replaceAll('@', 'park' + nextScene++ + '-')
}
