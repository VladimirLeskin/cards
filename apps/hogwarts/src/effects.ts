import type { BuiltinEffect, GameConfig } from '@deckforge/engine'
import { cards, locations, villains } from './catalog.js'
import {
  active, change, check, contents, counter, definition, drawOne, full, heal, log, market, move,
  natural, note, reason, resource, site, text, top, zone, type Event, type S, type State, type Step,
} from './model.js'

// Recycling is lazy. A draw at exactly the end of a deck does not shuffle the discard yet.
function draw(s: S, from: string, discard: string, to: string, message: string) {
  const changes: BuiltinEffect[] = [], events: Event[] = []
  if (!zone(s, from).length) {
    if (!zone(s, discard).length) return { changes, events }
    for (const id of zone(s, discard)) changes.push(move(id, discard, from))
    changes.push({ kind: 'shuffle', zoneId: from })
    events.push(log(message))
  }
  changes.push({ kind: 'draw', fromZoneId: from, toZoneId: to })
  return { changes, events }
}

function cleanup(s: S) {
  const p = active(s), changes: BuiltinEffect[] = [], events: Event[] = []
  if (full(s)) {
    events.push(log('Злодеи захватили локацию «' + site(s).name + '»'))
    const next = top(s, 'locations')
    if (!next) return { changes, events }
    changes.push(move(top(s, 'location')!, 'location', 'captured'), move(next, 'locations', 'location'))
    events.push(log('Новая локация · ' + locations.find(l => l.id === definition(s, next))!.name))
  }
  if (!top(s, 'villain')) {
    const next = top(s, 'villains')!
    changes.push({ kind: 'draw', fromZoneId: 'villains', toZoneId: 'villain' })
    events.push(log('Новый злодей · ' + villains[definition(s, next)]!.name))
  }
  let remaining = zone(s, 'stock').length
  for (const slot of market) {
    if (!top(s, slot) && remaining > 0) {
      changes.push({ kind: 'draw', fromZoneId: 'stock', toZoneId: slot })
      remaining--
    }
  }
  for (const from of [p + ':played', p + ':hand']) {
    for (const id of zone(s, from)) changes.push(move(id, from, p + ':discard'))
  }
  for (const key of ['attack', 'seals'] as const) changes.push(change(p, key, -resource(s, p, key)))
  return { changes, events }
}

export const effectHandlers: GameConfig<State>['effectHandlers'] = {
  note: {
    validate: check('note', { text }),
    resolve: (_, e) => ({ changes: [], events: [log(e.text)] }),
  },
  drawOne: {
    validate: check('drawOne', { playerId: text }),
    resolve: ({ state: s }, { playerId: p }) =>
      draw(s, p + ':deck', p + ':discard', p + ':hand', s.players[p]!.name + ' перемешивает сброс'),
  },
  reveal: {
    validate: check('reveal'),
    resolve: ({ state: s }) => draw(s, 'events', 'eventDiscard', 'eventDiscard', 'События тёмных искусств перемешаны'),
  },
  activate: {
    validate: check('activate', { cardId: text }),
    resolve({ state }, { cardId }) {
      const v = villains[definition(state, cardId)]!
      const events: Event[] = [{ kind: 'villainActivated', cardId }]
      if (v.id !== 'quirrell') events.push(log(v.name + ' · постоянная способность, дополнительного удара нет'))
      return { changes: [], events }
    },
  },
  influence: {
    validate: check('influence'),
    resolve({ state }) {
      if (full(state)) return { changes: [], events: [log('На локации уже нет места для нового жетона влияния')] }
      return {
        changes: [{ kind: 'changeCounter', cardId: top(state, 'location')!, key: 'influence', delta: 1 }],
        events: [log(site(state).name + ' · +1 влияние злодеев')],
      }
    },
  },
  hurt: {
    validate: check('hurt', { amount: natural, source: text }),
    resolve(ctx, effect) {
      const s = ctx.state, p = active(s), health = resource(s, p, 'health')
      if (!health) return { changes: [] }
      const sourceZone = s.zones[p + ':hand']!, query = { kind: 'damage' as const, playerId: p }
      let amount = effect.amount
      for (const id of sourceZone.cardIds) {
        const source = s.cards[id]!, input = { ...ctx, source, sourceZone, query }
        for (const a of ctx.cards[source.definitionId]!.abilities) {
          if (a.kind === 'passive' && a.scope.zoneKinds.includes(sourceZone.kind) &&
            (!a.condition || a.condition(input))) amount = a.modify(input, amount)
        }
      }
      const loss = Math.min(health, amount), name = s.players[p]!.name
      const changes = [change(p, 'health', -loss)]
      const events = [log(effect.source + ' · ' + name + ' −' + loss + ' здоровья' +
        (amount < effect.amount ? ' · защита мантии' : ''))]
      if (loss === health) {
        for (const key of ['attack', 'seals'] as const) changes.push(change(p, key, -resource(s, p, key)))
        events.push(log(name + ' теряет сознание и все жетоны'))
      }
      return { changes, events }
    },
  },
  askDiscard: {
    validate: check('askDiscard', { count: natural, reason }),
    resolve({ state: s }, { count, reason }) {
      const playerId = active(s), hand = zone(s, playerId + ':hand')
      if (!count || !hand.length) return { changes: [] }
      const prompt = (reason === 'stun' ? 'Потеря сознания' : 'Флиппендо!') +
        ' · выберите карту для сброса. Осталось сбросить ' + count + '.'
      return { decision: { kind: 'single', playerId, prompt, options: hand.map(cardId => {
        const effects: Step[] = [{ kind: 'discard', reason, cardId }]
        if (count > 1) effects.push({ kind: 'askDiscard', reason, count: count - 1 })
        return { id: cardId, label: 'Сбросить · ' + cards[definition(s, cardId)]!.name, effects }
      }) } }
    },
  },
  discard: {
    validate: check('discard', { reason, cardId: text }),
    resolve({ state: s }, { reason, cardId }) {
      const p = active(s)
      return {
        changes: [move(cardId, p + ':hand', p + ':discard')],
        events: [log(s.players[p]!.name + ' сбрасывает «' + cards[definition(s, cardId)]!.name + '»'),
          { kind: 'forcedDiscarded', cardId, reason }],
      }
    },
  },
  askReward: {
    validate: check('askReward', { cardId: text }),
    resolve({ state: s }, { cardId }) {
      const p = active(s), card = cards[definition(s, cardId)]!
      const option = (id: string, label: string, effect: Step) =>
        ({ id, label, effects: [note(card.name + ' · ' + label), effect] })
      return { decision: {
        kind: 'single', playerId: p, prompt: card.name + ' · выберите эффект.',
        options: card.id === 'reparo'
          ? [option('seals', '+2 печати', change(p, 'seals', 2)), option('draw', 'Взять карту', drawOne(p))]
          : [option('attack', '+1 атака', change(p, 'attack', 1)), option('heal', '+2 здоровья', heal(s, p, 2))],
      } }
    },
  },
  purchase: {
    validate: check('purchase', { cardId: text }),
    resolve({ state: s, cards: catalog }, { cardId }) {
      const p = active(s), card = catalog[definition(s, cardId)]!, price = card.data.cost!
      const from = market.find(id => top(s, id) === cardId)!
      const sort = card.tags.includes('ally') && contents(s, p + ':played').includes('hat')
      return {
        changes: [change(p, 'seals', -price), { kind: 'setCardOwner', cardId, ownerId: p },
          move(cardId, from, p + (sort ? ':purchase' : ':discard'))],
        events: [log(s.players[p]!.name + ' приобретает «' + card.name + '» за ' + price)],
      }
    },
  },
  placeAlly: {
    validate: check('placeAlly', { cardId: text }),
    resolve({ state: s }, { cardId }) {
      const p = active(s), name = cards[definition(s, cardId)]!.name
      const option = (id: string, label: string) => ({
        id, label, effects: [note(name + ' · ' + label), move(cardId, p + ':purchase', p + ':' + id)],
      })
      return { decision: {
        kind: 'single', playerId: p, prompt: 'Распределяющая шляпа · куда положить карту «' + name + '»?',
        options: [option('deck', 'На верх колоды'), option('discard', 'В сброс')],
      } }
    },
  },
  strike: {
    validate: check('strike', { cardId: text }),
    resolve({ state: s }, { cardId }) {
      const p = active(s), v = villains[definition(s, cardId)]!, damage = counter(s, cardId, 'damage') + 1
      const changes: BuiltinEffect[] = [change(p, 'attack', -1), { kind: 'changeCounter', key: 'damage', cardId, delta: 1 }]
      const events = [log(s.players[p]!.name + ' атакует · ' + v.name + ' ' + damage + '/' + v.health)]
      if (damage === v.health) {
        changes.push(move(cardId, 'villain', 'defeated'))
        events.push(log('Победа над злодеем · ' + v.name + '. ' + v.reward), { kind: 'villainDefeated', cardId })
      }
      return { changes, events }
    },
  },
  cleanup: { validate: check('cleanup'), resolve: ({ state }) => cleanup(state) },
}
