import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Action, Match } from '@deckforge/engine'
import { cards, darkDeck, heroes, marketDeck, villainDeck, type HeroId } from '../src/catalog.js'
import { game } from '../src/rules.js'
import { contents, type State } from '../src/model.js'

type Party = Match<State>
const active = (m: Party) => m.save().turn.playerIds[0]!
const view = (m: Party) => m.getView(active(m))
const fork = (m: Party) => game().restoreMatch(JSON.parse(JSON.stringify(m.save())))

function start(heroesInOrder: HeroId[], difficulty = 0, seed = 0) {
  return game(difficulty).createMatch({
    seed, players: heroesInOrder.map(hero => ({ hero, name: heroes[hero].name })),
  })
}

// Build a small position using real Deckforge instances. Only the initial snapshot
// is edited. Every transition below uses the production rules and public commands.
function place(s: State, zoneId: string, ...definitions: string[]) {
  const zone = s.zones[zoneId]!
  for (const id of zone.cardIds) delete s.cards[id]
  zone.cardIds = definitions.map(definitionId => {
    const id = 'c' + s.nextId++
    s.cards[id] = { id, definitionId, counters: {}, ...(zone.ownerId ? { ownerId: zone.ownerId } : {}) }
    return id
  })
}
function current(s: State, zone: 'location' | 'villain') {
  return s.cards[s.zones[zone]!.cardIds[0]!]!
}
function scenario(hand: string[], configure: (s: State) => void = () => {}, difficulty = 0) {
  const s = start(['harry', 'ron'], difficulty).save() as State
  s.turn.phaseId = 'action'
  place(s, 'villain', 'draco')
  place(s, 'villains', 'crabbe', 'quirrell')
  place(s, 'p1:hand', ...hand)
  configure(s)
  return game(difficulty).restoreMatch(s)
}
function event(id: string, hand: string[], health: number, villain = 'draco', configure: (s: State) => void = () => {}) {
  return scenario(hand, s => {
    s.turn.phaseId = 'dark'
    place(s, 'events', id)
    place(s, 'villain', villain)
    place(s, 'villains', ...villainDeck.filter(v => v !== villain))
    s.players.p1!.resources.health = health
    configure(s)
  })
}

function act(m: Party, kind: Action<State>['kind'], index = 0) {
  const player = active(m)
  const commands = m.getAvailableActions(player).filter(a => a.kind === kind)
  const slot = kind === 'buyCard' ? m.save().zones['market:' + index]!.cardIds[0] : undefined
  const action = kind === 'buyCard'
    ? commands.find(a => a.kind === 'buyCard' && a.cardId === slot)
    : commands[index]
  assert.ok(action, 'Ход недоступен · ' + kind + ' ' + index)
  assert.deepEqual(m.submit(player, action), { ok: true }, kind)
  return view(m)
}

test('Первая часть · стартовые колоды, один злодей, шесть мест и варианты сложности', () => {
  for (const difficulty of [0, 1, 2, 3]) {
    const m = start(['neville', 'ron', 'harry', 'hermione'], difficulty, 47)
    const s = m.save(), v = view(m)
    assert.equal(v.influence, difficulty === 3 ? 1 : difficulty)
    assert.equal(v.location, 0)
    assert.equal(v.owner, 0)
    assert.equal(v.market.length, 6)
    assert.equal(v.marketLeft, 24)
    assert.deepEqual([...v.market, ...contents(s, 'stock')].sort(), [...marketDeck].sort())
    assert.equal(v.eventsLeft, 10)
    assert.deepEqual(contents(s, 'events').sort(), [...darkDeck].sort())
    assert.deepEqual([v.villain, ...contents(s, 'villains')].sort(), [...villainDeck].sort())
    const allIds = Object.values(s.zones).flatMap(zone => zone.cardIds)
    assert.deepEqual(allIds.sort(), Object.keys(s.cards).sort())
    for (const p of v.players) {
      assert.equal(p.health, 10)
      assert.equal(p.hand.length, 5)
      assert.deepEqual([...p.hand, ...contents(s, p.id + ':deck')].sort(), [...heroes[p.hero].deck].sort())
      for (const kind of ['hand', 'deck']) {
        for (const id of s.zones[p.id + ':' + kind]!.cardIds) assert.equal(s.cards[id]!.ownerId, p.id)
      }
    }
    assert.deepEqual(m.getAvailableActions('p1').map(a => a.kind), ['revealDarkArts'])
  }
})

test('Разыгрывается выбранная копия Алохоморы, а другая остаётся в руке и не даёт печать', () => {
  const m = scenario(['alohomora', 'alohomora'])
  const before = m.save()
  const [first, second] = before.zones['p1:hand']!.cardIds
  const plays = m.getAvailableActions('p1').filter(a => a.kind === 'playCard')
  assert.deepEqual(plays.map(a => a.cardId), [first, second])
  assert.deepEqual(m.submit('p1', plays[1]!), { ok: true })
  const after = m.save()
  assert.deepEqual(after.zones['p1:hand']!.cardIds, [first])
  assert.deepEqual(after.zones['p1:played']!.cardIds, [second])
  assert.equal(after.players.p1!.resources.seals, 1)
  assert.ok(after.history.some(f => f.kind === 'cardMoved' && f.cardId === second))
  assert.deepEqual(m.submit('p1', plays[0]!), { ok: false, code: 'invalidAction' })
  assert.deepEqual(m.save(), after)
})

test('Урон от события и способности различается, мантия защищает только в руке', () => {
  const m = event('name', ['cloak'], 10)
  const first = act(m, 'revealDarkArts')
  assert.equal(first.influence, 1)
  assert.equal(first.players[0]!.health, 9)
  assert.equal(act(m, 'resolveVillain').players[0]!.health, 9)
  const other = event('expulso', [], 10, 'quirrell', s => place(s, 'p1:discard', 'cloak'))
  assert.equal(act(other, 'revealDarkArts').players[0]!.health, 8)
  assert.equal(act(other, 'resolveVillain').players[0]!.health, 7)
  const full = event('name', [], 10, 'draco', s => { current(s, 'location').counters.influence = 4 })
  assert.equal(act(full, 'revealDarkArts').players[0]!.health, 10)
})

test('Флиппендо и Крэбб с Гойлом применяются последовательно, при потере сознания сброс не повторяет удар', () => {
  const m = event('flipendo', ['alohomora', 'remembrall', 'shears', 'alohomora', 'alohomora'], 2, 'crabbe', s => {
    s.players.p1!.resources.attack = 3
    s.players.p1!.resources.seals = 2
  })
  const first = act(m, 'revealDarkArts')
  assert.equal(first.players[0]!.health, 1)
  assert.equal(first.phase, 'discard')
  const stunned = act(m, 'choose')
  assert.equal(stunned.players[0]!.health, 0)
  assert.equal(stunned.players[0]!.seals, 0)
  assert.equal(stunned.players[0]!.attack, 0)
  assert.equal(stunned.influence, 0)
  const bonus = act(m, 'choose')
  assert.equal(bonus.players[0]!.seals, 2)
  assert.equal(bonus.phase, 'discard')
  const next = act(m, 'choose', 1)
  assert.equal(next.influence, 1)
  assert.equal(next.players[0]!.hand.length, 2)
  assert.equal(next.phase, 'villain')
  act(m, 'resolveVillain')
  const recovered = act(m, 'playCard')
  assert.equal(recovered.players[0]!.health, 0)
  assert.equal(recovered.players[0]!.attack, 1)
  const end = act(m, 'endTurn')
  assert.equal(end.players[0]!.health, 10)
  assert.equal(end.players[0]!.hand.length, 5)
  assert.equal(end.players[0]!.attack, 0)
})

test('Печати за вынужденный сброс Напоминалки выдаются до оглушения. Уборка руки бонуса не даёт', () => {
  // Register the villain first so the default order by card id would give the wrong result.
  const m = event('flipendo', [], 2, 'crabbe', s => place(s, 'p1:hand', 'remembrall'))
  act(m, 'revealDarkArts')
  const discarded = act(m, 'choose')
  assert.equal(discarded.players[0]!.seals, 0)
  const facts = m.save().history
  assert.equal(facts.filter(f => f.kind === 'forcedDiscarded').length, 1)
  assert.deepEqual(facts.flatMap(f => f.kind === 'resourceChanged' && f.resourceId === 'seals' ? [f.after] : []), [2, 0])
  const cleanup = scenario(['remembrall'])
  act(cleanup, 'endTurn')
  assert.ok(!cleanup.save().history.some(f => f.kind === 'forcedDiscarded' ||
    (f.kind === 'resourceChanged' && f.resourceId === 'seals')))
})

test('Пауза при оглушении сохраняет очередь, затем завершается прерванное событие', () => {
  const m = event('flipendo', Array(5).fill('alohomora'), 1)
  act(m, 'revealDarkArts')
  const blocked = m.save()
  assert.equal(blocked.pending?.kind, 'single')
  assert.ok(blocked.queue.length)
  assert.deepEqual(m.getAvailableActions('p1').map(a => a.kind === 'choose' && a.optionId), blocked.zones['p1:hand']!.cardIds)
  assert.deepEqual(m.getAvailableActions('p2'), [])
  const resumed = fork(m)
  for (const party of [m, resumed]) {
    act(party, 'choose')
    const afterStun = act(party, 'choose')
    assert.equal(afterStun.influence, 1)
    assert.equal(afterStun.phase, 'discard')
    assert.equal(act(party, 'choose').players[0]!.hand.length, 2)
    assert.equal(party.save().pending, null)
    assert.deepEqual(party.save().queue, [])
  }
  assert.deepEqual(resumed.save(), m.save())
  const empty = act(event('expulso', [], 1), 'revealDarkArts')
  assert.equal(empty.phase, 'villain')
  assert.equal(empty.influence, 1)
})

test('Влияние проверяется при завершении хода, победа над Драко может спасти последнюю локацию', () => {
  const setup = (last = false) => scenario(['bolt'], s => {
    place(s, 'captured', 'alley')
    place(s, 'location', 'mirror')
    place(s, 'locations')
    current(s, 'location').counters.influence = 4
    current(s, 'villain').counters.damage = 5
    if (last) {
      place(s, 'defeated', 'crabbe', 'quirrell')
      place(s, 'villains')
    }
  })
  const m = setup()
  assert.equal(act(fork(m), 'endTurn').result, 'defeat')
  act(m, 'playCard')
  const saved = act(m, 'attack')
  assert.equal(saved.influence, 3)
  assert.equal(saved.villain, null)
  assert.equal(saved.players[0]!.seals, 1)
  assert.equal(saved.result, null)
  const next = act(m, 'endTurn')
  assert.equal(next.villain, 'quirrell')
  assert.equal(next.damage, 0)
  assert.equal(next.location, 1)
  assert.equal(next.result, null)
  const final = setup(true)
  act(final, 'playCard')
  const victory = act(final, 'attack')
  assert.equal(victory.result, 'victory')
  assert.equal(victory.influence, 3)
  assert.equal(victory.players[0]!.seals, 1)
  assert.ok(final.save().history.some(f => f.kind === 'villainDefeated'))
})

test('При захвате первой локации переносятся только стартовое влияние варианта 3 и урон злодея', () => {
  for (const difficulty of [0, 1, 2, 3]) {
    const m = scenario([], s => {
      current(s, 'villain').counters.damage = 2
      current(s, 'location').counters.influence = 4
    }, difficulty)
    const next = act(m, 'endTurn')
    assert.equal(next.influence, difficulty === 3 ? 1 : 0)
    assert.equal(next.location, 1)
    assert.equal(next.damage, 2)
    assert.deepEqual(next.players.map(p => p.health), [10, 10], 'Стартовое влияние не вызывает атаку Драко')
  }
})

test('Рынок пополняется при завершении хода. Пустая общая колода не заканчивает игру', () => {
  const m = scenario(['alohomora'], s => {
    place(s, 'market:0', 'quidditch')
    place(s, 'market:1', 'reparo')
    for (let i = 2; i < 6; i++) place(s, 'market:' + i)
    place(s, 'stock', 'snitch')
    s.players.p1!.resources.seals = 6
  })
  const initial = m.save(), bought = initial.zones['market:0']!.cardIds[0]!
  act(m, 'buyCard')
  const first = m.save()
  assert.equal(first.cards[bought]!.ownerId, 'p1')
  assert.deepEqual(first.zones['p1:discard']!.cardIds, [bought])
  const purchase = first.history.slice(initial.history.length).filter(f =>
    ['cardOwnerChanged', 'resourceChanged', 'cardMoved'].includes(f.kind))
  assert.deepEqual(purchase.map(f => f.kind), ['resourceChanged', 'cardOwnerChanged', 'cardMoved'])
  const two = act(m, 'buyCard', 1)
  assert.deepEqual(two.players[0]!.discard, ['quidditch', 'reparo'])
  assert.deepEqual(two.players[0]!.hand, ['alohomora'])
  assert.equal(two.players[0]!.seals, 0)
  assert.ok(two.market.every(c => c === null))
  const next = act(m, 'endTurn')
  assert.deepEqual(next.market, ['snitch', null, null, null, null, null])
  assert.equal(next.result, null)
  assert.deepEqual(next.players[0]!.discard, ['quidditch', 'reparo', 'alohomora'])
  assert.equal(next.players[0]!.deck, 0)
})

test('Шляпа даёт выбор только для союзников, верх колоды позволяет получить покупку в этот же ход', () => {
  const m = scenario(['hat', 'hat', 'lumos'], s => {
    place(s, 'market:0', 'hagrid')
    place(s, 'market:1', 'quidditch')
    s.players.p1!.resources.seals = 3
  })
  act(m, 'playCard')
  act(m, 'playCard')
  const pending = act(m, 'buyCard')
  assert.equal(pending.market[0], null)
  assert.equal(pending.players[0]!.seals, 3)
  assert.deepEqual(contents(m.save(), 'p1:purchase'), ['hagrid'])
  assert.deepEqual(m.getAvailableActions('p1').map(a => a.kind), ['choose', 'choose'])
  const discard = fork(m)
  assert.equal(act(m, 'choose').phase, 'action', 'Две Шляпы не удваивают выбор')
  assert.equal(contents(m.save(), 'p1:deck').at(-1), 'hagrid')
  assert.deepEqual(act(discard, 'choose', 1).players[0]!.discard, ['hagrid'])
  assert.equal(act(m, 'buyCard', 1).phase, 'action')
  const drawn = act(m, 'playCard')
  assert.deepEqual(drawn.players[0]!.hand, ['hagrid'])
  assert.equal(drawn.players[1]!.hand.length, 6)
  assert.deepEqual(m.save().history.flatMap(f => f.kind === 'cardDrawn' ? [f.toZoneId] : []).slice(-2),
    ['p1:hand', 'p2:hand'])
})

test('Награды выдаются немедленно, чужие жетоны сохраняются до собственного хода', () => {
  const m = scenario(['dumbledore'], s => {
    place(s, 'villain', 'quirrell')
    place(s, 'villains', 'draco', 'crabbe')
    current(s, 'villain').counters.damage = 5
    s.players.p1!.resources.health = 9
    s.players.p2!.resources.health = 5
  })
  act(m, 'playCard')
  const reward = act(m, 'attack')
  assert.deepEqual(reward.players.map(p => p.health), [10, 7])
  assert.deepEqual(reward.players.map(p => p.seals), [2, 2])
  const next = act(m, 'endTurn')
  assert.deepEqual(next.players.map(p => p.seals), [0, 2])
  assert.deepEqual(next.players.map(p => p.attack), [0, 1])
  assert.equal(next.players[1]!.hand.length, 6)
  assert.equal(next.owner, 1)
  assert.equal(next.turn.number, 2)
})

test('Пустые колоды событий и героя перемешиваются только по запросу новой карты', () => {
  const m = event('expulso', ['reparo'], 10, 'draco', s => {
    place(s, 'p1:deck')
    place(s, 'p1:discard', 'rook')
  })
  act(m, 'revealDarkArts')
  act(m, 'resolveVillain')
  const choice = act(m, 'playCard')
  assert.equal(choice.eventsLeft, 0)
  assert.equal(choice.decision?.status, 'choose')
  assert.deepEqual(act(fork(m), 'choose', 1).players[0]!.hand, ['rook'])
  assert.equal(act(m, 'choose').players[0]!.seals, 2)
  const next = act(m, 'endTurn')
  assert.equal(next.eventsLeft, 0)
  assert.deepEqual(next.eventDiscard, ['expulso'])
  assert.equal(act(m, 'revealDarkArts').event, 'expulso')
})

test('Перемешивание сброса использует генератор партии и возобновляется с того же выбора', () => {
  const m = scenario(['reparo'], s => {
    place(s, 'p1:deck')
    place(s, 'p1:discard', 'alohomora', 'cloak', 'hedwig')
  })
  const seed = m.save().rng
  act(m, 'playCard')
  assert.equal(m.save().rng, seed)
  const other = fork(m)
  act(m, 'choose', 1)
  act(other, 'choose', 1)
  const after = m.save()
  assert.deepEqual(after, other.save())
  assert.notEqual(after.rng, seed)
  assert.ok(after.history.some(f => f.kind === 'zoneShuffled' && f.zoneId === 'p1:deck'))
  assert.equal(after.zones['p1:deck']!.cardIds.length, 2)
  assert.equal(after.zones['p1:hand']!.cardIds.length, 1)
  assert.deepEqual(after.zones['p1:discard']!.cardIds, [])
})

test('В каталоге нет карт без реализуемого эффекта', () => {
  for (const card of Object.keys(cards)) {
    const m = scenario([card])
    const after = act(m, 'playCard')
    assert.deepEqual(after.players[0]!.played, [card])
    if (after.phase === 'choice') {
      assert.equal(act(fork(m), 'choose', 1).phase, 'action')
      assert.equal(act(m, 'choose').phase, 'action')
    }
  }
})
