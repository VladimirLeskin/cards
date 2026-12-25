type Generator = { rng: number }
const range = 0x1_0000_0000

// Keep the generator and shuffle sequence in sync with the Anatomy Park replay.
function next(generator: Generator): number {
  generator.rng = (Math.imul(generator.rng, 1664525) + 1013904223) >>> 0
  return generator.rng
}

export function shuffle<T>(generator: Generator, items: readonly T[]): T[] {
  const result = items.slice()
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(next(generator) * (i + 1) / range)
    const item = result[i]!
    result[i] = result[j]!
    result[j] = item
  }
  return result
}

export function rollFace(generator: Generator, count: number): number {
  if (!Number.isSafeInteger(count) || count < 1 || count > range) throw Error('Invalid face count')
  if (count === 1) return 0
  // Equal-sized buckets. Discard the incomplete last bucket.
  const width = Math.floor(range / count)
  let value: number
  do {
    value = next(generator)
  } while (value >= width * count)
  return Math.floor(value / width)
}
