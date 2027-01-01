import { backSvg, faceSvg } from './cards.js'
import type { Card, View } from './game.js'

type Point = { x: number; y: number; width: number; angle: number }
type Target = Point & { node: HTMLElement }

function position(node: HTMLElement): Target {
  const box = node.getBoundingClientRect()
  return { node, x: box.x + box.width / 2, y: box.y + box.height / 2,
    width: node.offsetWidth || box.width, angle: parseFloat(getComputedStyle(node).rotate) || 0 }
}

export function capture(app: HTMLElement) {
  if (!app.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const get = (selector: string) => {
    const node = app.querySelector<HTMLElement>(selector)
    return node && position(node)
  }
  const cards = new Map(Array.from(app.querySelectorAll<HTMLElement>('[data-face]'),
    node => [node.dataset.face!, position(node)] as const))
  const rivals = new Map(Array.from(app.querySelectorAll<HTMLElement>('[data-rival]'),
    seat => [seat.dataset.rival!, Array.from(seat.querySelectorAll<HTMLElement>('.down'), position)] as const))
  return { cards, rivals, deck: get('.draw-pile .stack') ?? get('.draw-pile .exposed') ?? get('.draw-pile .ghost'),
    discard: get('[data-pile="discard"]') }
}

type Layout = NonNullable<ReturnType<typeof capture>>
const curve = 'cubic-bezier(.22,.62,.27,1)'

// Keep the flight inside the current screen. Replacing the screen, including
// the hand-off curtain, removes even a delayed private card immediately.
function fly(app: HTMLElement, from: Point, to: Point, front: Card | null, end: Card | null,
  delay: number, duration: number, target?: HTMLElement) {
  if (!to.width || !from.width) return
  const clone = document.createElement('div')
  clone.className = 'card flight'
  clone.setAttribute('aria-hidden', 'true')
  const w = to.width, h = w * 10 / 7
  Object.assign(clone.style, {
    position: 'fixed', pointerEvents: 'none', margin: 0, zIndex: 30,
    left: to.x - w / 2 + 'px', top: to.y - h / 2 + 'px', width: w + 'px', height: h + 'px',
    rotate: 'none', translate: 'none', transformOrigin: 'center',
  })
  const image = (card: Card | null) => card ? faceSvg(card) : backSvg()
  clone.innerHTML = image(front)
  app.append(clone)
  const dx = from.x - to.x, dy = from.y - to.y, scale = from.width / w
  const frame = (part: number, turn: number, lift: number) => ({
    transform: `translate(${dx * part}px,${dy * part - lift}px) rotate(${to.angle + part * (from.angle - to.angle)}deg) scale(${1 + (scale - 1) * part}) perspective(800px) rotateY(${turn}deg)`,
  })
  const flip = !!front !== !!end
  const frames = [frame(1, 0, 0), frame(.55, flip ? 90 : 0, 17), frame(0, 0, 0)]
  const move = clone.animate(frames, { duration, delay, easing: curve, fill: 'backwards' })
  if (flip) {
    // Animate the two printed sides independently so no timeout can outlive
    // the board or reveal a face that was never in this player's projection.
    const side = clone.firstElementChild!
    clone.insertAdjacentHTML('beforeend', image(end))
    const other = clone.lastElementChild! as SVGElement
    other.style.cssText = 'position:absolute;inset:0'
    const options: KeyframeAnimationOptions = { duration, delay, easing: curve, fill: 'both' }
    side.animate([{ opacity: 1 }, { opacity: 1, offset: .49 }, { opacity: 0, offset: .5 }, { opacity: 0 }], options)
    other.animate([{ opacity: 0 }, { opacity: 0, offset: .49 }, { opacity: 1, offset: .5 }, { opacity: 1 }], options)
  }
  target?.animate([{ opacity: 0 }, { opacity: 0 }], { duration: delay + duration })
  move.onfinish = move.oncancel = () => clone.remove()
}

function slide(from: Point, to: Target) {
  if (!to.width || !from.width) return
  const x = from.x - to.x, y = from.y - to.y
  if (Math.abs(x) + Math.abs(y) < 1) return
  to.node.animate([{ transform: `translate(${x}px,${y}px) rotate(${from.angle - to.angle}deg) scale(${from.width / to.width})` },
    { transform: 'none' }], { duration: 225, easing: curve })
}

export function animate(app: HTMLElement, origin: Layout, previous: View | undefined, next: View, fresh: boolean) {
  const now = capture(app)
  if (!now) return
  if (fresh || !previous || previous.viewerId !== next.viewerId) {
    // Do not simulate another deal on reload or after passing the device.
    const seats = next.players.length
    if (!now.deck || next.turn !== 1 || next.table.length || next.deckCount !== next.size - 6 * seats) return
    const deck = now.deck
    // One round takes the same time at a full table as it does with two seats.
    let offset = 0
    for (const backs of now.rivals.values()) {
      backs.forEach((to, i) => fly(app, deck, to, null, null, i * 74 + offset, 245, to.node))
      offset += 74 / seats
    }
    next.hand.forEach((c, i) => {
      const to = now.cards.get(c.id)
      if (to) fly(app, deck, to, null, c, i * 74 + offset, 285, to.node)
    })
    return
  }
  const closes = previous.table.length > 0 && !next.table.length
  const discard = next.discardCount > previous.discardCount
  const taker = closes && !discard ? previous.defenderId : null
  const refill = next.deckCount < previous.deckCount
  const stock = origin.deck ?? now.deck
  const pause = closes ? 195 : 0
  const oldHand = new Set(previous.hand.map(c => c.id))
  const oldTable = new Set(previous.table.map(c => c.id))
  const oldCounts = new Map(previous.players.map(p => [p.id, p.count]))
  if (closes && taker !== next.viewerId) {
    const backs = taker ? now.rivals.get(taker) : undefined
    const held = taker ? oldCounts.get(taker) ?? 0 : 0
    previous.table.forEach((card, i) => {
      const from = origin.cards.get(card.id)
      const slot = backs?.[held + i]
      const to = discard ? now.discard : slot ?? backs?.at(-1)
      if (from && to) fly(app, from, to, card, null, i * 17, 290, slot?.node)
    })
  }
  next.table.forEach(card => {
    const to = now.cards.get(card.id), from = origin.cards.get(card.id)
    if (!to) return
    if (from && oldTable.has(card.id)) slide(from, to)
    else if (from && oldHand.has(card.id)) fly(app, from, to, card, card, 0, 275, to.node)
    else {
      const source = previous.actorId && origin.rivals.get(previous.actorId)?.at(-1)
      if (source) fly(app, source, to, null, card, 0, 310, to.node)
    }
  })
  let drawn = 0
  next.hand.forEach(card => {
    const to = now.cards.get(card.id), from = origin.cards.get(card.id)
    if (!to) return
    if (from && oldTable.has(card.id)) fly(app, from, to, card, card, 12 * previous.table.findIndex(c => c.id === card.id), 290, to.node)
    else if (from) slide(from, to)
    else if (stock && refill) fly(app, stock, to, null, card, pause + 42 * drawn++, 300, to.node)
  })
  for (const { id, count } of next.players) {
    const backs = now.rivals.get(id)
    if (!backs?.length) continue
    const before = origin.rivals.get(id)
    backs.forEach((to, i) => {
      const from = before?.[i]
      if (from) slide(from, to)
    })
    if (!stock || !refill) continue
    // A compact fan can show fewer backs than the rival's actual hand.
    const held = (oldCounts.get(id) ?? count) + (taker === id ? previous.table.length : 0)
    for (let i = held; i < count; i++) {
      const to = backs[i] ?? backs.at(-1)!
      fly(app, stock, to, null, null, pause + 42 * (i - held), 270, backs[i]?.node)
    }
  }
}

let audio: AudioContext | undefined
let quiet = false
export function silence(muted: boolean) { quiet = muted }
export function unlock() {
  if (quiet || !window.AudioContext) return
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume().catch(() => {})
  } catch { /* Audio is optional in embedded browsers. */ }
}

export function sound(_action: 'card') {
  if (quiet || !audio || audio.state !== 'running') return
  const context = audio
  const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * .12), context.sampleRate)
  const samples = buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) {
    const t = i / samples.length
    const envelope = Math.sin(t * Math.PI) * (1 - t) + .4 * Math.exp(-Math.abs(t - .73) * 55)
    samples[i] = (Math.random() * 2 - 1) * envelope * .17
  }
  const source = context.createBufferSource(), paper = context.createBiquadFilter()
  source.buffer = buffer
  paper.type = 'bandpass'
  paper.frequency.setValueAtTime(4600, context.currentTime)
  paper.frequency.exponentialRampToValueAtTime(1150, context.currentTime + .12)
  source.connect(paper).connect(context.destination)
  source.start()
}
