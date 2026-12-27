// The skyline and its reflection share one silhouette. All decorative variation
// is deterministic so that picking a seat never reshuffles the night sky.
const repeat = (n: number, draw: (i: number) => string) => Array.from({ length:n }, (_, i) => draw(i)).join('')
function noise(i:number) {
  const x = Math.sin((i + 1) * 12.9898) * 43758.5453
  return x - Math.floor(x)
}
const needle = (x: number, y: number, s: number, c: string) =>
  `<path transform="translate(${x} ${y}) scale(${s})" fill="${c}" d="M0 -90L-8-62L-4-63L-14-42L-8-44L-21-19L-12-22L-25 1H25L13-23L21-19L8-46L15-42L4-64L8-62Z"/>`
const woods = (n: number, y: number, base: number, color:string) => repeat(n, i => {
  const x = 1120*i/n - 10
  return needle(x, y + 34 * Math.sin(i/n * 9), base * (.5 + noise(i)), color)
})

function tower(x:number, y:number, w:number, roof:number, h:number, flag=false) {
  const left = -w/2
  return `<g transform="translate(${x} ${y})">
    <path d="M${left} 0h${w}v${h}h-${w}z" fill="url(#stone)"/>
    <path d="M${left} 1v${h}h4V1M${-left-6} 1v${h}h6V1" fill="#141e36"/>
    <path d="M${left-4} 0H${4-left}L${w*.17} ${-roof*.46}L0 -${roof}L${-w*.18} ${-roof*.46}Z" fill="#122139" stroke="#0f182d" stroke-width="2"/>
    <path d="M0 -${roof}L${w*.17} ${-roof*.46}L${5-left} 0L${w*.18} -4Z" fill="#718a9f" opacity=".8"/>
    <path d="M${left-4} 1h${w+8}M${left-2} 7h${w+4}M${left-2} 49h${w+4}" stroke="#111c30" stroke-width="4"/>
    <path d="M${left} 4h${w}M${left} 51h${w}" stroke="#97adb5" opacity=".55"/>
    <path d="M0 -${roof-2}v-17" stroke="#121b30" stroke-width="2"/>
    ${flag ? `<path d="M1 -${roof+15}q9 -6 21 0t21 -2q-10 15 -24 11t-18 1" fill="#a25648" stroke="#ffd08f"/>` : ''}
    ${repeat(Math.floor(h/39), row=> repeat(3,i=>{
      const lit=noise(x+row*13+i*5)>.39
      return `<path transform="translate(${(i-1)*w*.22} ${18+row*37})" d="M-2 14V3L0-1L2 3V14Z" fill="${lit?'#ffcd77':'#101d35'}" ${lit?'stroke="#ea9251" stroke-width="1"':''}/>`
    }))}</g>`
}

function hall(x:number,y:number,w:number,h:number) {
  return `<g transform="translate(${x} ${y})">
    <path d="M0 0h${w}v${h}H0z" fill="#263953"/>
    <path d="M-8 1l34 -55h${w-50}l35 55Z" fill="#13243b" stroke="#587998" stroke-width="2"/>
    <path d="M0 2h${w}M3 43h${w-3}" stroke="#0c1a31" stroke-width="5"/>
    ${repeat(Math.floor(w/16),i=>`<path transform="translate(${i*16+6} 0)" d="M-4 36V17L0 9L4 17V36Z" fill="${i%5===3?'#1a273e':'#ffe6a4'}" stroke="#101c33" stroke-width="2"/>
      <path d="M${i*16+6} 11v27" stroke="#86563c"/>`)}
    ${repeat(Math.floor(w/31),i=>`<path transform="translate(${i*31+17} -12)" d="M-6 10v-16L0-19L6-6V10Z" fill="#2c3c55" stroke="#0e172b" stroke-width="2"/>`)}</g>`
}

export function castle() {
  const rock='M-10 541L63 517L130 512L212 475L298 463L340 407L393 400L430 353L491 329L582 365L702 341L755 360L779 400L828 421L855 477L1006 519L1110 545V555H-10Z'
  return `<svg class="sky" viewBox="0 0 1100 716" aria-hidden="true">
  <defs>
    <linearGradient id="night" x2="0" y2="1"><stop stop-color="#14213c" stop-opacity="0"/><stop offset=".48" stop-color="#3d6581"/><stop offset=".76" stop-color="#70a3ab"/><stop offset="1" stop-color="#16233b"/></linearGradient>
    <linearGradient id="stone"><stop stop-color="#18243c"/><stop offset=".55" stop-color="#334965"/><stop offset="1" stop-color="#697489"/></linearGradient>
    <radialGradient id="moonlight"><stop stop-color="#ffffca" stop-opacity=".7"/><stop offset=".42" stop-color="#b5ecf1" stop-opacity=".23"/><stop offset="1" stop-color="#89d6fb" stop-opacity="0"/></radialGradient>
    <linearGradient id="cliff" x2="0" y2="1"><stop stop-color="#1b2c45"/><stop offset="1" stop-color="#091428"/></linearGradient>
    <linearGradient id="water" x2="0" y2="1"><stop stop-color="#48778b"/><stop offset="1" stop-color="#07142b"/></linearGradient>
    <g id="walls">
      ${hall(386,291,350,152)}${tower(472,205,38,86,190)}${tower(512,180,54,104,219,true)}
      ${tower(638,237,53,123,165)}${tower(420,265,54,85,155)}${tower(564,233,54,88,146)}
      ${hall(462,304,258,123)}${tower(705,269,64,129,130,true)}
      ${tower(615,279,35,72,125)}${tower(664,302,36,55,90)}
      ${hall(340,355,208,92)}${tower(365,312,43,82,120)}
      ${tower(537,282,61,110,120)}${tower(582,320,36,77,76)}
      ${tower(759,328,40,75,111)}${tower(402,351,26,52,84)}
      <path d="${rock}" fill="url(#cliff)"/>
      <path fill="#30465b" d="M218 476l80-13 42-56-20 62-45 21zm280-145-25 91-66 63 23-66-36 19 39-84zm193 14 47 74-22-12-11 38-42-79zm50 20 34 46-9 53-18-58z"/>
      <path fill="#101c31" d="M248 434H-5v-36h265v97h-12V436Q207 390 176 436V502H158V436Q117 390 86 436V522H67V436Q31 390 -5 436V547H-20V394H258Z" fill-rule="evenodd"/>
      <path d="M-10 393H290" stroke="#bb9967" stroke-width="3"/>
      ${tower(285,367,32,49,114)}${tower(815,398,33,57,82)}
      ${woods(115,551,.7,'#0e2033')}
    </g>
  </defs>
  <path fill="url(#night)" d="M0 0h1100v716H0z"/>
  <circle cx="805" cy="181" r="220" fill="url(#moonlight)"/>
  ${repeat(137,i=>`<circle cx="${noise(i*14)*1100}" cy="${noise(i*3+5)*334}" r="${i%8===0?1.7:.9}" fill="#f2f6d5" opacity="${.28+noise(i)*.68}"/>`)}
  <circle cx="805" cy="181" r="64" fill="#ffefc0"/>
  <path d="M755 187q18 48 81 49a63 63 0 0 1-81-49" fill="#ffdb9d"/>
  <g fill="#98b9c9" opacity=".35"><path d="M687 224q34-19 69-11 26-31 70-12 65-19 87 0l82 12zM28 247q76-32 160-9 86-47 161-3l47 5zM835 137q33-18 66-13 38-19 85 1l40 5z"/></g>
  <path d="M0 302l130-91 45 63 64 25 58-26 152 98 210-40 106-45 64 18 179-113 92 90V536H0Z" fill="#35536f"/>
  <path d="M866 326l142-135-39 73-25-3-32 59zM0 302l130-91-22 60-27-6-44 66z" fill="#83a6b0" opacity=".6"/>
  <path d="M0 285l205 90 83-37 214 61 345-24 253-86v260H0Z" fill="#213e59"/>
  ${woods(125,435,.83,'#223b52')}
  <use href="#walls"/>
  <path d="M0 538H1100V716H0Z" fill="url(#water)"/>
  <use href="#walls" transform="translate(0 853) scale(1 -.585)" opacity=".34"/>
  ${repeat(89,i=>`<path d="M${noise(i*2)*1100} ${540+noise(i*7+1)*165}h${noise(i)*92}" stroke="#7eaebb" stroke-width="${i%3+1}" opacity=".28"/>`)}
  ${repeat(25,i=>`<path d="M${721+noise(i*5)*128} ${540+i*5}h${9+noise(i)*68}" stroke="#fddc96" stroke-width="2" opacity=".65"/>`)}
  ${repeat(23,i=>needle(i*14-3,720-80*noise(i),1.65+noise(i)*1.95-i*.066,'#081426'))}
  ${repeat(22,i=>needle(1105-i*14,720-58*noise(i),1.95+noise(i)*2.1-i*.083,'#081426'))}
  <g stroke="#0f1f34" fill="none" stroke-width="3.5" stroke-linecap="round"><path d="M233 182q10-2 16 6 3-9 14-13m30 30q13-3 17 4 5-10 13-9m-35-40q6 0 11 4 2-6 7-8"/></g>
  </svg>`
}
