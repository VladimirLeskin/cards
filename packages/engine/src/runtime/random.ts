type Generator = { rng: number }
const range = 0x1_0000_0000

// The generator sequence is part of the seeded replay format.
function next(generator: Generator): number {
  generator.rng = (Math.imul(generator.rng, 1664525) + 1013904223) >>> 0
  return generator.rng
}

export function shuffle<T>(generator: Generator, items: readonly T[], mode: 'scaled' | 'uniform' = 'scaled'): T[] {
  const result = items.slice()
  for (let i = result.length - 1; i > 0; i--) {
    const j = mode === 'uniform' ? rollFace(generator, i + 1) : Math.floor(next(generator) * (i + 1) / range)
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
