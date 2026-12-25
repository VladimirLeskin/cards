const reduced = matchMedia('(prefers-reduced-motion: reduce)')

function offset(from: HTMLElement, to: HTMLElement) {
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect()
  return {
    x: b.left + b.width / 2 - a.left - a.width / 2,
    y: b.top + b.height / 2 - a.top - a.height / 2,
  }
}

export function fly(pile: HTMLElement, slot: HTMLElement, rate: number) {
  if (reduced.matches) return
  const { x, y } = offset(slot, pile)
  const tilt = getComputedStyle(pile).getPropertyValue('--tilt')
  slot.lastElementChild!.animate([
    { transform: `translate(${x}px,${y}px) rotate(${tilt}) rotateY(90deg)` },
    { transform: `translate(${x * .45}px,${y * .45 - 15}px) rotateY(55deg) scale(1.05)`, offset: .48 },
    { transform: 'rotate(var(--angle))' },
  ], { duration: 300 / rate, easing: 'ease-out' })
}

export async function collect(slots: HTMLElement[], piles: HTMLElement[], winner: number, rate: number) {
  // Leave the comparison visible after the second card lands, even with motion disabled.
  const stacks = slots.map(slot => [...slot.querySelectorAll<HTMLElement>('.played')])
  await new Promise(resolve => setTimeout(resolve, (reduced.matches ? 1100 : 780) / rate))
  if (reduced.matches || !stacks[0]?.[0]?.isConnected) return

  const pile = piles[winner]!
  const tilt = getComputedStyle(pile).getPropertyValue('--tilt')
  const lift = Math.min(36, pile.offsetWidth * .2)
  const paths = slots.map(slot => offset(slot, pile))
  const flights: Promise<Animation>[] = []
  for (const [i, stack] of stacks.entries()) {
    const { x, y } = paths[i]!
    const near = i === winner
    for (const [n, card] of stack.entries()) {
      // Reuse the destination deck's artwork on the reverse of every card.
      card.insertAdjacentHTML('beforeend', `<svg class="print" viewBox="0 0 160 232" aria-hidden="true"><use href="#back${winner}"/></svg>`)
      card.style.zIndex = near ? '2' : '3'
      const delay = (near ? 0 : 65) + 60 * n / stack.length
      const flight = card.animate([
        { offset: 0 },
        { transform: `translate(${x * .44}px,${y * .44 - lift}px) rotate(${tilt}) rotateY(54deg) scale(1.05)`, offset: .44,
          boxShadow: '0 12px 20px #00191455' },
        { transform: `translate(${x}px,${y}px) rotate(${tilt}) rotateY(180deg)`, boxShadow: 'none' },
      ], { delay: delay / rate, duration: 430 / rate, easing: 'cubic-bezier(.36,0,.24,1)', fill: 'forwards' })
      flights.push(flight.finished)
    }
  }
  await Promise.allSettled(flights)
}
