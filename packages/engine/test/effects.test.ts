import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyBuiltin, validateBuiltin, validateBuiltinEvent } from '../src/runtime/effects.js'
import { shuffle } from '../src/runtime/random.js'
import type { BuiltinEffect, State } from '../src/types/state.js'

const resources = { energy: { id: 'energy', name: 'Энергия' } }
const invalid = () => false as const
const draw = { kind: 'draw', fromZoneId: 'deck', toZoneId: 'hand' } as const

function position(): State {
  return {
    players: {
      p1: { id: 'p1', name: 'Аня', resources: { energy: 4 } },
      p2: { id: 'p2', name: 'Боря', resources: {} },
    },
    order: ['p1', 'p2'], turn: { number: 1, playerIds: ['p1'] },
    cards: {
      a: { id: 'a', definitionId: 'hero', counters: {} },
      b: { id: 'b', definitionId: 'hero', counters: {} },
      c: { id: 'c', definitionId: 'hero', counters: { damage: 2 }, ownerId: 'p2' },
    },
    zones: {
      deck: { id: 'deck', kind: 'deck', cardIds: ['a', 'b', 'c'] },
      hand: { id: 'hand', kind: 'hand', ownerId: 'p1', cardIds: [] },
    },
    tokens: { gem: { supply: 8, holders: { p1: 0, p2: 0 } } }, counters: {},
    dice: {
      d6: { id: 'd6', faces: [1, 1, 2, 2, 3, 3], faceIndex: null },
      one: { id: 'one', faces: ['star'], faceIndex: null },
    },
    queue: [], pending: null, outcome: null, rng: 115, nextId: 4, history: [],
  }
}

function apply(state: State, effect: BuiltinEffect) {
  const fact = applyBuiltin(state, effect, resources)
  if (fact) assert.equal(validateBuiltinEvent(state, fact, resources, invalid), true)
  return fact
}

function rejects(state: State, effect: BuiltinEffect) {
  const before = structuredClone(state)
  assert.throws(() => applyBuiltin(state, effect, resources))
  assert.deepEqual(state, before)
}

test('перестановка использует индекс после удаления, включая верх, низ и прежнее место', () => {
  const s = position()
  const move = { kind: 'moveCard', fromZoneId: 'deck', toZoneId: 'deck', cardId: 'a' } as const
  assert.deepEqual(apply(s, { ...move, position: 1 }), {
    kind: 'cardMoved', cardId: 'a', fromZoneId: 'deck', toZoneId: 'deck', fromIndex: 0, toIndex: 1,
  })
  assert.deepEqual(s.zones.deck!.cardIds, ['b', 'a', 'c'])
  assert.equal(apply(s, { ...move, position: 1 }), null)
  rejects(s, { ...move, position: 3 })
  rejects(s, { ...move, position: 0.5 })
  apply(s, { ...move, position: 'top' })
  assert.deepEqual(s.zones.deck!.cardIds, ['b', 'c', 'a'])
  apply(s, { ...move, position: 'bottom' })
  assert.deepEqual(s.zones.deck!.cardIds, ['a', 'b', 'c'])
})

test('добор фиксирует только cardDrawn и сохраняет владельца и счётчики', () => {
  const s = position()
  const before = structuredClone(s.cards)
  assert.deepEqual(apply(s, draw), {
    kind: 'cardDrawn', fromZoneId: 'deck', toZoneId: 'hand', cardId: 'c', fromIndex: 2, toIndex: 0,
  })
  assert.deepEqual(s.cards, before)
  assert.deepEqual(s.zones.hand!.cardIds, ['c'])
  assert.deepEqual(s.history, [])
  const move = { kind: 'moveCard', fromZoneId: 'deck', toZoneId: 'hand', position: 'bottom' } as const
  apply(s, { ...move, cardId: 'a' })
  apply(s, { ...move, cardId: 'b' })
  assert.deepEqual(s.zones.hand!.cardIds, ['b', 'a', 'c'])
  rejects(s, draw)
  rejects(s, { ...move, cardId: 'a' })
  rejects(s, { ...draw, fromZoneId: 'hand' })
})

test('при снятии владельца поле исчезает, в событии остаётся null', () => {
  const s = position()
  const clear = { kind: 'setCardOwner', cardId: 'c', ownerId: null } as const
  assert.deepEqual(apply(s, clear), { kind: 'cardOwnerChanged', cardId: 'c', before: 'p2', after: null })
  assert.equal(Object.hasOwn(s.cards.c!, 'ownerId'), false)
  assert.equal(apply(s, clear), null)
  rejects(s, { ...clear, ownerId: 'p3' })
  assert.deepEqual(apply(s, { ...clear, ownerId: 'p1' }), {
    kind: 'cardOwnerChanged', cardId: 'c', before: null, after: 'p1',
  })
  assert.deepEqual(s.zones.deck!.cardIds, ['a', 'b', 'c'])
})

test('изменения ресурсов не ограничивают долг и проверяют запись даже при нулевой дельте', () => {
  const s = position()
  const add = { kind: 'changeResource', playerId: 'p1', resourceId: 'energy', delta: 0 } as const
  assert.equal(apply(s, add), null)
  rejects(s, { ...add, resourceId: 'other' })
  rejects(s, { ...add, playerId: 'p2' })
  rejects(s, { ...add, delta: Infinity })
  rejects(s, { ...add, delta: Number.MAX_SAFE_INTEGER })
  assert.deepEqual(apply(s, { ...add, delta: -4.5 }), {
    kind: 'resourceChanged', playerId: 'p1', resourceId: 'energy', before: 4, after: -0.5,
  })
  assert.equal(s.players.p1!.resources.energy, -0.5)
})

test('отсутствующий счётчик читается как ноль только в существующем словаре', () => {
  const s = position()
  const hit = { kind: 'changeCounter', key: 'damage', delta: 0 } as const
  assert.equal(apply(s, hit), null)
  assert.deepEqual(s.counters, {})
  assert.deepEqual(apply(s, { ...hit, cardId: 'a', delta: 2 }), {
    kind: 'counterChanged', key: 'damage', cardId: 'a', before: 0, after: 2,
  })
  apply(s, { ...hit, cardId: 'a', delta: -2 })
  assert.deepEqual(s.cards.a!.counters, { damage: 0 })
  assert.deepEqual(apply(s, { ...hit, delta: 1 }), {
    kind: 'counterChanged', key: 'damage', before: 0, after: 1,
  })
  rejects(s, { ...hit, key: '' })
  rejects(s, { ...hit, cardId: 'missing' })
  rejects(s, { ...hit, delta: Number.NaN })
  apply(s, { ...hit, key: '__proto__', delta: 2 })
  assert.equal(Object.hasOwn(s.counters!, '__proto__'), true)
  assert.equal(s.counters!['__proto__'], 2)
  delete s.counters
  rejects(s, hit)
})

test('жетоны передаются целиком между запасом и игроками с проверкой обеих сторон', () => {
  const s = position()
  const give = { kind: 'moveToken', tokenId: 'gem', from: null, to: 'p1', amount: 2 } as const
  assert.deepEqual(apply(s, give), { ...give, kind: 'tokensMoved' })
  apply(s, { ...give, from: 'p1', to: 'p2' })
  apply(s, { ...give, from: 'p2', to: null, amount: 1 })
  const pile = s.tokens!.gem!
  assert.deepEqual(pile, { supply: 7, holders: { p1: 0, p2: 1 } })
  for (const amount of [0, -1, 0.5, 8, Number.MAX_SAFE_INTEGER + 1]) rejects(s, { ...give, amount })
  rejects(s, { ...give, from: 'p1' })
  rejects(s, { ...give, to: 'p3' })
  pile.holders.p1 = Number.MAX_SAFE_INTEGER
  rejects(s, give)
  Reflect.deleteProperty(pile.holders, 'p1')
  rejects(s, give)
})

test('перемешивание повторяет раскладку рынка и состояние генератора контрольной партии', () => {
  const generator = { rng: 115 }
  const market = Object.freeze(Array.from({ length: 11 }, (_, i) => i + 1))
  assert.deepEqual(shuffle(generator, market), [2, 3, 7, 9, 5, 11, 1, 10, 6, 8, 4])
  for (const size of [7, 12, 9, 9, 9]) shuffle(generator, Array(size).fill(0))
  assert.equal(generator.rng, 1095848648)
})

test('перемешивание пустой и одноэлементной зоны пропускается, прежний порядок двух карт даёт факт', () => {
  const s = position()
  const mix = { kind: 'shuffle', zoneId: 'hand' } as const
  assert.equal(apply(s, mix), null)
  apply(s, draw)
  assert.equal(apply(s, mix), null)
  assert.equal(s.rng, 115)
  apply(s, draw)
  s.rng = 1000
  const before = [...s.zones.hand!.cardIds]
  assert.deepEqual(apply(s, mix), { kind: 'zoneShuffled', zoneId: 'hand' })
  assert.deepEqual(s.zones.hand!.cardIds, before)
  assert.equal(s.rng, 2678429223)
})

test('бросок сохраняет индекс и даёт событие даже при повторении грани', () => {
  const s = position()
  const roll = { kind: 'rollDice', diceId: 'd6' } as const
  for (let i = 0; i < 2; i++) {
    assert.deepEqual(apply(s, { ...roll, diceId: 'one' }), { kind: 'diceRolled', diceId: 'one', faceIndex: 0 })
  }
  assert.equal(s.rng, 115)
  assert.deepEqual(apply(s, roll), { kind: 'diceRolled', diceId: 'd6', faceIndex: 1 })
  assert.equal(s.rng, 1205324598)
  const restored = structuredClone(s)
  const mix = { kind: 'shuffle', zoneId: 'deck' } as const
  apply(s, mix)
  apply(restored, mix)
  assert.deepEqual(apply(restored, roll), apply(s, roll))
  assert.deepEqual(restored, s)
})

test('проверка снимка учитывает постоянные ссылки, без проверки прежних индексов и будущих условий', () => {
  const s = position()
  const future = { ...draw, fromZoneId: 'hand', toZoneId: 'deck' }
  assert.equal(validateBuiltin(s, future, resources, invalid), true)
  rejects(s, future)
  apply(s, draw)
  apply(s, future)
  const fact = { kind: 'cardDrawn', cardId: 'c', fromZoneId: 'deck', toZoneId: 'hand', fromIndex: 9, toIndex: 10 }
  assert.equal(validateBuiltinEvent(s, fact, resources, invalid), true)
  for (const bad of [{ ...fact, fromIndex: -1 }, { ...fact, cardId: 'x' }, { ...fact, extra: true },
    { kind: 'diceRolled', diceId: 'd6', faceIndex: 6 },
    { kind: 'counterChanged', key: 'a', before: 1, after: 1 },
    { kind: 'resourceChanged', playerId: 'p1', resourceId: 'energy', before: 1, after: Infinity },
  ]) assert.equal(validateBuiltinEvent(s, bad, resources, invalid), false)
  for (const bad of [null, [], { kind: 'draw' }, fact, { ...draw, cardId: 'c' }, { ...draw, fromZoneId: 'constructor' },
    { kind: 'changeCounter', key: 'a', cardId: undefined, delta: 0 }, { kind: 'toString' },
  ]) assert.equal(validateBuiltin(s, bad, resources, invalid), false)
  const paths: (string | number)[][] = []
  assert.equal(validateBuiltin(s, { ...draw, toZoneId: 'x' }, resources, (...path) => {
    paths.push(path)
    return false
  }), false)
  assert.deepEqual(paths, [['toZoneId']])
})
