import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Game, playerIdForSeat } from '@deckforge/engine'
import type {
  Ability, AbilityRef, Activation, Calculation, GameConfig, MatchState, MatchView, OrderAbilities, Position,
} from '@deckforge/engine'

type Activate = { kind: 'activateAbility' } & AbilityRef
type Buy = { kind: 'buy' }
type Discard = { kind: 'discard' }
type Purchase = { kind: 'purchase'; buyerId: string }
type Exit = { kind: 'exit' }
type Shop = MatchState<Purchase | Exit, {
  action: Activate | Buy | Discard
  event: never
  cardData: { cost: number }
  query: { kind: 'price'; buyerId: string; cardId: string }
  view: MatchView & { price: number }
}>
const first = playerIdForSeat(0)
const second = playerIdForSeat(1)
const scope = { zoneKinds: ['play'] } as const
const options = { seed: 115, players: [{ name: 'Аня' }, { name: 'Боря' }] }

// Two copies in separate play zones. The first player can use the second
// player's wand. The remaining copies are in the deck and in the shop.
function shop(abilities: Ability<Shop>[], orderAbilities?: OrderAbilities<Shop>) {
  const cards: GameConfig<Shop>['cards'] = {
    item: { id: 'item', name: 'Артефакт', tags: [], text: '', data: { cost: 4 }, abilities },
  }
  const resources = { coins: { id: 'coins', name: 'Монеты' } }
  const phases = {}
  function price(state: Position<Shop>, buyerId: string): number {
    const cardId = state.zones.offer!.cardIds[0]
    if (!cardId) return 0
    const query = { kind: 'price', buyerId, cardId } as const
    let value = cards[state.cards[cardId]!.definitionId]!.data.cost
    for (const sourceZone of Object.values(state.zones)) {
      for (const id of sourceZone.cardIds) {
        const source = state.cards[id]!
        for (const a of cards[source.definitionId]!.abilities) {
          if (a.kind !== 'passive' || !a.scope.zoneKinds.includes(sourceZone.kind)) continue
          const ctx: Calculation<Shop> = { state, cards, resources, phases, source, sourceZone, query }
          if (!a.condition || a.condition(ctx)) value = a.modify(ctx, value)
        }
      }
    }
    return value
  }
  function activation(state: Position<Shop>, actorId: string, action: Activate) {
    const sourceZone = state.zones[actorId + ':play']!
    if (!sourceZone.cardIds.includes(action.cardId)) return
    const source = state.cards[action.cardId]!
    const a = cards[source.definitionId]!.abilities.find(a => a.id === action.abilityId)
    if (a?.kind !== 'activated' || !a.scope.zoneKinds.includes(sourceZone.kind)) return
    const ctx: Activation<Shop> = { state, cards, resources, phases, source, sourceZone, actorId, action }
    if (!a.condition || a.condition(ctx)) return { ctx, ability: a }
  }
  const config: GameConfig<Shop> = {
    name: 'Лавка', playerCount: { min: 2, max: 2 }, cards, resources, phases, maxAutoSteps: 32,
    ...(orderAbilities ? { orderAbilities } : {}),
    setup({ seats, nextCardId }) {
      const ids = Array.from({ length: 10 }, () => nextCardId())
      const zone = (id: string, kind: string, cardIds: string[]) => ({ id, kind, cardIds })
      return {
        players: Object.fromEntries(seats.map(({ id, name }) => [id, {
          id, name, resources: { coins: id === first ? 4 : 3 },
        }])),
        order: [first, second], turn: { number: 1, playerIds: [first] }, counters: {},
        cards: Object.fromEntries(ids.map((id, i) => [id, {
          id, definitionId: 'item', counters: { charges: 1 }, ownerId: i === 1 ? second : first,
        }])),
        zones: {
          [first + ':play']: zone(first + ':play', 'play', [ids[1]!]),
          [second + ':play']: zone(second + ':play', 'play', [ids[9]!]),
          [first + ':hand']: zone(first + ':hand', 'hand', []),
          [second + ':hand']: zone(second + ':hand', 'hand', []),
          deck: zone('deck', 'deck', ids.slice(2, 9)), offer: zone('offer', 'offer', [ids[0]!]),
          middle: zone('middle', 'middle', []), discard: zone('discard', 'discard', []),
        },
      }
    },
    actions: {
      buy: {
        validate: (v): v is Buy => !!v && typeof v === 'object' && 'kind' in v && v.kind === 'buy',
        candidates: () => [{ kind: 'buy' }],
        allowed: (s, p) => !!s.zones.offer!.cardIds.length && s.players[p]!.resources.coins! >= price(s, p),
        plan: (_s, p) => ({ effects: [{ kind: 'purchase', buyerId: p }] }),
      },
      discard: {
        validate: (v): v is Discard => !!v && typeof v === 'object' && 'kind' in v && v.kind === 'discard',
        candidates: () => [{ kind: 'discard' }],
        allowed: (s, p) => p === first && !!s.zones[first + ':play']!.cardIds.length,
        plan: () => ({ effects: [{ kind: 'exit' }] }),
      },
      activateAbility: {
        validate: (v): v is Activate => !!v && typeof v === 'object' && 'kind' in v && v.kind === 'activateAbility'
          && 'cardId' in v && typeof v.cardId === 'string' && 'abilityId' in v && typeof v.abilityId === 'string',
        candidates: (s, p) => s.zones[p + ':play']!.cardIds.map(cardId =>
          ({ kind: 'activateAbility', abilityId: 'charge', cardId })),
        allowed: (s, p, a) => !!activation(s, p, a),
        plan(s, p, a) {
          const { ctx, ability } = activation(s, p, a)!
          return { effects: typeof ability.effects === 'function' ? ability.effects(ctx) : ability.effects }
        },
      },
    },
    effectHandlers: {
      purchase: {
        validate: (v): v is Purchase => !!v && typeof v === 'object' && 'kind' in v && v.kind === 'purchase'
          && 'buyerId' in v && typeof v.buyerId === 'string',
        resolve: ({ state }, { buyerId }) => ({
          changes: [
            { kind: 'changeResource', playerId: buyerId, resourceId: 'coins', delta: -price(state, buyerId) },
            { kind: 'draw', fromZoneId: 'offer', toZoneId: buyerId + ':hand' },
          ],
        }),
      },
      exit: {
        validate: (v): v is Exit => !!v && typeof v === 'object' && 'kind' in v && v.kind === 'exit',
        resolve({ state }) {
          const fromZoneId = first + ':play'
          const cardId = state.zones[fromZoneId]!.cardIds[0]!
          return { changes: [
            { kind: 'moveCard', fromZoneId, toZoneId: 'middle', cardId, position: 'top' },
            { kind: 'moveCard', fromZoneId: 'middle', toZoneId: 'discard', cardId, position: 'top' },
          ] }
        },
      },
    },
    advance: () => null, outcome: () => null,
    validateState: (s): s is Position<Shop> => true,
    view: (s, viewerId) => ({
      viewerId, turn: s.turn, outcome: s.outcome, players: Object.values(s.players),
      zones: {}, history: [], decision: null, price: price(s, viewerId),
    }),
  }
  return new Game(config).createMatch(options)
}

function observers(): Ability<Shop>[] {
  return ['z', 'a'].map(id => ({
    id, kind: 'triggered', on: 'resourceChanged', scope,
    condition: ({ state }) => !state.zones.offer!.cardIds.length,
    effects: ({ source }) => [{ kind: 'changeCounter', key: source.id + '/' + id, delta: 1 }],
  }))
}

test('наблюдатели видят завершённую покупку и сортируются по строковым идентификаторам', () => {
  const match = shop(observers())
  assert.deepEqual(match.submit(first, { kind: 'buy' }), { ok: true })
  const { history } = match.save()
  assert.deepEqual(history.map(e => e.kind === 'counterChanged' ? e.key : e.kind), [
    'resourceChanged', 'cardDrawn', 'c10/a', 'c10/z', 'c2/a', 'c2/z',
  ])
})

test('orderAbilities получает отсортированные пары одного факта и меняет только их порядок', () => {
  const match = shop(observers(), (_s, cause, refs) => {
    assert.equal(cause.kind, 'triggered')
    assert.equal(cause.event.kind, 'resourceChanged')
    assert.deepEqual(refs.map(r => r.cardId + '/' + r.abilityId), ['c10/a', 'c10/z', 'c2/a', 'c2/z'])
    return [...refs].reverse()
  })
  assert.deepEqual(match.submit(first, { kind: 'buy' }), { ok: true })
  assert.deepEqual(match.save().history.flatMap(e => e.kind === 'counterChanged' ? [e.key] : []),
    ['c2/z', 'c2/a', 'c10/z', 'c10/a'])
})

test('подмена, повтор и потеря пары в orderAbilities откатывают покупку', () => {
  const wrong: OrderAbilities<Shop>[] = [
    (_s, _cause, refs) => [...refs.slice(1), { cardId: 'unknown', abilityId: 'a' }],
    (_s, _cause, refs) => [...refs.slice(1), refs[1]!],
    (_s, _cause, refs) => refs.slice(1),
  ]
  for (const order of wrong) {
    const match = shop(observers(), order)
    const before = match.save()
    assert.deepEqual(match.submit(first, { kind: 'buy' }), { ok: false, code: 'ruleError' })
    assert.deepEqual(match.save(), before)
  }
})

test('eventCard находит ушедшую копию в конечной зоне, хотя первый факт указывает промежуточную', () => {
  const match = shop([{
    id: 'left', kind: 'triggered', on: 'cardMoved', scope: 'eventCard',
    condition: ({ event }) => event.toZoneId === 'middle',
    effects: ({ source, sourceZone }) => [
      { kind: 'changeCounter', key: sourceZone.id, delta: 1, cardId: source.id },
    ],
  }])
  assert.deepEqual(match.submit(first, { kind: 'discard' }), { ok: true })
  const { history, cards } = match.save()
  assert.deepEqual(history.map(e => e.kind), ['cardMoved', 'cardMoved', 'counterChanged'])
  assert.deepEqual(cards.c2!.counters, { charges: 1, discard: 1 })
})

test('реакция на общий счётчик без cardId не получает случайную карту', () => {
  const match = shop([...observers(), {
    id: 'onlyMyCounter', kind: 'triggered', on: 'counterChanged', scope: 'eventCard',
    effects: [{ kind: 'changeCounter', key: 'unexpected', delta: 1 }],
  }])
  assert.deepEqual(match.submit(first, { kind: 'buy' }), { ok: true })
  assert.equal(match.save().counters!.unexpected, undefined)
})

test('вложенные реакции идут перед остатком своего списка и реакциями следующего факта', () => {
  const match = shop([{
    id: 'moved', kind: 'triggered', on: 'cardMoved', scope: 'eventCard',
    effects: ({ event }) => [
      { kind: 'changeCounter', key: event.toZoneId, delta: 1, cardId: event.cardId },
      { kind: 'changeCounter', key: 'tail', delta: 1 },
    ],
  }, {
    id: 'nested', kind: 'triggered', on: 'counterChanged', scope: 'eventCard',
    effects: [{ kind: 'changeCounter', key: 'nested', delta: 1 }],
  }])
  assert.deepEqual(match.submit(first, { kind: 'discard' }), { ok: true })
  assert.deepEqual(match.save().history.map(e => e.kind === 'counterChanged' ? e.key : e.kind), [
    'cardMoved', 'cardMoved', 'middle', 'nested', 'tail', 'discard', 'nested', 'tail',
  ])
})

test('повторные срабатывания одной копии добирают до пяти и останавливаются', () => {
  const match = shop([{
    id: 'refill', kind: 'triggered', on: 'cardDrawn', scope,
    condition: ({ source, state, event }) => source.ownerId === first &&
      event.toZoneId === first + ':hand' && state.zones[event.toZoneId]!.cardIds.length < 5,
    effects: ({ event }) => [{ kind: 'draw', fromZoneId: 'deck', toZoneId: event.toZoneId }],
  }])
  assert.deepEqual(match.submit(first, { kind: 'buy' }), { ok: true })
  assert.equal(match.save().zones[first + ':hand']!.cardIds.length, 5)
  assert.equal(match.save().history.filter(e => e.kind === 'cardDrawn').length, 5)
})

test('бесконечная реакция откатывает и изменения, и историю, и расход случайности', () => {
  const match = shop([{
    id: 'loop', kind: 'triggered', on: 'resourceChanged', scope,
    condition: ({ source }) => source.ownerId === first,
    effects: [
      { kind: 'shuffle', zoneId: 'deck' },
      { kind: 'changeResource', resourceId: 'coins', playerId: first, delta: 1 },
    ],
  }])
  const before = match.save()
  assert.deepEqual(match.submit(first, { kind: 'buy' }), { ok: false, code: 'ruleError' })
  assert.deepEqual(match.save(), before)
})

test('активация одолженной палочки даёт карту действующему игроку и расходует единственный заряд', () => {
  const match = shop([{
    id: 'charge', kind: 'activated', scope,
    condition: ({ source }) => source.counters.charges === 1,
    effects: ({ source, actorId }) => [
      { kind: 'changeCounter', cardId: source.id, key: 'charges', delta: -1 },
      { kind: 'draw', fromZoneId: 'deck', toZoneId: actorId + ':hand' },
    ],
  }])
  const before = match.save()
  const activate = match.getAvailableActions(first).find(a => a.kind === 'activateAbility')!
  assert.equal(activate.cardId, 'c2')
  assert.equal(before.cards.c2!.ownerId, second)
  assert.deepEqual(match.save(), before)
  assert.deepEqual(match.submit(second, activate), { ok: false, code: 'invalidAction' })
  assert.deepEqual(match.submit(first, activate), { ok: true })
  const after = match.save()
  assert.equal(after.zones[first + ':hand']!.cardIds.length, 1)
  assert.equal(after.zones[second + ':hand']!.cardIds.length, 0)
  assert.equal(after.cards.c2!.counters.charges, 0)
  assert.deepEqual(match.submit(first, activate), { ok: false, code: 'invalidAction' })
  assert.deepEqual(match.save(), after)
})

test('просмотр, список, прямой submit и исполнение покупки используют одну текущую цену', () => {
  const discount: Ability<Shop> = {
    id: 'discount', kind: 'passive', scope,
    condition: ({ source, query }) => source.ownerId === query.buyerId,
    modify: (_ctx, base) => base - 1,
  }
  const match = shop([discount])
  const before = match.save()
  assert.equal(match.getView(second).price, 3)
  assert.equal(match.getView(second).price, 3)
  assert.ok(match.getAvailableActions(second).some(a => a.kind === 'buy'))
  assert.deepEqual(match.save(), before)
  assert.deepEqual(match.submit(second, { kind: 'buy' }), { ok: true })
  assert.equal(match.save().players[second]!.resources.coins, 0)

  const other = shop([discount])
  assert.deepEqual(other.submit(first, { kind: 'discard' }), { ok: true })
  assert.equal(other.getView(second).price, 4)
  assert.ok(!other.getAvailableActions(second).some(a => a.kind === 'buy'))
  const noDiscount = other.save()
  assert.deepEqual(other.submit(second, { kind: 'buy' }), { ok: false, code: 'invalidAction' })
  assert.deepEqual(other.save(), noDiscount)
})
