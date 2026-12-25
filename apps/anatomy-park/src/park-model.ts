import { GameError, type BuiltinEffect, type CardDefinition, type GameConfig,
  type MatchState, type MatchView, type Position } from '@deckforge/engine'

export type ParkAction =
  | { kind: 'playCard' | 'buy' | 'attack'; cardId: string }
  | { kind: 'heal'; targetId: string }
  | { kind: 'useHero' | 'useGun' | 'spendSample' | 'endTurn' }

type ParkEffect =
  | { kind: 'buyCard'; buyerId: string; cardId: string }
  | { kind: 'play' | 'strike'; playerId: string; cardId: string }
  | { kind: 'dissect' | 'takeOne' | 'grantSample' | 'spend' | 'tidy'; playerId: string }
  | { kind: 'resolveEvent' | 'enemyHit'; index: number }
  | { kind: 'spawn' | 'reveal' | 'coreHit' }

export type ParkEvent =
  | { kind: 'cardPlayed' | 'enemyDefeated'; playerId: string; cardId: string }
  | { kind: 'cardPurchased'; buyerId: string; cardId: string }
  | { kind: 'sectorClosed'; cardId: string; result: 'done' | 'lost' }
  | { kind: 'sectorOpened'; cardId: string }

export type Offer = { id: string; definitionId: string; damage: number }
export type ParkPlayer = {
  id: string
  name: string
  heroId: Hero
  resources: { health: number; attack: number; samples: number; heal: number }
  samplesHeld: number
  hand: readonly Offer[]
  play: readonly Offer[]
  discard: readonly Offer[]
  deckSize: number
}
export type ParkView = Omit<MatchView, 'players' | 'zones' | 'history'> & {
  players: readonly ParkPlayer[]
  round: number
  counters: { heroUsed: number; gunUsed: number }
  supply: number
  zones: {
    market: readonly (Offer | null)[]
    sector: Offer | null
    parasites: readonly Offer[]
    events: readonly Offer[]
    done: readonly Offer[]
    lost: readonly Offer[]
    remaining: Record<keyof typeof stock, number>
  }
  history: readonly (ParkEvent | { kind: 'hurt'; playerId: string; amount: number })[]
}
type CardData = { cost?: number; health?: number; attack?: number; stays?: boolean }
export type Hero = keyof typeof starters
export type Seat = { name: string; heroId?: Hero }
export interface ParkState extends MatchState<ParkEffect, {
  action: ParkAction; event: ParkEvent; seat: Seat; cardData: CardData; view: ParkView
}> {
  readonly heroByPlayer: Readonly<Record<string, Hero>>
  counters: ParkView['counters']
  tokens: { sample: { supply: number; holders: Record<string, number> } }
}
export type ParkConfig = GameConfig<ParkState>
export type S = Position<ParkState>
export type Step = ParkState['queue'][number]

export const slots = ['slot0', 'slot1', 'slot2', 'slot3', 'slot4']
export const starters = { rick: [6, 2, 1], morty: [3, 3, 3], summer: [2, 6, 1], beth: [4, 4, 1] } as const
export const stock = {
  market: { serum: 2, armor: 2, laser: 2, gadget: 2, intern: 2, scalpel: 1 },
  parasites: { mite: 3, crawler: 2, organ: 2 },
  events: { spasm: 3, infestation: 3, fever: 3, collapse: 3 },
  locations: { core: 1, entrance: 1 },
}
export const ids = (s: S, z: string) => s.zones[z]!.cardIds
export const active = (s: S) => s.turn.playerIds[0]!
export const definition = (s: S, c: string) => cards[s.cards[c]!.definitionId]!
export const damage = (s: S, c: string) => s.cards[c]!.counters.damage ?? 0
export const resource = (s: S, p: string, key: string) => s.players[p]!.resources[key]!
export const health = (s: S, p: string) => resource(s, p, 'health')
export const atCore = (s: S) => definition(s, ids(s, 'sector')[0]!).id === 'ap-core'
export const offer = (s: S, c: string) => slots.find(z => ids(s, z)[0] === c)
export const add = (playerId: string, resourceId: string, delta: number): BuiltinEffect =>
  ({ kind: 'changeResource', playerId, resourceId, delta })
export const count = (key: string, delta: number, cardId?: string): BuiltinEffect =>
  ({ kind: 'changeCounter', key, delta, ...(cardId ? { cardId } : {}) })

type Card = CardDefinition<ParkState>
type Ability = Card['abilities'][number]
const cards: Record<string, Card> = {}

function card(key: string, name: string, tag: string, text: string, data: CardData, ...abilities: Ability[]) {
  const id = 'ap-' + key
  cards[id] = { id, name, text, data, tags: [tag], abilities }
}

function playable(key: string, name: string, tag: string, text: string, data: CardData, effects: (p: string) => Step[]) {
  card(key, name, tag, text, data, {
    id: 'whenPlayed', kind: 'triggered', on: 'cardPlayed', scope: 'eventCard',
    effects: ({ event }) => effects(event.playerId),
  })
}

playable('swipe', 'Удар скальпелем', 'tool', 'Получите 1 атаку.', {}, p => [add(p, 'attack', 1)])
playable('vial', 'Пробирка', 'tool', 'Получите 1 образец.', {}, p => [add(p, 'samples', 1)])
playable('bandage', 'Бинт', 'tool', 'Получите 1 сыворотку.', {}, p => [add(p, 'heal', 1)])
playable('serum', 'Сыворотка', 'item', 'Получите 2 сыворотки.', { cost: 2 }, p => [add(p, 'heal', 2)])
playable('armor', 'Защитный костюм', 'item', 'Получите 1 атаку и 1 сыворотку.', { cost: 2 }, p => [add(p, 'attack', 1), add(p, 'heal', 1)])
playable('laser', 'Лазерный резак', 'tool', 'Получите 2 атаки.', { cost: 3 }, p => [add(p, 'attack', 2)])
playable('gadget', 'Полевой гаджет', 'tool', 'Получите 1 атаку и 1 образец.', { cost: 3 }, p => [add(p, 'attack', 1), add(p, 'samples', 1)])
playable('intern', 'Стажёр', 'ally', 'Возьмите карту и жетон, если он есть в запасе. Стажёр остаётся в игре.',
  { cost: 4, stays: true }, playerId =>
  [{ kind: 'takeOne', playerId }, { kind: 'grantSample', playerId }])
playable('scalpel', 'Вскрытие', 'tool', 'Изгоните верхнюю карту колоды рынка и получите атаку по её цене. Если колода пуста, получите 1 атаку.', { cost: 4 }, playerId => [{ kind: 'dissect', playerId }])

function parasite(key: string, name: string, text: string, hp: number, attack: number, reward: (p: string) => Step[]) {
  card(key, name, 'parasite', text, { health: hp, attack }, {
    id: 'onDefeat', kind: 'triggered', on: 'enemyDefeated', scope: 'eventCard',
    effects: ({ event }) => [...reward(event.playerId), { kind: 'spawn' }],
  })
}
parasite('mite', 'Клещ', 'Наносит 1 урон. За победу возьмите жетон, если он есть в запасе.', 4, 1, playerId => [{ kind: 'grantSample', playerId }])
parasite('crawler', 'Ползун', 'Наносит 1 урон. За победу нет награды.', 5, 1, () => [])
parasite('organ', 'Одержимый орган', 'Наносит 2 урона. За победу получите 2 образца для покупок.', 6, 2, p => [add(p, 'samples', 2)])
card('entrance', 'Вход в парк', 'sector', 'При открытии выходит один паразит. Каждый ход открывайте одно осложнение.', { health: 14 })
card('core', 'Ядро аттракциона', 'sector', 'При открытии выходят два паразита. В начале хода герой получает 1 урон, затем открываются два осложнения.', { health: 18 }, {
  id: 'enterCore', kind: 'triggered', on: 'sectorOpened', scope: 'eventCard',
  effects: [{ kind: 'spawn' }, { kind: 'spawn' }],
})
card('spasm', 'Спазм', 'complication', 'Активный герой получает 1 урон.', {})
card('infestation', 'Заражение', 'complication', 'Выходит паразит. Если их уже три, паразиты захватывают сектор.', {})
card('fever', 'Лихорадка', 'complication', 'Каждый герой получает 1 урон.', {})
card('collapse', 'Отказ системы', 'complication', 'Сбросьте одну карту с руки. Если рука пуста, получите 2 урона.', {})
export { cards }

export function afterReveal(n: number, first = 0): Step[] {
  const effects: Step[] = []
  for (let index = first; index < n; index++) effects.push({ kind: 'resolveEvent', index })
  for (let index = 0; index < 3; index++) effects.push({ kind: 'enemyHit', index })
  return effects
}

function complications(n: number): Step[] {
  return [...Array.from({ length: n }, (): Step => ({ kind: 'reveal' })), ...afterReveal(n)]
}

export const setup: ParkConfig['setup'] = ctx => {
  const players: ParkState['players'] = {}, instances: ParkState['cards'] = {}, zones: ParkState['zones'] = {}
  const heroByPlayer: Record<string, Hero> = {}, holders: Record<string, number> = {}
  const order = ctx.seats.map(p => p.id)
  function zone(id: string, kind = id, ownerId?: string) {
    const cardIds: string[] = []
    zones[id] = { id, kind, cardIds, ...(ownerId ? { ownerId } : {}) }
    return cardIds
  }
  function pile(counts: Record<string, number>, ownerId?: string) {
    return Object.entries(counts).flatMap(([key, n]) => Array.from({ length: n }, () => {
      const id = ctx.nextCardId()
      instances[id] = { id, definitionId: 'ap-' + key, counters: {}, ...(ownerId ? { ownerId } : {}) }
      return id
    }))
  }
  const market = zone('market'), enemies = zone('parasites'), events = zone('events')
  market.push(...ctx.shuffle(pile(stock.market)))
  enemies.push(...ctx.shuffle(pile(stock.parasites)))
  events.push(...ctx.shuffle(pile(stock.events)))
  const locations = zone('locations')
  locations.push(...pile(stock.locations))
  for (const z of ['banished', 'defeated', 'revealed', 'spent', 'done', 'lost']) zone(z)
  ctx.seats.forEach(({ id, name, input }, i) => {
    const hero = input.heroId ?? (Object.keys(starters) as Hero[])[i]!
    if (Object.values(heroByPlayer).includes(hero)) throw new GameError('invalidOptions', ['players', i, 'heroId'])
    heroByPlayer[id] = hero
    players[id] = { id, name, teamId: 'party', resources: { health: 10, attack: 0, samples: 0, heal: 0 } }
    holders[id] = 0
    const [swipe, vial, bandage] = starters[hero]
    const deck = zone(id + ':deck', 'deck', id)
    deck.push(...ctx.shuffle(pile({ swipe, vial, bandage }, id)))
    zone(id + ':hand', 'hand', id).push(...deck.splice(-5).reverse())
    zone(id + ':play', 'play', id)
    zone(id + ':discard', 'discard', id)
  })
  for (const id of slots) zone(id, 'offer').push(market.pop()!)
  zone('sector').push(locations.pop()!)
  zone('active').push(enemies.pop()!)
  return {
    players, order, cards: instances, zones, heroByPlayer, tokens: { sample: { supply: 8, holders } },
    counters: { heroUsed: 0, gunUsed: 0 }, queue: complications(1),
    turn: { number: 1, playerIds: [order[0]!], phaseId: 'threat' },
  }
}

function drawFive(playerId: string): Step[] {
  return Array.from({ length: 5 }, () => ({ kind: 'takeOne', playerId }))
}

export function cleanup(s: S) {
  const playerId = active(s)
  const effects: Step[] = [{ kind: 'tidy', playerId }]
  if (health(s, playerId)) effects.push(...drawFive(playerId))
  return { turn: { ...s.turn, phaseId: 'cleanup' }, effects }
}

export const advance: ParkConfig['advance'] = s => {
  const p = active(s)
  switch (s.turn.phaseId) {
    case 'action': return null
    case 'threat': return health(s, p) ? { turn: { ...s.turn, phaseId: 'action' }, effects: [] } : cleanup(s)
    case 'cleanup': {
      const next = s.order[s.turn.number % s.order.length]!
      const effects: Step[] = []
      const hp = health(s, next)
      if (!hp) effects.push(add(next, 'health', 10), ...drawFive(next))
      else if (s.heroByPlayer[next] === 'beth' && hp < 10) effects.push(add(next, 'health', 1))
      if (atCore(s)) effects.push({ kind: 'coreHit' })
      effects.push(...complications(atCore(s) ? 2 : 1))
      return { turn: { number: s.turn.number + 1, playerIds: [next], phaseId: 'threat' }, effects }
    }
    default: throw Error('Unknown phase')
  }
}

export const outcome: ParkConfig['outcome'] = s => {
  if (s.order.every(p => !health(s, p))) return { kind: 'defeat', reason: 'all-stunned' }
  const hasCore = (z: string) => ids(s, z).some(c => definition(s, c).id === 'ap-core')
  if (hasCore('done')) return { kind: 'victory', reason: 'coreCleared', winnerIds: [s.order[0]!, ...s.order.slice(1)] }
  if (hasCore('lost')) return { kind: 'defeat', reason: 'locations-overrun' }
  if (s.turn.phaseId === 'cleanup' && !s.queue.length && !s.pending && s.turn.number === 18 * s.order.length)
    return { kind: 'defeat', reason: 'turn-limit' }
  return null
}
