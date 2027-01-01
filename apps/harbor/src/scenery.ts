// Poster artwork in three planes: the hill town, the harbour and the schooner.
// Vary the individual buildings and ripples without carrying any visual state.
const repeat = (count: number, render: (i: number) => string) =>
  Array.from({ length: count }, (_, i) => render(i)).join('')

const facades = ['#ffda9d', '#fbba76', '#fdf0be', '#ed9654', '#faf2ce', '#f4c578']
const shadows = ['#ab654b', '#a65440', '#d09059', '#ad5843', '#879182', '#bf7d49']

function house(x: number, y: number, w: number, h: number, i: number) {
  const n = i % facades.length
  const windows = Math.max(2, Math.floor(w / 13))
  const rows = Math.max(1, Math.floor(h / 17))
  const roof = i % 2 ? '#c35232' : '#dc6635'
  return `<g transform="translate(${x} ${y})">
    <path d="M0 0h${w}v${h}H0Z" fill="${facades[n]}"/>
    <path d="M${w} 0l11 -2v${h}l-11 2Z" fill="${shadows[n]}"/>
    <path d="M-3 1l10 -9h${w-3}l9 7l-12 3Z" fill="${roof}"/>
    <path d="M${w} 2l-5 -10h9l9 7ZM-2 2h${w+2}v2L1 3Z" fill="#843d36"/>
    ${repeat(rows, r => `<path fill="#37565a" d="${repeat(windows,c =>
      `M${Math.round((c+.5)*w/windows)-2} ${r*16+8}h4v7h-4z`)}"/>`)}
    <path fill="#3f5149" d="M${w+4} 7h3v7h-3z"/>
    ${h>38 && i%4===0 ? `<path d="M3 16h${w-5}v6H3Z" fill="#843f32"/><path d="M3 18h${w-5}" stroke="#fdd087" stroke-width="2"/>` : ''}
  </g>`
}

const town = repeat(5, r =>
  repeat(11, i => {
    const x = 995 + (4-r)*64 + i*(39+r*6) + (i*37+r*11)%16
    const base = 456 + r*48 - Math.floor((x-1200)*(4-r)*.09)
    const w = 34+r*6+(13*i+7*r)%18, h = 30 + r*6+(r*7+i*19)%28
    return x>1630 ? '' : house(x,base-h,w,h,i*5+r*11)
  }))

function cypress(x: number, y: number, h: number) {
  return `<g transform="translate(${x} ${y}) scale(${h/100})">
    <path fill="#163f43" d="M-3 0l1-20c-10-6-10-16-8-27l-1-8 4-16 1-12 6-17 4 14 2 17 4 8-1 6 3 12-2 15-6 10L3 0Z"/>
    <path fill="#38705b" d="M-9-33l2-17-1-4 3-13 1-12 4-21 2 21-4 22 1 11-2 6 1 13-6 5Z"/>
  </g>`
}

const paper = `<defs>
  <linearGradient id="port-sky" x2="0" y2="1">
    <stop stop-color="#278eab"/><stop offset=".33" stop-color="#70c8ca"/>
    <stop offset=".69" stop-color="#fee2a3"/><stop offset="1" stop-color="#ec9855"/>
  </linearGradient>
  <linearGradient id="port-sun" x2="0" y2="1">
    <stop stop-color="#fff5a9"/><stop offset=".76" stop-color="#ffd36a"/><stop offset="1" stop-color="#ffb356"/>
  </linearGradient>
  <linearGradient id="port-water" x2=".15" y2="1">
    <stop stop-color="#58b9b8"/><stop offset=".34" stop-color="#198e9a"/>
    <stop offset=".76" stop-color="#06647d"/><stop offset="1" stop-color="#073c57"/>
  </linearGradient>
  <linearGradient id="port-sail" x1="0" x2=".8" y2="1">
    <stop stop-color="#fffbed"/><stop offset=".43" stop-color="#fff2c7"/>
    <stop offset="1" stop-color="#e6a959"/>
  </linearGradient>
  <linearGradient id="port-glint" x2="0" y2="1">
    <stop stop-color="#fff9c7"/><stop offset="1" stop-color="#f8bc54" stop-opacity=".24"/>
  </linearGradient>
  <path id="port-gull" d="M-37-15Q-14-17 0 0 14-13 38-9 13-8 0 6-12-10-37-15Z"/>
  <path id="port-ripple" d="M0 0l54 -4 23 3 70 1-56 4-20-2-45 2Z"/>
  <path id="port-spark" d="M-17 0L-3-2 0-13 3-2 17 0 3 2 0 13-3 2Z"/>
  <filter id="port-paper" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency=".54" numOctaves="3" stitchTiles="stitch"/>
    <feColorMatrix type="saturate" values="0"/>
  </filter>
  <pattern id="port-grain" width="160" height="160" patternUnits="userSpaceOnUse">
    <path filter="url(#port-paper)" d="M0 0h160v160H0Z"/>
  </pattern>
</defs>`

const sky = `<path fill="url(#port-sky)" d="M0 0h1600v671H0Z"/>
  <circle cx="912" cy="292" r="177" fill="#ffe89a" opacity=".14"/>
  <circle cx="912" cy="292" r="159" fill="url(#port-sun)"/>
  <g fill="#fff5d5">
    <path d="M0 112q114 18 174 8 134-23 224 7c70 25 144 6 208 18l76 18-99-7c-24-1-52 5-80 3l-156-15 80 20c-51 8-92-15-148-10C160 160 102 135 0 155Z"/>
    <path d="M0 230q61 1 111-20c48-14 112-7 144 16q56-8 98 18 42-11 85 10l106 10-159-5 93 9H0Z"/>
    <path d="M575 299c77 0 125 15 195 11l100 5-142 6-55-8-177 2 111-9Z"/>
    <path d="M1630 88l-141 16c-45-3-98-3-129 15-67 6-104 25-164 23l-94 7 110 4c43-6 73-3 114-11l-60 12 193-19c52 1 109-10 171-9Z"/>
    <path d="M1630 206q-55-10-90 18-20-5-42 14l-25 7 157-5ZM1081 352l104-5q56-18 83-6 32-19 76-5l46 13-78 3-60-2-119 9Z"/>
  </g>
  <path fill="#ffedc2" opacity=".72" d="M204 411l113-9c60-14 151-19 226-11l136 2 187 9-164 3-53 6H533l-5 4-193-2Z"/>
  <path fill="#ffefc2" opacity=".55" d="M0 316l97 14 96-3 76 9-122 5-147-4ZM1308 175l141-18 83-2-96 15ZM430 124l145-2 74 9-135-3Z"/>
  <path fill="#a5bba2" d="M0 418l217-38 78 47 82-6 190 82 106-19 53 12 89-27 90 32 41-15 31 5 88-38 48 10 54-28 48 15 47-31 34 8 104-82 79 15 50-38 81-17v340H0Z"/>
  <path fill="#649b90" d="M0 370l161 61 47-1 54 46 72 3 70 29 177 39 74-23 46 22 67-3 87 34 114-41 22 5 53-18 20 1 95-63 25-2 24-36 37-6 64-50 38-11 54 14 47-17 55-2 42-49 14 1 41-77 11 8v395H0Z"/>
  <path fill="#397f79" d="M0 456l107-44 66 40 77 17 66 54 91 23 99 10 48 29 84 19 75 4 70 24H0ZM880 616l131-50 49-41 84-17 73-76 26-9 15-17 56-3 58-26 52-28 62 3 72-70 42-4v345Z"/>
  <path fill="#1c6464" d="M0 496l131 10 134 76 48 6 72 28H0ZM1371 469l127-122 71-3 31-37v252Z"/>
  <g fill="#103f58">
    <use href="#port-gull" transform="translate(814 188) rotate(-17) scale(.8)"/>
    <use href="#port-gull" transform="translate(732 224) rotate(-8) scale(.48)"/>
    <use href="#port-gull" transform="translate(840 247) rotate(12) scale(.42)"/>
    <use href="#port-gull" transform="translate(1139 130) rotate(-9) scale(.56)"/>
    <use href="#port-gull" transform="translate(1206 102) rotate(14) scale(.8)"/>
    <use href="#port-gull" transform="translate(634 347) rotate(8) scale(.35)"/>
  </g>`

const water = `
  <path d="M0 614h1600v386H0Z" fill="url(#port-water)"/>
  <path d="M691 616l163 1-65 3 101 5-201 7 112 8-99 4 76 6-178 8 186 4-62 7 39 5-143 22 111-5-187 32 157-12-116 29 99-21 192 9 81-26 86-47-96-6 157-4-91-8 110-6-72-9 69-6Z" fill="url(#port-glint)" opacity=".86"/>
  <path fill="#195666" d="M1600 619h-454l38 13-87 5 93 7-22 8 112 3-51 11 182 27-48 17 237 73Z"/>
  ${repeat(118,i=>{
    const d = (i*97)%371, x=(i*827+Math.floor(i/7)*184)%1610-80
    const c=['#88ddce','#f7f2c5','#00546d','#004461','#0e8e98'][i%5]
    return `<use href="#port-ripple" fill="${c}" opacity=".${4+i%5}" transform="translate(${x} ${622+d}) scale(.${3+i%7} ${(.18 + d/360).toFixed(2)})"/>`
  })}
  <g fill="#fff0b0">${repeat(53,i=> {
    const d = (i*89)%385, x=840-d*.38+Math.sin(i*9)*(120+d*.36)
    return `<use href="#port-ripple" transform="translate(${Math.round(x)} ${614+d}) scale(.${1+i%8} ${(.14 + d/480).toFixed(2)})"/>`
  })}</g>
  <g fill="#fffacb">${[[640,719,1],[754,854,.6],[792,899,1],[1006,944,.56],[897,861,.56],[473,834,.4],[681,654,.5],[1148,846,.85],[641,972,.76],[1270,810,.5]].map(([x,y,s])=>
    `<use href="#port-spark" transform="translate(${x} ${y}) scale(${s})"/>`).join('')}</g>`

const village = `
  <g transform="translate(532 609)" fill="#fce8b6">
    <path d="M0 12L29-47V14Zm34-46 17 42-17 8Z"/>
    <path d="M-5 17Q21 23 60 14l-11 13H5Z" fill="#21505c"/>
    <path d="M30-52h3v75h-3Z" fill="#21505c"/>
    <path d="M31-50l15 5-15 1Z" fill="#b14e35"/>
    <path fill="#175465" opacity=".68" d="M0 29h49l-30 6 19 3-26-1Z"/>
  </g>
  <g transform="translate(442 603) scale(.52)">
    <path d="M-11 24L33-64V21Zm48-71 24 65-24 5Z" fill="#ffefb9"/>
    <path d="M-18 28h91l-19 8H0Z" fill="#21505c"/>
  </g>
  <path fill="#efaa5a" d="M1510 356l8-94h33v97Z"/>
  <path fill="#9d5338" d="M1542 260h11v99h-11Z"/>
  <path fill="#167176" d="M1506 265l3-7h48l4 7Zm6-10q0-24 20-30 20 6 20 30Z"/>
  <path fill="#e0b664" d="M1512 255q0-24 20-30-13 7-13 30Zm17-27v-15h4v15Z"/>
  <path fill="#3d5b5c" d="M1520 289v-9a7 7 0 0 1 14 0v9Z"/>
  ${cypress(1593,365,113)}${cypress(1450,387,93)}${cypress(1241,433,88)}
  ${town}
  <path fill="#97472e" d="M1011 607h589v31H989Z"/>
  <path fill="#ffc773" d="M1002 607h394v6H991Z"/>
  <path fill="#374b46" d="${repeat(32,i=>`M${1015+i*14} 611h5v28h-5z`)}"/>
  <path fill="#264950" d="M1020 628l62-7 67 5 31-2 80 4-65 7-57-2-64 4Z"/>
  <g transform="translate(1170 444)">
    <path fill="#f3b169" d="M-5-28h41v85H-5Z"/>
    <path fill="#a16b4b" d="M26-30h14v89H26Z"/>
    <path fill="#fff1bc" d="M-10-26h53v-5h-53ZM-7 3h47v-4h-47Z"/>
    <path fill="#165458" d="M-8-31c1-21 13-23 24-34 11 11 21 13 24 34Z"/>
    <path fill="#ffcb68" d="M-8-31c1-21 13-23 24-34C-2-48 2-38 0-31ZM15-73h2v11h-2Z"/>
    <path fill="#70483c" d="M0-6v-8a4 4 0 0 1 8 0v8Zm13 0v-8a4 4 0 0 1 8 0v8Z"/>
    <path fill="#fff2bc" d="M-23 20h61v32h-61Z"/>
    <path fill="#b4472b" d="M-29 22L8 4l39 18Z"/>
    <path fill="#764938" d="M-3 52V42a8 8 0 0 1 16 0v10Z"/>
  </g>
  ${cypress(1219,531,81)}${cypress(1232,535,95)}
  ${cypress(1562,440,103)}${cypress(1577,435,81)}
  <path fill="#a04d33" d="M1120 615v-35h126v35"/>
  <path fill="#fcb45d" d="M1113 585l8-11h112l18 11Z"/>
  <path fill="#323f42" d="${repeat(7,i=>`M${1125+17*i} 616v-16a6 6 0 0 1 12 0v16Z`)}"/>`

const lighthouse = `
  <path fill="#093f46" d="M1194 649l20-45 21-7 12-25 16-2 5-18 25-2 11-22 81 10 69-22 73-64 73-26v294Z"/>
  ${cypress(1271,587,76)}${cypress(1287,594,111)}${cypress(1458,535,91)}
  ${cypress(1491,514,142)}${cypress(1511,536,132)}${cypress(1529,520,95)}
  <g stroke="#113946" stroke-linejoin="round">
    <path d="M1383 196V137" stroke-width="4"/>
    <path d="M1383 155l32 6-32 6Z" fill="#b63629" stroke="none"/>
    <circle cx="1383" cy="141" r="5" fill="#f3b257" stroke-width="2"/>
    <path fill="#f9ca78" d="M1355 217h57v52h-57Z" stroke-width="4"/>
    <path fill="#41636b" d="M1398 217h14v52h-14Z"/>
    <path fill="#fff9cd" d="M1368 224h22v32h-22Z" stroke="none"/>
    <path fill="#183f4b" d="M1373 252v-14l5-11h4l5 11v14Z" stroke="none"/>
    <path d="M1355 237h57m-44-20v40m29-40v40" fill="none" stroke-width="3"/>
    <path fill="#e5512f" d="M1344 217l39-31 38 31Z" stroke-width="3"/>
    <path fill="#9d302e" d="M1383 186l10 32h28Z" stroke="none"/>
    <path fill="#fff5c3" d="M1346 214l37-28-13 12-15 16Z" stroke="none"/>
    <path stroke-width="5" d="M1342 218h82M1377 186h12"/>
    <path fill="#ba4632" d="M1346 278h74l25 289h-124Z" stroke-width="2"/>
    <path fill="#ffefb9" d="M1343 310h80l5 64h-91Zm-11 124h101l6 65h-112Z" stroke="none"/>
    <path fill="#f56638" d="M1347 281h19l-2 29h-20Zm-8 93h21l-4 60h-23Zm-11 125h23l-3 66h-27Z" stroke="none"/>
    <path fill="#fff9d8" d="M1344 310h20l-4 64h-22Zm-11 124h23l-5 65h-23Z" stroke="none"/>
    <path fill="#673638" d="M1390 279h30l24 284-35 2Z" stroke="none"/>
    <path fill="#b7916a" d="M1393 310h30l5 64h-31Zm8 124h32l6 65h-34Z" stroke="none"/>
    <path fill="#93332a" d="M1349 283h70v13l-57-5Zm16 137h17v6h-17Zm12-7h14v6h-14Zm-13-25h10v5h-10Zm-23 130h15v6h-15Z" stroke="none"/>
    <path fill="#dcab6e" d="M1380 362h16v6h-16Zm-7-7h13v6h-13Zm-19 82h11v5h-11Zm21 33h12v5h-12Zm7-7h14v6h-14Z" stroke="none"/>
    <path fill="#163a49" d="M1336 261h94l-6 15-10 6h-65l-11-8Z"/>
    <path fill="#f3ae5d" d="M1333 261h94v5h-94Z" stroke-width="2"/>
    <path d="M1337 262v-18h86v18m-76-17v17m13-17v17m13-17v17m16-17v17m13-17v17m12-17v17" fill="none" stroke-width="2"/>
    <path fill="#163a49" d="M1360 353v-18a6 6 0 0 1 12 0v18Zm-2 122v-19a7 7 0 0 1 14 0v19Zm7 92v-30a11 11 0 0 1 22 0v30Z"/>
    <path d="M1358 355h16m-19 122h20m-12 87v-27a13 13 0 0 1 10-13" stroke="#f8cc77" stroke-width="4" fill="none"/>
    <path fill="#fed78d" d="M1300 567h148v23h-148Z"/>
    <path fill="#d78a4c" d="M1394 566h53v20h-53Z" stroke="none"/>
    <path fill="#ffda91" d="M1433 504l48-14 40 14v61h-88Z"/>
    <path fill="#f3b05e" d="M1433 505h38v60h-38Z" stroke="none"/>
    <path fill="#9b3b32" d="M1421 507l30-26h54l27 26Z"/>
    <path fill="#e86a36" d="M1421 507l30-26h45l-27 26Z" stroke="none"/>
    <path fill="#173f4a" d="M1442 523h13v22h-13Zm46 2h15v40h-15Z"/>
    <path fill="none" stroke-width="3" d="M1320 566v-21h40m30 0h110v20m-162-20v21m69-21v21m17-21v21m20-21v21m17-21v21m19-21v21"/>
  </g>
  <path fill="#9e532f" d="M1184 662l62-33 42-49 57 4 35-6 48 7 32-16 67-10 73-43v206Z"/>
  <path fill="#efa557" d="M1192 656l42-31 50-54 43 2-36 11-10 21-10 4-9 22-24 2-15 17Zm122-52 35-19 26-9 14 4-35 13-27 30-17 1Zm83-20 21-5 49-18 31 1-71 29-20 24-19 10Z"/>
  <path fill="#633e36" d="M1226 680l39-40 24-7 19-25 5 8-8 23 24-7 11 9 44-27-6 26 19-5 27-26 16-4 13-19 52-20 95-35v186Z"/>
  <path fill="#123d46" d="M1161 668l16-10 32-5 23 5 30-16 30 9 43-14 13 7 8-8 32-9 22 9 17-11 36-22 14-1 35-24 25-2 63-25v196l-59-5-21-19-89-6-44-17-124-9-33-10-49-2Z"/>
  <path fill="#365951" d="M1168 666l13-8 29-3 21 5-21 1-10 8Zm101-20 25 6 12 9-25-2-26 10Zm47-1 20-8 9 9 16-7-11 12-19 4Zm77-15 15 9-26 9Zm72-26 12-2 34-24 26-2 53-18-36 36-48 21-48 25-27 3Z"/>
  <path fill="#f8c56d" d="M1184 666l31-5-17 8Zm158-25 11-10 14 2-16 7Zm139-41 47-27 32-2-33 6Z"/>
  <g fill="#093d44">
    <path d="M1489 575q-1-26 28-28 1-14 18-17l6-24q34-37 59-23v48l-26 6-14 8-7 12Z"/>
    <path d="M1212 631q-9-18 9-23 3-16 15-14-2-14 14-18 14-20 41-13l18 13-23-1-27 22-12 19Z"/>
  </g>
  <path fill="#48775a" d="M1208 619l13-12 6-13 13 2q-6-17 10-20 12-23 35-14l16 8-18-2-12 7-17 12-6 14-19 6-5 12Zm300-70 11-4 4-12 17-7 3-23q37-39 57-22v14l-33 10-4 16-15 6-6 13-19 10Z"/>
  <path d="M1142 662l23 5 60 2-27 4 81 3-61 3-48-6-31-1 9-4-46-4Zm160 20 57 2 22-5 54 13-64-4-45 2Z" fill="#d9e8bf"/>
  <path fill="#123c4b" opacity=".8" d="M1600 721l-61-1-28-12-47 3-60-15-57-2 38 12 53 5-44 1 56 13 110 21-80-2 120 31Z"/>
  <path fill="#145367" d="M1322 687l39 7 61 2-23 7 65 6-17 13 40 4-23 10-89 2 29-8-51 1 19-9-33-4 38-5-57-8 43-3Zm123 59-82 3 28 9-41 5 54 4-90 9 82 1-25 8 85-10-37-4 38-7-33-6Zm-117 51 77-8 72-1-53 7 12 4-59 8 31 5-81 2 25-8Z"/>
  <path fill="#f3bd68" opacity=".82" d="M1256 685l35-3 15 2 30-3-15 5-29 3-37-2Zm86 26 33-3-12 6-64 4Zm-16 19 43-6 28 3-26 1-21 4Zm52 9 45-3 18 2-71 5Zm-15 14 43-4 20 2-43 5Zm-52 17 51-6 23 3-16 4Zm47 19 42-1 35-6-27 8-62 2Zm-26 31 49-7-27 10-74 1Z"/>
  <path fill="#723336" d="M1377 700l37-1 48 10-47-6Zm-25 72 58-2-26 6Zm-55 67 72-10 15 4-24 3Z"/>
  <g fill="#fff1ba">
    <use href="#port-spark" transform="translate(1344 713) scale(.5)"/>
    <use href="#port-spark" transform="translate(1370 757) scale(.56)"/>
    <use href="#port-spark" transform="translate(1316 821) scale(.8)"/>
  </g>`

const schooner = `
  <path fill="#073b54" opacity=".8" d="M732 788l57 10-18 17 102-1-49 10 126 1-87 13 61 4-36 11 95-5-7 12 78-15-37-4 110-12-47-5 80-9-66-1 48-10-157 2-99-18Zm186 79 135-3-93 14Zm-39 24 126-6-52 10Zm79 24 35-1-28 9Z"/>
  <path fill="#355957" d="M833 804l176-8 131 6-37 12-86 1-39 8-146-12Z"/>
  <g fill="none" stroke="#154051" stroke-linecap="round">
    <path d="M676 663L880 352l156-108 168 464M729 721l151-369 163 379m-17-462-149 425 163-438m128 439-125-411-153 90M877 352l151 31-4 333M688 659l30 48 43 57m-61-95 62 81" stroke-width="2.6"/>
    <path d="M869 705l13-378M1025 727l13-519M655 648l163 87M805 639l190 15M997 656l258 20M1040 394l139-93M881 457l119-81" stroke-width="8"/>
    <path d="M866 693l13-365M1022 723l13-512M655 645l163 87M805 637l190 15M997 654l258 20M1039 391l139-93M881 454l119-81" stroke="#c48441" stroke-width="3"/>
    <path d="M837 377l79 5m-88 93 98 7m-77-50 60 4m93-155 67 5m-86 64 102 6m-89 66 64 4" stroke-width="5"/>
    <path d="M794 693l87-318 63 353M955 729l77-447 83 430M1052 287l112 31-15 394M677 664l109 61 52-348m50-15 114 353m173-409 66 375-50 30" stroke-width="1.8"/>
    <path d="M760 716l108-373m21 33 67 307 64-374M667 659l158 49 75-318m119-101-201 433 83-225m153-195 83 412m-218-36 120-418" stroke-width="1" opacity=".76"/>
  </g>
  <g fill="#da472d">
    <path d="M1039 223c41 18 58-19 103 1l-20 8 26 15c-43-13-69 25-109 8Z"/>
    <path d="M882 337q16 12 46 2l-15 10 17 8q-28-3-48 3Z"/>
  </g>
  <path d="M1040 243q23 10 59-4-25 23-59 15Z" fill="#a22927"/>
  <path fill="#ffbf5b" d="M1054 239l6-6 7 6-7 6Z"/>
  <circle cx="1038" cy="210" r="6" fill="#ffd471" stroke="#654933" stroke-width="2"/>
  <circle cx="882" cy="326" r="5" fill="#ffd471" stroke="#654933" stroke-width="2"/>
  <g fill="url(#port-sail)" stroke="#ae6b38" stroke-width="1.25" stroke-linejoin="round">
    <path d="M693 643L867 382Q793 536 792 659 745 646 693 643Z"/>
    <path d="M757 656Q814 530 872 436Q837 575 855 673Z"/>
    <path d="M885 448L889 372Q970 373 996 378Z"/>
    <path d="M884 464L993 384Q969 552 997 645L880 633Q864 556 884 464Z"/>
    <path d="M1043 383l3-129q54 45 115 56Z"/>
    <path d="M1042 398L1168 312Q1172 513 1240 667L1037 650Q1004 531 1042 398Z"/>
  </g>
  <g fill="#fff9dc">
    <path d="M694 643Q776 530 867 382L749 579Z"/>
    <path d="M762 654q50-110 104-205-42 96-85 205Z"/>
    <path d="M885 466L990 390q-88 75-108 137Z"/>
    <path d="M1043 398l124-85q-80 68-138 159Z"/>
    <path d="M1044 382l3-126q16 20 55 38l-28-7Z"/>
  </g>
  <g fill="#bf763e">
    <path opacity=".6" d="M985 432Q964 589 996 646L880 633q57-5 86-19 12-113 19-182Z"/>
    <path d="M755 655l96 16q-22-56 4-152-33 112-100 136ZM707 639l85 20q0-60 12-105-11 60-27 90Z" opacity=".58"/>
    <path d="M1038 649l200 16q-51-101-65-271c-8 145 6 182 18 218q-102 44-153 37Z" opacity=".6"/>
    <path d="M1102 654l138 13-27-61-1 37ZM1043 383l117-72-60-10 27 13Z" opacity=".8"/>
  </g>
  <g fill="none" stroke="#c98747" opacity=".68" stroke-width="1.35">
    <path d="M885 466l111 178M992 386L884 632M1045 401l191 263M1165 316l-125 331" opacity=".34"/>
    <path d="M777 655q10-97 77-245m-108 236 77-189M832 669q-15-62 26-196M814 664q4-84 45-196"/>
    ${repeat(5,i=>`<path d="M${900+i*18} ${454-i*13}q-25 ${104+i*9} -2 ${181+i*15}"/>`)}
    ${repeat(7,i=>`<path d="M${1051+i*17} ${395-i*12}Q${1014+i*25} ${527-i*7} ${1063+i*25} ${652+i*2}"/>`)}
    <path d="M880 589q36 9 108 7M1029 596q79 18 184 9M1037 637q91 14 196 14M1044 330l69-33"/>
  </g>
  <g stroke="#173644" fill="none">
    <path stroke-width="2" d="M886 368l-14 324m155-413-16 434m155-402 19 381m-58 10 126-26-66 37M796 611l-23 96m26-88-9 88M683 661l107 61 90-73m12-21 99 23-19 64 61-62M860 491l-39 217 50-195 33 199m-6-76 6 80m131-291 59 296m-100-67 17 60 29-62M990 651l-78 66"/>
    <path stroke-width="3.5" d="M865 477l-67 231M875 474l-29 242M1016 417l-64 300m76-302-35 302m34-291 30 292"/>
    ${repeat(22,i=>`<path d="M${864-3*i} ${479+11*i}l${10+1.85*i} 2M${1015-2.95*i} ${423+i*13}h${12+1.32*i}"/>`)}
  </g>
  <path fill="#974629" stroke="#153442" stroke-width="3" d="M815 715v-32h63v29l43-10h48v24h77v-37h84v-10h41v49Z"/>
  <path fill="#ffdc8c" d="M807 679h74v8h-74Zm11 10h34v23h-34Zm228 1h80v22h-80Zm-7-6h94v6h-94Zm88-10h47v7h-47Z"/>
  <path fill="#173745" d="M824 692h9v12h-9Zm15 0h9v12h-9Zm216 2h12v13h-12Zm19 0h12v13h-12Zm19 0h12v13h-12Zm19 0h10v13h-10Z"/>
  <path stroke="#203540" stroke-width="4" fill="none" d="M734 705l54 3 169 10 108-1 128-17m-409 16v-24l153 10 110 3v17m130-14v-23h18v27"/>
  <path stroke="#153442" stroke-width="2.5" d="${repeat(12,i=>`M${796+i*21} ${693+Math.min(i*1.45,12)}v19`)}"/>
  <path fill="#143044" d="M699 689c85 25 297 43 494 9l-13 68-35 19-20 13-321 2-51-38Z"/>
  <path fill="#8a3827" d="M713 700q261 47 477 6l-7 35q-162 36-421 16Z"/>
  <path fill="#d67432" d="M713 698Q939 738 1189 704L1185 715Q918 744 736 715Z"/>
  <path d="M697 685Q906 744 1195 697L1195 703Q915 746 705 692ZM739 722Q912 759 1187 719L1185 728Q900 762 747 730ZM761 752Q997 778 1181 742L1180 747Q940 778 764 757Z" fill="#ffcd69"/>
  <path d="M861 770q164 6 294-4l-43 21-282 3-44-26Z" fill="#102b3c"/>
  <g fill="#102d3c" stroke="#f8ac4e" stroke-width="2">
    ${repeat(11,i=>`<circle cx="${795+i*33}" cy="${Math.round(735+Math.sin((i+1)*.28)*13)}" r="5"/>`)}
  </g>
  <path d="M1151 716h22v16h-22z" fill="#1b3741" stroke="#f8b148" stroke-width="3"/>
  <path d="M1158 716v16m7-16v16" stroke="#f8b148" stroke-width="2"/>
  <path d="M713 696l38 43 22-4 12 24 24 13-6-33-45-35Z" fill="#be542b"/>
  <path d="M717 700l40 23 22 17-11-8-28-11Zm42 49 21 9 14 15-17-6Z" fill="#fac36a"/>
  <path fill="#173749" d="M779 719a7 7 0 1 1-6-12 7 7 0 0 1 6 12Z"/>
  <path d="M760 715l5-3 10 8 12-6 4 3-12 7 7 12 8-6 3-8 2 14-13 10-18 2-6-8 9 3 10-4-9-12-11 4-3-5 11-4Z" fill="#153442"/>
  <path fill="#eef5cf" d="M685 774l54 6-28-14 32 6-25-24 34 14-7-19 23 17 9-4 7 13 26 4-8 4 31 16 83-6-9 6 98-3 49-7 44 3 35-11-17 11 75-10 29-12-15 13 67-6-34 7 36 2-78 10-74 8-189 5-95-2-29-8-61-9Z"/>
  <path fill="#6dacac" d="M682 777l88 7-25-12 33 9 20 7 74 9 152-1 83-6-33 9-178 5-60-3-19-3-54-4 10-3-78-11Zm400 25 112-14-50 10 27 1-37 4Z"/>
  <path d="M666 777l26 8 62 4-23 2-66-2-48-13Zm453 25 71-9-29 10-75 7Z" fill="#fff4ce"/>`

const pier = `
  <path fill="#cf7841" d="M1118 1000l482-159v159Z"/>
  <path fill="#f3a955" d="M1072 1000l528-177v18l-468 159Z"/>
  <path fill="#74412d" d="M1130 1000l470-159v10l-450 149ZM1286 1000l314-120v5l-299 115ZM1428 1000l172-72v7l-157 65ZM1556 1000l44-20v6l-28 14Z"/>
  <path fill="#a5532a" d="M1247 1000l199-76-52 25ZM1310 937l103-30 52-14-26 9Zm66 48 195-84-83 43Z"/>
  <path fill="#143849" d="M1181 1000l328-107 60 17 31 16v74Z"/>
  <path fill="#133849" d="M1386 927l11-88-12-11 6-29q52-19 118-2l12 28-14 16 15 68Q1452 938 1386 927Z"/>
  <path fill="#315966" d="M1415 912l11-64 23-5 5 62Zm-28-102 44 14-1 16-42-9Z"/>
  <ellipse cx="1453" cy="801" rx="66" ry="17" fill="#527179" stroke="#0c3946" stroke-width="4"/>
  <path fill="#ffa853" d="M1388 801q10-21 75-15-58 4-68 17Z"/>
  <g stroke-linecap="round" fill="none">
    <path d="M1608 787q-111 82-219 73c-13 9-11 24 11 25q165 9 109-36M1387 883q-12 15 3 21 135 31 136-21l130-25" stroke="#163742" stroke-width="22"/>
    <path d="M1608 787q-111 82-219 73c-13 9-11 24 11 25q165 9 109-36M1387 883q-12 15 3 21 135 31 136-21l130-25" stroke="#be7440" stroke-width="15"/>
    <path d="M1608 783q-111 82-219 73c-13 9-11 24 11 25q165 9 109-36M1387 879q-12 15 3 21 135 31 136-21l130-25" stroke="#ffd484" stroke-width="7" stroke-dasharray="4 6"/>
  </g>`

export const scenery = `<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">
  ${paper}${sky}${water}${village}${lighthouse}${schooner}${pier}
  <path fill="url(#port-grain)" opacity=".115" style="mix-blend-mode:overlay" d="M0 0h1600v1000H0Z"/>
</svg>`
