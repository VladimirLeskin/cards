import { pawn, tileArt } from './art.js'
import { reactions, tiles } from './catalog.js'
import { face, tint } from './screens.js'
import type { Notice } from './table.js'
import type { Flight, Anchor } from './transitions.js'

type Point = { x: number; y: number; size: number }
type Target = Point & { el: HTMLElement }
type Frame = Map<Anchor, Target>

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n))
}

// Measure before removing the old view. A card clipped by horizontal scrolling
// leaves through the edge of the hand, never from outside the screen.
export function measure(app: HTMLElement) {
  const frame: Frame = new Map()
  function add(key: Anchor, el: HTMLElement) {
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height) return
    const clip = el.closest('.map, .cards, aside')?.getBoundingClientRect()
    const x = clamp(r.left + r.width / 2, clip?.left ?? 0, clip?.right ?? innerWidth)
    const y = clamp(r.top + r.height / 2, clip?.top ?? 0, clip?.bottom ?? innerHeight)
    frame.set(key, { el, x: clamp(x, 12, innerWidth - 12), y: clamp(y, 12, innerHeight - 12),
      size: Math.min(r.width, r.height) })
  }
  for (const attr of ['tile','back','cell','piece','bug','marker','seat','score','pile']) {
    for (const el of app.querySelectorAll<HTMLElement>(`[data-${attr}]`)) {
      const id = el.dataset[attr]!
      add((attr === 'pile' ? id : attr + ':' + id) as Anchor, el)
    }
  }
  for (const key of ['map','cards','warning','reaction'] as const) {
    const el = app.querySelector<HTMLElement>('.' + key)
    if (el) add(key, el)
  }
  return frame
}

function art(f: Flight, source: Target) {
  const el = document.createElement('div')
  el.className = 'flight fx-' + f.sprite
  switch (f.sprite) {
    case 'square': case 'reveal': {
      const card = tiles[f.id]!
      el.innerHTML = `<div class="sample ${card.color}">${face(card)}</div>`
      break
    }
    case 'shift': case 'wash': {
      const tile = source.el.cloneNode(true) as HTMLElement
      tile.classList.remove('hot','source','here','guide-target')
      for (const node of [tile, ...tile.querySelectorAll<HTMLElement>('*')]) {
        for (const key of Object.keys(node.dataset)) delete node.dataset[key]
      }
      el.appendChild(tile)
      break
    }
    case 'back': case 'station': el.innerHTML = tileArt('back'); break
    case 'reaction': case 'effect': {
      const r = reactions[f.id]!
      el.innerHTML = tileArt(r.kind === 'event' ? 'reaction' : r.kind) + `<b>${r.name}</b>`
      break
    }
    case 'marker': case 'hero':
      el.style.setProperty('--tint', tint(f.id)!)
      el.innerHTML = pawn(f.id)
      break
    case 'hit': case 'bug': el.innerHTML = pawn('bug'); break
    case 'points':
      el.textContent = f.id + ' ПО'
      if (f.id.startsWith('-')) el.classList.add('loss')
      break
    case 'shot': break
  }
  return el
}

const translate = (p: Point, size: number, rot = 0) =>
  `translate3d(${p.x}px,${p.y}px,0) translate(-50%,-50%) scale(${size / 120}) rotate(${rot}deg)`

function trajectory(f: Flight, from: Point, to: Point, via: Point[]): Keyframe[] {
  const mid = {
    x: (from.x + to.x) * .5, y: Math.max(50, (from.y + to.y) * .5 - 45), size: 0,
  }
  const start = clamp(from.size, 26, 160), end = clamp(to.size, 26, 160)
  switch (f.sprite) {
    case 'wash': case 'hit':
      return [{ transform: translate(from, start) }, { transform: translate(from, start * 1.15, -12) },
        { transform: translate(from, 0, 100), opacity: 0 }]
    case 'points':
      return [{ transform: translate(from, 50), opacity: 0 }, { transform: translate(mid, 110), opacity: 1, offset: .35 },
        { transform: translate(to, 84), opacity: 1, offset: .88 }, { transform: translate(to, 48), opacity: 0 }]
    case 'shot': case 'hero': case 'bug': {
      const shot = f.sprite === 'shot'
      const path = [from, ...via, to]
      return path.map((p, i) => ({
        transform: translate(p, shot ? 16 : clamp(i === 0 ? start : end, 29, 86)),
        easing: 'ease-in-out',
      }))
    }
    case 'reveal':
      return [{ transform: translate(from, start) }, { transform: translate(mid, 160, -7) }, { transform: translate(to, end) }]
    default: {
      const span = f.sprite === 'marker' ? 54 : f.sprite === 'shift' ? start : 120
      return [{ transform: translate(from, Math.min(start, f.sprite === 'marker' ? 40 : 160)), opacity: .8 },
        { transform: translate(mid, span, from.x < to.x ? 8 : -8), opacity: 1, offset: .48 },
        { transform: translate(to, f.reveal ? end : 32), opacity: f.reveal ? 1 : .15 }]
    }
  }
}

// All animations belong to one transaction. Skipping, resizing or hiding the
// tab cancels every copy before the handoff or the next choice is rendered.
export function animateMove(app: HTMLElement, before: Frame, plan: Flight[], notice: Notice | undefined, speed = 1) {
  const after = measure(app), animations: Animation[] = []
  const layer = document.createElement('div')
  layer.className = 'fx-layer'
  layer.setAttribute('aria-hidden', 'true')
  document.body.append(layer)
  function animate(el: HTMLElement, keys: Keyframe[], delay: number, duration: number) {
    animations.push(el.animate(keys, { delay, duration, easing: 'ease-in-out', fill: 'backwards' }))
  }
  function pulse(target: Target | undefined, at: number) {
    if (!target) return
    animate(target.el, [{ filter: 'brightness(1)' }, { filter: 'brightness(1.48) saturate(1.45)' },
      { filter: 'brightness(1)' }], at, 290)
  }
  const covered = new Set(plan.filter(f => f.reveal).map(f => f.to))
  // Keep the pre-shot target visible until the projectile actually hits it.
  // An enemy removed by the command no longer exists in the updated DOM.
  for (const f of plan) {
    if (f.sprite !== 'hit') continue
    const old = before.get(f.from), cell = after.get(f.to), prev = before.get(f.to)
    if (old && cell && prev) {
      const ratio = cell.size / prev.size
      after.set(f.from, { el: cell.el, x: cell.x + (old.x - prev.x) * ratio,
        y: cell.y + (old.y - prev.y) * ratio, size: old.size * ratio })
    }
  }
  for (const [key, to] of after) {
    if (covered.has(key) || !(key.startsWith('cell:') || key.startsWith('tile:'))) continue
    const old = before.get(key)
    if (!old || old.el.classList.contains('empty') || to.el.classList.contains('empty')) continue
    if (Math.hypot(old.x - to.x, old.y - to.y) < 3 && Math.abs(old.size - to.size) < 2) continue
    animate(to.el, [{ transform: `translate(${old.x - to.x}px,${old.y - to.y}px) scale(${old.size/to.size})` },
      { transform: 'none' }], 0, 260)
  }
  for (const f of plan) {
    const first = f.sprite === 'points' || f.sprite === 'hit' || f.at > 0 && f.from === 'deck' ? after : before
    const source = first.get(f.from) ?? before.get(f.from) ?? after.get(f.from) ?? before.get('map')
    const target = after.get(f.to) ?? before.get(f.to) ?? after.get('map')
    if (!source || !target) continue
    const via = (f.via ?? []).flatMap(key => after.get(key) ?? [])
    const el = art(f, source)
    layer.append(el)
    const frames = trajectory(f, source, target, via)
    // Hide delayed flights until departure. A hit instead starts on the board.
    el.style.visibility = 'hidden'
    animations.push(el.animate(frames.map(frame => ({ ...frame, visibility: 'visible' })),
      { delay: f.at, duration: f.duration, easing: 'ease-in-out', fill: f.sprite === 'hit' ? 'backwards' : 'none' }))
    if (f.reveal) {
      animate(target.el, [{opacity:0},{opacity:1}], f.at + f.duration - 55, 85)
    }
    if (notice) pulse(target, f.at + f.duration - 70)
    for (const [i, step] of via.entries()) pulse(step, f.at + (i + 1) * f.duration / (via.length + 1) - 70)
  }
  for (const key of notice?.cells ?? []) pulse(after.get(`cell:${key}`), 100)
  for (const i of notice?.seats ?? []) pulse(after.get(`seat:${i}`), 140)
  if (plan.some(f => f.sprite === 'shot')) for (const die of app.querySelectorAll<HTMLElement>('.dice')) {
    animate(die, [{ transform:'scale(.25) rotate(-240deg)' }, { transform:'scale(1.25) rotate(15deg)' },
      { transform:'scale(1) rotate(0)' }], 0, 370)
  }
  for (const animation of animations) animation.playbackRate = speed
  return {
    done: Promise.allSettled(animations.map(a => a.finished)),
    stop() {
      for (const animation of animations) animation.cancel()
      layer.remove()
    },
  }
}
