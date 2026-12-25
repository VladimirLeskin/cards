import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Game, playerIdForSeat, type Action, type Match } from '@deckforge/engine'
import { parkConfig, type ParkState } from '../src/park.js'
import { type Hero, type ParkView } from '../src/park-model.js'

const game = new Game<ParkState>(parkConfig)
const first = playerIdForSeat(0), second = playerIdForSeat(1)
const team = ['rick', 'summer', 'beth', 'morty'] as const
const start = (seed: number, ...heroes: Hero[]) =>
  game.createMatch({ seed, players: heroes.map(heroId => ({ name: heroId, heroId })) })

function snapshot(match: Match<ParkState>): ParkState {
  return JSON.parse(JSON.stringify(match.save()))
}

function submit(match: Match<ParkState>, action: Action<ParkState>, player = first) {
  assert.deepEqual(match.submit(player, action), { ok: true })
  return match.getView(player)
}

test('В партии от одного до четырёх героев видны открытые карты и размеры закрытых колод', () => {
  for (let count = 1; count <= 4; count++) {
    const heroes = team.slice(0, count)
    const match = start(3, ...heroes)
    const view = match.getView(first)
    assert.deepEqual(view.players.map(p => p.heroId), heroes)
    assert.deepEqual(view.zones.remaining, { market: 6, parasites: 6, events: 11, locations: 1 })
    assert.equal(view.zones.market.filter(Boolean).length, 5)
    assert.equal(view.supply, 8)
    for (const player of view.players) {
      assert.equal(player.hand.length, 5)
      assert.equal(player.deckSize, 4)
      assert.equal('deck' in player, false)
      assert.equal(player.samplesHeld, 0)
      if (player.id !== first) assert.deepEqual(match.getAvailableActions(player.id), [])
    }
    const restored = game.restoreMatch(snapshot(match))
    assert.deepEqual(restored.getView(first), view)
    assert.deepEqual(restored.getAvailableActions(first), match.getAvailableActions(first))
  }
})

test('Некорректное место отклоняется до раздачи с указанием поля', () => {
  let calls = 0
  const checked = new Game<ParkState>({ ...parkConfig, setup(ctx) { calls++; return parkConfig.setup(ctx) } })
  assert.throws(() => checked.createMatch({ seed: 1, players: [{ name: 'A' }, { name: 'B', heroId: 'missing' as never }] }),
    { code: 'invalidOptions', path: ['players', 1, 'heroId'] })
  assert.throws(() => checked.createMatch({ seed: 1, players: [{ name: 'A', id: 'p2' } as { name: string }] }),
    { code: 'invalidOptions', path: ['players', 0, 'id'] })
  assert.throws(() => checked.createMatch({ seed: NaN, players: [{ name: 'A' }, { name: 'B' }] }),
    { code: 'invalidOptions', path: ['seed'] })
  assert.equal(calls, 0)
})

test('Один герой не может занимать два места ни при раздаче, ни при загрузке', () => {
  assert.throws(() => start(3, 'beth', 'beth'), { code: 'invalidOptions', path: ['players', 1, 'heroId'] })
  const saved = snapshot(start(3, 'rick', 'morty'))
  const heroByPlayer = { [first]: 'rick', [second]: 'rick' }
  assert.throws(() => game.restoreMatch({ ...saved, heroByPlayer }), { code: 'invalidSnapshot' })
})

test('Загрузка «Отказа системы» допускает перестановку полей JSON, но не команд очереди', () => {
  const match = start(1, 'rick', 'summer')
  const saved = snapshot(match)
  assert.equal(saved.pending?.kind, 'single')
  const reversed = JSON.stringify(saved, (_key, value: unknown) =>
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).reverse()) : value)
  const restored = game.restoreMatch(JSON.parse(reversed))
  assert.deepEqual(restored.getView(first), match.getView(first))
  assert.equal(restored.getView(second).decision?.status, 'waiting')
  const choices = restored.getAvailableActions(first)
  assert.equal(choices.length, 5)
  assert.ok(choices.every(action => action.kind === 'choose'))
  const view = submit(restored, choices[0]!)
  assert.equal(view.players[0]!.hand.length, 4)
  assert.equal(view.players[0]!.resources.health, 9)
  assert.equal(view.decision, null)
  assert.deepEqual(restored.submit(first, choices[0]!), { ok: false, code: 'invalidAction' })
  saved.queue.reverse()
  assert.throws(() => game.restoreMatch(saved), { code: 'invalidSnapshot' })
})

test('Морти независимо добирает героем и пушкой, а Бет лечится до атаки паразитов', () => {
  const match = start(6, 'morty', 'beth')
  const firstView = match.getView(first)
  assert.equal(firstView.players[1]!.resources.health, 9)
  assert.equal(submit(match, { kind: 'useHero' }).players[0]!.hand.length, 6)
  const after = submit(match, { kind: 'useGun' })
  assert.equal(after.players[0]!.hand.length, 7)
  assert.deepEqual(after.counters, { gunUsed: 1, heroUsed: 1 })
  for (const kind of ['useGun', 'useHero'] as const)
    assert.deepEqual(match.submit(first, { kind }), { ok: false, code: 'invalidAction' })
  const next = submit(match, { kind: 'endTurn' })
  assert.deepEqual(next.counters, { gunUsed: 0, heroUsed: 0 })
  const damage = next.zones.parasites.reduce((n, c) => n + game.cards[c.definitionId]!.data.attack!, 0)
  assert.equal(next.players[1]!.resources.health, 10 - damage)
  assert.equal(match.getAvailableActions(second).some(a => a.kind === 'useHero'), false)
})

test('Покупка пополняет рынок, а карта попадает в сброс и не срабатывает до розыгрыша', () => {
  const match = start(3, 'summer')
  const before = match.getView(first)
  const armor = before.zones.market[0]!
  assert.equal(armor.definitionId, 'ap-armor')
  const buy = { kind: 'buy', cardId: armor.id } as const
  assert.equal(match.submit(first, buy).ok, false)
  const vials = before.players[0]!.hand.filter(c => c.definitionId === 'ap-vial')
  for (const card of vials.slice(0, 2)) submit(match, { kind: 'playCard', cardId: card.id })
  const after = submit(match, buy)
  assert.deepEqual(after.players[0]!.discard, [armor])
  assert.deepEqual(after.players[0]!.resources, { health: 8, samples: 0, attack: 0, heal: 0 })
  assert.notEqual(after.zones.market[0]!.id, armor.id)
  assert.equal(after.zones.remaining.market, before.zones.remaining.market - 1)
  assert.equal(match.submit(first, buy).ok, false)
})

test('Победа над клещом даёт жетон, который после загрузки можно обменять на атаку', () => {
  const match = start(16, 'rick')
  const before = match.getView(first)
  const mite = before.zones.parasites[0]!
  assert.equal(mite.definitionId, 'ap-mite')
  for (const c of before.players[0]!.hand) submit(match, { kind: 'playCard', cardId: c.id })
  for (let n = 0; n < 4; n++) submit(match, { kind: 'attack', cardId: mite.id })
  const restored = game.restoreMatch(snapshot(match))
  const won = restored.getView(first)
  assert.notEqual(won.zones.parasites[0]!.id, mite.id)
  assert.equal(won.supply, 7)
  assert.equal(won.players[0]!.samplesHeld, 1)
  const spent = submit(restored, { kind: 'spendSample' })
  assert.equal(spent.supply, 8)
  assert.equal(spent.players[0]!.samplesHeld, 0)
  assert.deepEqual(spent.players[0]!.resources, { health: 8, attack: 1, samples: 1, heal: 0 })
  assert.equal(submit(restored, { kind: 'attack', cardId: won.zones.sector!.id }).zones.sector!.damage, 1)
})

function nextCommand(view: ParkView, actions: readonly Action<ParkState>[]) {
  // A deterministic team plays only from the public screen, with no access to the draw piles.
  for (const kind of ['choose', 'useHero', 'useGun', 'playCard', 'heal', 'attack', 'buy', 'endTurn']) {
    const command = actions.find(a => {
      if (a.kind !== kind) return false
      if (a.kind === 'attack') return a.cardId === view.zones.sector?.id
      if (a.kind !== 'buy') return true
      const offer = view.zones.market.find(c => c?.id === a.cardId)
      return offer && ['ap-laser', 'ap-gadget', 'ap-armor', 'ap-scalpel'].includes(offer.definitionId)
    })
    if (command) return command
  }
  assert.fail('В незаконченной партии отсутствует следующая команда')
}

test('Команда может победить после потери «Входа», а захват «Ядра» и оглушение всех завершают игру', () => {
  for (const [seed, count, reason] of [[10, 4, 'coreCleared'], [2, 3, 'locations-overrun'], [5, 3, 'all-stunned']] as const) {
    const match = start(seed, ...team.slice(0, count))
    let screen = match.getView(first)
    for (let n = 0; !screen.outcome && n < 250; n++) {
      const current = screen.turn.playerIds[0]!
      const command = nextCommand(match.getView(current), match.getAvailableActions(current))
      screen = submit(match, command, current)
    }
    assert.equal(screen.outcome?.reason, reason)
    if (reason === 'coreCleared') {
      assert.equal(screen.zones.lost[0]?.definitionId, 'ap-entrance')
      assert.equal(screen.zones.done[0]?.definitionId, 'ap-core')
      assert.equal(screen.outcome.kind, 'victory')
      assert.deepEqual(screen.outcome.winnerIds, screen.players.map(p => p.id))
    } else assert.equal(screen.outcome.kind, 'defeat')
    const restored = game.restoreMatch(snapshot(match))
    assert.deepEqual(restored.outcome, screen.outcome)
    for (const p of screen.players) assert.deepEqual(restored.getAvailableActions(p.id), [])
  }
})
