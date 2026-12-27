import { test } from 'node:test'
import assert from 'node:assert/strict'
import { available, phase, play, prepare, type Battle, type Move } from '../src/rules.js'
import { cards, darkDeck, heroes, marketDeck, villainDeck } from '../src/catalog.js'

function move(s: Battle, kind: Move['kind'], index?: number) {
  const choice = available(s).find(m => m.kind === kind && (index === undefined || m.index === index))
  assert.ok(choice, 'Ход недоступен · ' + kind)
  return play(s, choice)
}
function scenario(hand: string[] = []) {
  const s = prepare(['harry', 'ron'], 0, 0)
  s.players[0]!.hand = hand
  s.villain = 'draco'
  s.villains = ['crabbe', 'quirrell']
  s.step = 'action'
  return s
}
function event(id: string, hand: string[], health: number, villain = 'draco') {
  const s = scenario(hand)
  s.step = 'dark'
  s.events = [id]
  s.players[0]!.health = health
  s.villain = villain
  return s
}

test('Первая часть · стартовые колоды, один злодей, шесть мест и варианты сложности', () => {
  for (const difficulty of [0, 1, 2, 3]) {
    const s = prepare(['neville', 'ron', 'harry', 'hermione'], difficulty, 47)
    assert.equal(s.influence, difficulty === 3 ? 1 : difficulty)
    assert.equal(s.location, 0)
    assert.equal(s.owner, 0)
    assert.equal(s.market.length, 6)
    assert.equal(s.stock.length, 24)
    assert.deepEqual([...s.market, ...s.stock].sort(), [...marketDeck].sort())
    assert.equal(s.events.length, 10)
    assert.deepEqual(s.events.sort(), [...darkDeck].sort())
    assert.deepEqual([s.villain, ...s.villains].sort(), [...villainDeck].sort())
    for (const player of s.players) {
      assert.equal(player.health, 10)
      assert.equal(player.hand.length, 5)
      assert.deepEqual([...player.hand, ...player.deck].sort(), [...heroes[player.hero].deck].sort())
    }
    assert.deepEqual(available(s).map(m => m.kind), ['dark'])
  }
})

test('Урон от события и способности различается, мантия защищает только в руке', () => {
  const s = event('name', ['cloak'], 10)
  const first = move(s, 'dark')
  assert.equal(first.influence, 1)
  assert.equal(first.players[0]!.health, 9)
  assert.equal(move(first, 'villain').players[0]!.health, 9)
  assert.equal(s.influence, 0)
  const other = move(event('expulso', [], 10, 'quirrell'), 'dark')
  assert.equal(other.players[0]!.health, 8)
  assert.equal(move(other, 'villain').players[0]!.health, 7)
  const over = event('name', [], 10)
  over.influence = 4
  assert.equal(move(over, 'dark').players[0]!.health, 10)
})

test('Флиппендо и Крэбб с Гойлом применяются последовательно, при потере сознания сброс не повторяет удар', () => {
  const s = event('flipendo', ['alohomora', 'remembrall', 'shears', 'alohomora', 'alohomora'], 2, 'crabbe')
  s.players[0]!.attack = 3
  s.players[0]!.seals = 2
  const first = move(s, 'dark')
  assert.equal(first.players[0]!.health, 1)
  assert.equal(phase(first), 'discard')
  const stunned = move(first, 'discard', 0)
  assert.equal(stunned.players[0]!.health, 0)
  assert.equal(stunned.players[0]!.seals, 0)
  assert.equal(stunned.players[0]!.attack, 0)
  assert.equal(stunned.influence, 0)
  const bonus = move(stunned, 'discard', 0)
  assert.equal(bonus.players[0]!.seals, 2)
  assert.equal(phase(bonus), 'discard')
  const next = move(bonus, 'discard', 1)
  assert.equal(next.influence, 1)
  assert.equal(next.players[0]!.hand.length, 2)
  assert.equal(phase(next), 'villain')
  const recovered = move(move(next, 'villain'), 'play', 0)
  assert.equal(recovered.players[0]!.health, 0)
  assert.equal(recovered.players[0]!.attack, 1)
  const end = move(recovered, 'end')
  assert.equal(end.players[0]!.health, 10)
  assert.equal(end.players[0]!.hand.length, 5)
  assert.equal(end.players[0]!.attack, 0)
})

test('При потере сознания на пяти картах сброс округляется вниз, затем завершается прерванное событие', () => {
  let s = move(event('flipendo', Array(5).fill('alohomora'), 1), 'dark')
  s = move(move(s, 'discard', 0), 'discard', 0)
  assert.equal(s.influence, 1)
  assert.equal(phase(s), 'discard')
  assert.equal(move(s, 'discard', 0).players[0]!.hand.length, 2)
  const empty = move(event('expulso', [], 1), 'dark')
  assert.equal(phase(empty), 'villain')
  assert.equal(empty.influence, 1)
})

test('Влияние проверяется при завершении хода, победа над Драко может спасти последнюю локацию', () => {
  const s = scenario(['bolt'])
  s.location = 1
  s.influence = 4
  s.damage = 5
  assert.equal(move(s, 'end').result, 'defeat')
  const saved = move(move(s, 'play', 0), 'attack')
  assert.equal(saved.influence, 3)
  assert.equal(saved.villain, null)
  assert.equal(saved.players[0]!.seals, 1)
  assert.equal(saved.result, null)
  const next = move(saved, 'end')
  assert.equal(next.villain, 'quirrell')
  assert.equal(next.damage, 0)
  assert.equal(next.location, 1)
  assert.equal(next.result, null)
  const last = structuredClone(s)
  last.villains = []
  assert.equal(move(move(last, 'play', 0), 'attack').result, 'victory')
})

test('При захвате первой локации переносятся только стартовое влияние варианта 3 и урон злодея', () => {
  for (const difficulty of [0, 1, 2, 3]) {
    const s = scenario()
    s.difficulty = difficulty
    s.damage = 2
    s.influence = 4
    const next = move(s, 'end')
    assert.equal(next.influence, difficulty === 3 ? 1 : 0)
    assert.equal(next.location, 1)
    assert.equal(next.damage, 2)
    assert.equal(next.players[1]!.health, 10)
  }
})

test('Рынок пополняется при завершении хода. Пустая общая колода не заканчивает игру', () => {
  const s = scenario(['alohomora'])
  s.market = ['quidditch', 'reparo', null, null, null, null]
  s.stock = ['snitch']
  s.players[0]!.seals = 6
  const two = move(move(s, 'buy', 0), 'buy', 1)
  assert.deepEqual(two.players[0]!.discard, ['quidditch', 'reparo'])
  assert.deepEqual(two.players[0]!.hand, ['alohomora'])
  assert.equal(two.players[0]!.seals, 0)
  assert.ok(two.market.every(c => c === null))
  const next = move(two, 'end')
  assert.deepEqual(next.market, ['snitch', null, null, null, null, null])
  assert.equal(next.result, null)
  assert.deepEqual(next.players[0]!.discard, ['quidditch', 'reparo', 'alohomora'])
  assert.equal(next.players[0]!.deck.length, 0)
})

test('Шляпа даёт выбор только для союзников, верх колоды позволяет получить покупку в этот же ход', () => {
  const s = scenario(['hat', 'lumos'])
  s.market = ['hagrid', 'quidditch', null, null, null, null]
  s.players[0]!.seals = 5
  const pending = move(move(s, 'play', 0), 'buy', 0)
  assert.deepEqual(available(pending).map(m => m.kind), ['choice', 'choice'])
  const top = move(pending, 'choice', 0)
  assert.equal(top.players[0]!.deck.at(-1), 'hagrid')
  const discarded = move(pending, 'choice', 1)
  assert.deepEqual(discarded.players[0]!.discard, ['hagrid'])
  const item = move(top, 'buy', 1)
  assert.equal(phase(item), 'action')
  const drawn = move(item, 'play', 0)
  assert.deepEqual(drawn.players[0]!.hand, ['hagrid'])
  assert.equal(drawn.players[1]!.hand.length, 6)
})

test('Награды выдаются немедленно, чужие жетоны сохраняются до собственного хода', () => {
  const s = scenario(['dumbledore'])
  s.villain = 'quirrell'
  s.damage = 5
  s.players[0]!.health = 9
  s.players[1]!.health = 5
  const reward = move(move(s, 'play', 0), 'attack')
  assert.deepEqual(reward.players.map(p => p.health), [10, 7])
  assert.deepEqual(reward.players.map(p => p.seals), [2, 2])
  const next = move(reward, 'end')
  assert.deepEqual(next.players.map(p => p.seals), [0, 2])
  assert.deepEqual(next.players.map(p => p.attack), [0, 1])
  assert.equal(next.players[1]!.hand.length, 6)
  assert.equal(next.owner, 1)
  assert.equal(next.turn, 2)
})

test('Пустые колоды событий и героя перемешиваются только по запросу новой карты', () => {
  const s = event('expulso', ['reparo'], 10)
  s.players[0]!.deck = []
  s.players[0]!.discard = ['rook']
  const choice = move(move(move(s, 'dark'), 'villain'), 'play', 0)
  assert.deepEqual(choice.events, [])
  assert.deepEqual(move(choice, 'choice', 1).players[0]!.hand, ['rook'])
  assert.equal(move(choice, 'choice', 0).players[0]!.seals, 2)
  const next = move(move(choice, 'choice', 0), 'end')
  assert.equal(next.events.length, 0)
  assert.deepEqual(next.eventDiscard, ['expulso'])
  assert.equal(move(next, 'dark').event, 'expulso')
})

test('В каталоге нет карт без реализуемого эффекта', () => {
  for (const card of Object.keys(cards)) {
    const before = scenario([card])
    const after = move(before, 'play', 0)
    assert.deepEqual(after.players[0]!.played, [card])
    if (phase(after) === 'choice') {
      assert.equal(phase(move(after, 'choice', 1)), 'action')
      assert.equal(phase(move(after, 'choice', 0)), 'action')
    }
  }
})
