import {
  Game, type BuiltinEffect, type GameConfig, type Initial, type Inspect, type MatchState,
  type MatchView, type Outcome, type Plan, type Position,
} from '@deckforge/engine'
import { bids, docks, rounds, sectors, tokens, type Move, type View } from './model.js'

type Simple = Exclude<Move['kind'], 'sail' | 'bid'>
type Command = { [K in Simple]: { kind: K } }[Simple] | { kind: 'sail'; dock: number }
type Notice = { kind: 'notice'; line: string }
type Effect = { kind: 'tender' } | { kind: 'rolled' } | { kind: 'report'; line: string }
type Visible = Omit<MatchView, 'zones' | 'players' | 'history'> & {
  phase: View['phase']
  round: number
  players: { id: string; name: string; cash: number; position: number; capital: number }[]
  zones: { properties: View['properties'] }
  dice: number[]
  history: Notice[]
}
export interface Harbor extends MatchState<Effect, {
  action: Command; event: Notice; cardData: typeof docks[number]; view: Visible
}> {
  counters: Record<string, number>
  dice: NonNullable<MatchState['dice']>
}
type S = Position<Harbor>
function hasBoard(s: Inspect<Harbor>): s is S { return !!s.counters && !!s.dice }
const dice = ['wind', 'tide']
const faces = [1, 2, 3, 4, 5, 6]
const upgradeCost = 5
const active = (s: S) => s.turn.playerIds[0]!
const cash = (s: S, p: string) => s.players[p]!.resources.cash!
const position = (s: S, p = active(s)) => s.counters[p]!
const property = (s: S, i = position(s)) => s.cards[s.zones.harbor!.cardIds[i]!]!
const current = (s: S) => docks[position(s)]!
const upgraded = (s: S, i = position(s)) => property(s, i).counters.upgrade === 1
const name = (s: S, p = active(s)) => s.players[p]!.name
const money = (playerId: string, delta: number): BuiltinEffect => ({ kind: 'changeResource', playerId, resourceId: 'cash', delta })
const notice = (line: string): Notice => ({ kind: 'notice', line })
const report = (line: string): Effect => ({ kind: 'report', line })
const cardKey = (i: number) => 'dock-' + i
const definition = (i: number) => ({
  id: cardKey(i), name: docks[i]!.name, data: docks[i]!, text: '', tags: [], abilities: [],
})

function values(s: S) {
  return dice.flatMap(id => {
    const index = s.dice[id]!.faceIndex
    return index === null ? [] : [faces[index]!]
  })
}

function routes(s: S) {
  return [...new Set(values(s).map(n => (position(s) + n) % docks.length))]
}

function capital(s: S, playerId: string) {
  const counts: number[] = sectors.map(() => 0)
  let total = cash(s, playerId)
  for (const [i, dock] of docks.entries()) {
    if (property(s, i).ownerId !== playerId) continue
    total += dock.price + (upgraded(s, i) ? 6 : 0)
    if (++counts[dock.sector]! === 3) total += 8
  }
  return total
}

function sale(s: S, ownerId: string, cost: number): BuiltinEffect[] {
  return [money(ownerId, -cost), { kind: 'setCardOwner', cardId: property(s).id, ownerId }]
}

function allowed(s: S, p: string, action: Command) {
  if (s.outcome || s.pending || s.queue.length || p !== active(s)) return false
  switch (action.kind) {
    case 'roll': return s.turn.phaseId === 'roll'
    case 'sail': return s.turn.phaseId === 'sail' && routes(s).includes(action.dock)
    case 'buy': case 'auction':
      return s.turn.phaseId === 'purchase' && !property(s).ownerId &&
        (action.kind === 'auction' || cash(s, p) >= current(s).price)
    case 'upgrade': case 'skip':
      return s.turn.phaseId === 'upgrade' && property(s).ownerId === p && !upgraded(s) &&
        (action.kind === 'skip' || cash(s, p) >= upgradeCost)
  }
}

function plan(s: S, p: string, action: Command): Plan<Harbor> {
  const next = (phaseId: string, ...effects: Harbor['queue']): Plan<Harbor> =>
    ({ turn: { ...s.turn, phaseId }, effects })
  const actor = name(s)
  switch (action.kind) {
    case 'roll':
      return next('sail', ...dice.map(diceId => ({ kind: 'rollDice' as const, diceId })), { kind: 'rolled' })
    case 'sail': {
      const i = action.dock, dock = docks[i]!, owner = property(s, i).ownerId
      const balance = cash(s, p) + dock.income
      const voyage: BuiltinEffect[] = [
        { kind: 'changeCounter', key: p, delta: i - position(s) }, money(p, dock.income),
      ]
      const line = actor + ' → ' + dock.name + ' · выручка +' + dock.income
      if (!owner) return next('purchase', ...voyage, report(line))
      if (owner === p) return next(!upgraded(s, i) && balance >= upgradeCost ? 'upgrade' : 'end', ...voyage, report(line))
      const rent = Math.min(balance, dock.rent + (upgraded(s, i) ? 3 : 0))
      return next('end', ...voyage, money(p, -rent), money(owner, rent),
        report(line + ' · аренда −' + rent + ' → ' + name(s, owner)))
    }
    case 'buy':
      return next('end', ...sale(s, p, current(s).price),
        report(actor + ' покупает «' + current(s).name + '» за ' + current(s).price))
    case 'auction':
      return next('auction', report(actor + ' открывает торги за «' + current(s).name + '»'), { kind: 'tender' })
    case 'upgrade':
      return next('end', money(p, -upgradeCost), { kind: 'changeCounter', key: 'upgrade', cardId: property(s).id, delta: 1 },
        report(actor + ' развивает «' + current(s).name + '» за ' + upgradeCost))
    case 'skip': return next('end', report(actor + ' пропускает улучшение'))
  }
}

function simple<K extends Simple>(kind: K) {
  return {
    validate: (v: unknown): v is { kind: K } => !!v && typeof v === 'object' &&
      'kind' in v && v.kind === kind && Object.keys(v).length === 1,
    candidates: () => [{ kind }], allowed, plan,
  }
}

export const offerId = (amount: number) => 'offer-' + amount
function offers(s: S, p: string) {
  return bids.filter(b => b <= cash(s, p)).map(b => ({
    id: offerId(b), key: String(b), label: b ? 'Ставка ' + b : 'Пас',
  }))
}

// Requests are ordered from the captain who opened the auction. Arrival time
// of sealed responses never breaks a tie.
function priority(s: S) {
  const start = s.order.indexOf(active(s))
  return [...s.order.slice(start), ...s.order.slice(0, start)]
}

const effectHandlers: GameConfig<Harbor>['effectHandlers'] = {
  rolled: {
    validate: (v): v is { kind: 'rolled' } => !!v && typeof v === 'object' && 'kind' in v && v.kind === 'rolled',
    resolve: ({ state: s }) => ({ changes: [], events: [notice(name(s) + ' · бросок ' + values(s).join(' и '))] }),
  },
  report: {
    validate: (v): v is { kind: 'report'; line: string } => !!v && typeof v === 'object' && 'kind' in v &&
      v.kind === 'report' && 'line' in v && typeof v.line === 'string',
    resolve: (_, e) => ({ changes: [], events: [notice(e.line)] }),
  },
  tender: {
    validate: (v): v is { kind: 'tender' } => !!v && typeof v === 'object' && 'kind' in v && v.kind === 'tender',
    resolve: ({ state: s }) => ({ decision: {
      kind: 'joint', requests: priority(s).map(playerId => ({
        playerId, prompt: 'Тайная ставка за «' + current(s).name + '»', options: offers(s, playerId),
      })),
    } }),
    complete({ state: s }, _, answers) {
      const winner = answers.reduce((a, b) => Number(a.key) >= Number(b.key) ? a : b)
      const bid = Number(winner.key)
      const result = bid ? name(s, winner.playerId) + ' выигрывает «' + current(s).name + '» за ' + bid :
        'Все спасовали. Причал «' + current(s).name + '» остаётся свободным.'
      return { changes: bid ? sale(s, winner.playerId, bid) : [], events: [notice(result)] }
    },
  },
}

const ended = (s: S) => !s.pending && !s.queue.length && (s.turn.phaseId === 'end' || s.turn.phaseId === 'auction')

function outcome(s: S): Outcome | null {
  if (!ended(s) || s.turn.number !== rounds * s.order.length) return null
  const scores = s.order.map(id => capital(s, id))
  const max = Math.max(...scores)
  const winners = s.order.filter((_, i) => scores[i] === max)
  return winners.length === s.order.length ? { kind: 'draw', reason: 'capital' } :
    { kind: 'victory', reason: 'capital', winnerIds: [winners[0]!, ...winners.slice(1)] }
}

function view(s: S, viewerId: string): Visible {
  const d = s.pending
  const request = d?.kind === 'joint' && d.requests.find(q => q.playerId === viewerId && q.answerId === null)
  return {
    viewerId, turn: s.turn, outcome: s.outcome, round: Math.ceil(s.turn.number / s.order.length),
    phase: s.outcome ? 'finished' : s.turn.phaseId as View['phase'],
    dice: s.turn.phaseId === 'roll' ? [] : values(s),
    players: s.order.map(id => ({
      id, name: name(s, id), position: position(s, id), cash: cash(s, id), capital: capital(s, id),
    })),
    zones: { properties: docks.map((_, i) => ({ ownerId: property(s, i).ownerId ?? null, upgraded: upgraded(s, i) })) },
    history: s.history.filter(e => e.kind === 'notice'),
    decision: d && request ? { status: 'choose', decisionId: d.id, prompt: request.prompt,
      options: request.options.map(({ id, label }) => ({ id, label })) } : d && { status: 'waiting' },
  }
}

export const harbor = new Game<Harbor>({
  name: 'Вольная гавань', playerCount: { min: 2, max: tokens.length },
  resources: { cash: { id: 'cash', name: 'Монеты' } },
  cards: Object.fromEntries(docks.map((_, i) => [cardKey(i), definition(i)])),
  phases: Object.fromEntries(['roll', 'sail', 'purchase', 'upgrade', 'auction', 'end'].map(id => [id, { id, name: id }])),
  setup({ seats, nextCardId }): Initial<Harbor> {
    const cards: Harbor['cards'] = {}
    const cardIds = docks.map((_, i) => {
      const id = nextCardId()
      cards[id] = { id, definitionId: cardKey(i), counters: { upgrade: 0 } }
      return id
    })
    const order = seats.map(p => p.id)
    return {
      order, cards, zones: { harbor: { id: 'harbor', kind: 'board', cardIds } },
      players: Object.fromEntries(seats.map(({ id, name }) => [id, { id, name, resources: { cash: 24 } }])),
      dice: Object.fromEntries(dice.map(id => [id, { id, faces, faceIndex: null }])),
      counters: Object.fromEntries(order.map(id => [id, 0])),
      turn: { number: 1, playerIds: [order[0]!], phaseId: 'roll' },
    }
  },
  actions: {
    roll: simple('roll'), buy: simple('buy'), auction: simple('auction'), upgrade: simple('upgrade'), skip: simple('skip'),
    sail: {
      validate: (v): v is { kind: 'sail'; dock: number } => !!v && typeof v === 'object' &&
        'kind' in v && v.kind === 'sail' && 'dock' in v && Number.isInteger(v.dock) && Object.keys(v).length === 2,
      candidates: s => routes(s).map(dock => ({ kind: 'sail', dock })), allowed, plan,
    },
  },
  effectHandlers,
  events: { notice: {
    validate: (v): v is Notice => !!v && typeof v === 'object' && 'kind' in v && v.kind === 'notice' &&
      'line' in v && typeof v.line === 'string' && v.line.length > 0,
    view: fact => fact,
  } },
  outcome, view,
  advance: s => ended(s) ? { turn: {
    number: s.turn.number + 1, playerIds: [s.order[s.turn.number % s.order.length]!], phaseId: 'roll',
  }, effects: [] } : null,
  validateState(s, issue): s is S {
    if (!hasBoard(s) || s.order.length !== Object.keys(s.players).length ||
      !s.turn.phaseId || s.turn.playerIds.length !== 1 || active(s) !== s.order[(s.turn.number - 1) % s.order.length] ||
      s.turn.number > rounds * s.order.length || s.queue.length) return issue('turn')
    for (const id of s.order) {
      const pos = s.counters[id], coins = cash(s, id)
      if (pos === undefined || !Number.isSafeInteger(pos) || pos < 0 || pos >= docks.length) return issue('counters', id)
      if (!Number.isSafeInteger(coins) || coins < 0) return issue('players', id)
    }
    if (Object.keys(s.cards).length !== docks.length || Object.keys(s.zones).length !== 1 ||
        s.zones.harbor?.cardIds.length !== docks.length || s.zones.harbor.kind !== 'board') return issue('zones')
    for (const i of docks.keys()) {
      const card = property(s, i), level = card.counters.upgrade
      if (card.definitionId !== cardKey(i) || (level !== 0 && level !== 1) || (level && !card.ownerId)) return issue('cards', card.id)
    }
    const first = s.turn.number === 1 && s.turn.phaseId === 'roll'
    if (Object.keys(s.dice).length !== dice.length || dice.some(id => {
      const die = s.dice[id]
      return !die || die.faces.length !== faces.length || die.faces.some((n, i) => n !== faces[i]) ||
        (die.faceIndex === null) !== first
    })) return issue('dice')
    if (s.outcome || ended(s)) {
      const result = outcome(s)
      const saved = s.outcome
      if (!result || saved?.kind !== result.kind || saved.reason !== result.reason) return issue('outcome')
      if (result.kind === 'victory' && saved.kind === 'victory' &&
          (result.winnerIds.length !== saved.winnerIds.length ||
          result.winnerIds.some((id, i) => id !== saved.winnerIds[i]))) return issue('outcome', 'winnerIds')
      return true
    }
    if (s.turn.phaseId === 'purchase' && property(s).ownerId) return issue('turn')
    if (s.turn.phaseId === 'upgrade' && (property(s).ownerId !== active(s) || upgraded(s) ||
      cash(s, active(s)) < upgradeCost)) return issue('turn')
    if (s.turn.phaseId !== 'auction') return !s.pending || issue('pending')
    const d = s.pending
    if (d?.kind !== 'joint' || d.source.kind !== 'tender' || property(s).ownerId ||
      d.requests.length !== s.order.length) return issue('pending')
    const priorityOrder = priority(s)
    return d.requests.every((r, i) => {
      const options = offers(s, r.playerId)
      return r.playerId === priorityOrder[i] && r.options.length === options.length &&
        r.options.every((o, j) => o.id === options[j]!.id && o.key === options[j]!.key && o.label === options[j]!.label)
    }) || issue('pending')
  },
})
