import { cards, darkArts, darkDeck, heroes, locations, marketDeck, villains, villainDeck, type HeroId } from './catalog.js'

type Player = {
  hero: HeroId
  health: number
  attack: number
  seals: number
  deck: string[]
  hand: string[]
  played: string[]
  discard: string[]
}
type Pending =
  | { kind: 'discard'; count: number; reason: 'flipendo' | 'stun' }
  | { kind: 'influence' }
  | { kind: 'effect' | 'place'; card: string }
export type Battle = {
  rng: number
  revision: number
  difficulty: number
  players: Player[]
  owner: number
  turn: number
  step: 'dark' | 'villain' | 'action'
  pending: Pending[]
  location: number
  influence: number
  villain: string | null
  damage: number
  villains: string[]
  defeated: string[]
  event: string | null
  events: string[]
  eventDiscard: string[]
  market: (string | null)[]
  stock: string[]
  result: 'victory' | 'defeat' | null
  log: string[]
}
type Option = {
  kind: 'dark' | 'villain' | 'play' | 'buy' | 'attack' | 'end' | 'discard' | 'choice'
  label: string
  card?: string
  index?: number
}
export type Move = Option & { id: string }

function shuffled(s: { rng: number }, ids: readonly string[]) {
  const result = [...ids]
  for (let i = result.length - 1; i > 0; i--) {
    s.rng = (Math.imul(1664525, s.rng) + 1013904223) >>> 0
    const j = Math.floor((s.rng / 0x100000000) * (i + 1))
    ;[result[i], result[j]] = [result[j]!, result[i]!]
  }
  return result
}

const current = (s: Battle) => s.players[s.owner]!
const name = (p: Player) => heroes[p.hero].name
const location = (s: Battle) => locations[s.location]!
const enemy = (s: Battle) => villains[s.villain!]!

// A shuffled discard becomes a deck only when a specific draw requires it.
function draw(s: Battle, p: Player, count = 1) {
  for (let i = 0; i < count; i++) {
    if (!p.deck.length && p.discard.length) {
      p.deck = shuffled(s, p.discard)
      p.discard = []
      s.log.push(name(p) + ' перемешивает сброс')
    }
    const card = p.deck.pop()
    if (!card) break
    p.hand.push(card)
  }
}
function refill(s: Battle) {
  for (const [i, id] of s.market.entries()) {
    if (!id && s.stock.length) s.market[i] = s.stock.pop()!
  }
}
function begin(s: Battle) {
  s.step = 'dark'
  s.event = null
  s.log.push('Ход ' + s.turn + ' · ' + name(current(s)))
}

export function prepare(ids: readonly HeroId[], difficulty: number, seed: number): Battle {
  if (ids.length < 2 || ids.length > 4 || new Set(ids).size !== ids.length ||
    !ids.every(id => Object.hasOwn(heroes, id)) || ![0, 1, 2, 3].includes(difficulty) ||
    !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw Error('Некорректная подготовка партии')
  const random = { rng: seed }
  const players = ids.map(hero => ({
    hero, health: 10, attack: 0, seals: 0,
    deck: shuffled(random, heroes[hero].deck), hand: [], discard: [], played: [],
  }))
  const events = shuffled(random, darkDeck), opponents = shuffled(random, villainDeck)
  const stock = shuffled(random, marketDeck)
  const s: Battle = {
    rng: random.rng, revision: 0, players, difficulty, owner: 0, turn: 1, step: 'dark', pending: [],
    location: 0, influence: difficulty === 3 ? 1 : difficulty,
    villain: opponents.pop()!, villains: opponents, damage: 0, defeated: [],
    event: null, events, eventDiscard: [], market: Array(6).fill(null), stock, result: null, log: [],
  }
  for (const player of players) draw(s, player, 5)
  refill(s)
  begin(s)
  return s
}

function heal(p: Player, amount: number) {
  if (p.health) p.health = Math.min(10, p.health + amount)
}
function hurt(s: Battle, amount: number, source: string) {
  const p = current(s)
  if (!p.health) return
  const guarded = amount > 1 && p.hand.includes('cloak')
  const loss = Math.min(p.health, guarded ? 1 : amount)
  p.health -= loss
  s.log.push(source + ' · ' + name(p) + ' −' + loss + ' здоровья' + (guarded ? ' · защита мантии' : ''))
  if (p.health) return
  p.attack = p.seals = 0
  s.log.push(name(p) + ' теряет сознание и все жетоны')
  // Finish the stun before resuming the interrupted event. In particular,
  // Flipendo can still require a discard after the stun's own discards.
  s.pending.unshift({ kind: 'discard', reason: 'stun', count: Math.floor(p.hand.length / 2) }, { kind: 'influence' })
}
function addInfluence(s: Battle) {
  const place = location(s)
  if (s.influence >= place.limit) {
    s.log.push('На локации уже нет места для нового жетона влияния')
    return
  }
  s.influence++
  s.log.push(place.name + ' · +1 влияние злодеев')
  if (s.villain === 'draco') hurt(s, 2, enemy(s).name)
}

function dark(s: Battle) {
  if (!s.events.length) {
    s.events = shuffled(s, s.eventDiscard)
    s.eventDiscard = []
    s.log.push('События тёмных искусств перемешаны')
  }
  const id = s.events.pop()!
  s.event = id
  s.eventDiscard.push(id)
  const event = darkArts[id]!
  s.log.push('Тёмные искусства · ' + event.name)
  s.step = 'villain'
  switch (event.effect) {
    case 'name': addInfluence(s); break
    case 'expulso': hurt(s, 2, event.name); break
    case 'flipendo':
      s.pending.push({ kind: 'discard', reason: 'flipendo', count: 1 })
      hurt(s, 1, event.name)
      break
    default: throw Error('Неизвестное событие')
  }
}
function villain(s: Battle) {
  const v = enemy(s)
  s.step = 'action'
  // Malfoy and Crabbe & Goyle react at the point of the triggering event.
  if (v.effect === 'quirrell') hurt(s, 1, v.name)
  else s.log.push(v.name + ' · постоянная способность, дополнительного удара нет')
}

function discard(s: Battle, index: number) {
  const p = current(s), task = s.pending[0]!
  if (task.kind !== 'discard') throw Error('Сброс недоступен')
  const card = p.hand.splice(index, 1)[0]!
  p.discard.push(card)
  s.log.push(name(p) + ' сбрасывает «' + cards[card]!.name + '»')
  task.count--
  if (card === 'remembrall') {
    p.seals += 2
    s.log.push('Напоминалка · +2 печати за сброс')
  }
  if (task.reason === 'flipendo' && s.villain === 'crabbe') hurt(s, 1, enemy(s).name)
}

function use(s: Battle, index: number) {
  const p = current(s)
  const card = p.hand.splice(index, 1)[0]!
  p.played.push(card)
  const def = cards[card]!
  s.log.push(name(p) + ' · ' + def.name)
  switch (def.effect) {
    case 'alohomora': case 'remembrall': case 'cloak': p.seals++; break
    case 'bolt':
      p.attack++
      if (!s.villain) p.seals++
      break
    case 'rook': case 'quill': p.attack++; p.seals++; break
    case 'whistle': p.seals++; heal(p, 1); break
    case 'notes': p.seals++; draw(s, p); break
    case 'shears': case 'quidditch': p.attack++; heal(p, 1); break
    case 'hedwig': case 'sparrow': case 'owl': case 'robin': case 'reparo':
      s.pending.push({ kind: 'effect', card })
      break
    case 'dumbledore':
      for (const target of s.players) {
        target.attack++
        target.seals++
        heal(target, 1)
        draw(s, target)
      }
      break
    case 'hagrid':
      p.attack++
      for (const target of s.players) heal(target, 1)
      break
    case 'hat': p.seals += 2; break
    case 'lumos': for (const target of s.players) draw(s, target); break
    case 'snitch': p.seals += 2; draw(s, p); break
    case 'counter': p.attack += 2; break
    default: throw Error('Неизвестная карта')
  }
}
function buy(s: Battle, index: number) {
  const p = current(s), card = s.market[index]!, def = cards[card]!
  p.seals -= def.cost
  s.market[index] = null
  s.log.push(name(p) + ' приобретает «' + def.name + '» за ' + def.cost)
  if (def.kind === 'ally' && p.played.includes('hat')) s.pending.push({ kind: 'place', card })
  else p.discard.push(card)
}

function resolveChoice(s: Battle, option: Option) {
  const p = current(s), task = s.pending.shift()!
  if (task.kind !== 'effect' && task.kind !== 'place') throw Error('Нет выбора эффекта')
  s.log.push(cards[task.card]!.name + ' · ' + option.label)
  if (task.kind === 'place') {
    if (option.index === 0) p.deck.push(task.card)
    else p.discard.push(task.card)
  } else if (task.card === 'reparo') {
    if (option.index === 0) p.seals += 2
    else draw(s, p)
  } else {
    if (option.index === 0) p.attack++
    else heal(p, 2)
  }
}

function attack(s: Battle) {
  const p = current(s), v = enemy(s)
  p.attack--
  s.damage++
  s.log.push(name(p) + ' атакует · ' + v.name + ' ' + s.damage + '/' + v.health)
  if (s.damage < v.health) return
  s.defeated.push(v.id)
  s.villain = null
  s.damage = 0
  s.log.push('Победа над злодеем · ' + v.name + '. ' + v.reward)
  switch (v.effect) {
    case 'draco': s.influence = Math.max(0, s.influence - 1); break
    case 'quirrell':
      for (const wizard of s.players) { wizard.seals++; heal(wizard, 1) }
      break
    case 'crabbe': for (const wizard of s.players) draw(s, wizard); break
  }
  if (p.played.includes('bolt')) {
    p.seals++
    s.log.push('Молния · +1 печать за победу')
  }
  if (!s.villains.length) {
    s.result = 'victory'
    s.log.push('Все злодеи побеждены. Хогвартс спасён!')
  }
}
function finishTurn(s: Battle) {
  if (s.influence >= location(s).limit) {
    s.log.push('Злодеи захватили локацию «' + location(s).name + '»')
    if (s.location + 1 === locations.length) {
      s.result = 'defeat'
      return
    }
    s.location++
    s.influence = s.difficulty === 3 ? 1 : 0
    s.log.push('Новая локация · ' + location(s).name)
  }
  if (!s.villain) {
    s.villain = s.villains.pop()!
    s.log.push('Новый злодей · ' + enemy(s).name)
  }
  refill(s)
  const p = current(s)
  // Ordinary cleanup never triggers discard bonuses. Other seats keep
  // both the tokens and extra cards granted by the active wizard.
  p.discard.push(...p.played, ...p.hand)
  p.played = []
  p.hand = []
  p.attack = p.seals = 0
  draw(s, p, 5)
  for (const wizard of s.players) {
    if (!wizard.health) {
      wizard.health = 10
      s.log.push(name(wizard) + ' приходит в сознание · 10 здоровья')
    }
  }
  s.owner = (s.owner + 1) % s.players.length
  s.turn++
  begin(s)
}

export function phase(s: Battle) {
  if (s.result) return 'finished'
  const first = s.pending[0]
  return first ? (first.kind === 'discard' ? 'discard' : 'choice') : s.step
}
export function prompt(s: Battle) {
  if (s.result) return s.result === 'victory' ? 'Все злодеи побеждены!' : 'Злодеи захватили обе локации.'
  const task = s.pending[0]
  if (task?.kind === 'discard') return (task.reason === 'stun' ? 'Потеря сознания' : 'Флиппендо!') +
    ' · выберите карту для сброса. Осталось сбросить ' + task.count + '.'
  if (task?.kind === 'place') return 'Распределяющая шляпа · куда положить карту «' + cards[task.card]!.name + '»?'
  if (task?.kind === 'effect') return cards[task.card]!.name + ' · выберите эффект.'
  if (s.step === 'dark') return 'Откройте событие тёмных искусств.'
  if (s.step === 'villain') return enemy(s).text
  return 'Разыгрывайте карты, атакуйте злодея и покупайте карты за печати.'
}

function options(s: Battle): Option[] {
  if (s.result) return []
  const p = current(s), task = s.pending[0]
  if (task?.kind === 'discard') return p.hand.map((card, index) =>
    ({ kind: 'discard', label: 'Сбросить · ' + cards[card]!.name, card, index }))
  if (task?.kind === 'effect' || task?.kind === 'place') {
    const labels = task.kind === 'place' ? ['На верх колоды', 'В сброс'] :
      task.card === 'reparo' ? ['+2 печати', 'Взять карту'] : ['+1 атака', '+2 здоровья']
    return labels.map((label, index) => ({ kind: 'choice', card: task.card, index, label }))
  }
  if (s.step === 'dark') return [{ kind: 'dark', label: 'Открыть событие' }]
  if (s.step === 'villain') return [{ kind: 'villain',
    label: s.villain === 'quirrell' ? 'Применить способность' : 'К действиям волшебника' }]
  const moves: Option[] = p.hand.map((card, index) => ({ kind: 'play', card, index, label: cards[card]!.name }))
  if (s.villain && p.attack) moves.push({ kind: 'attack', label: 'Атаковать · 1' })
  for (const [index, card] of s.market.entries()) {
    if (card && cards[card]!.cost <= p.seals) moves.push({ kind: 'buy', card, index, label: 'Купить · ' + cards[card]!.name })
  }
  moves.push({ kind: 'end', label: 'Завершить ход' })
  return moves
}

// Revision is part of every move id, so stale clicks cannot play a second copy.
export function available(s: Battle): Move[] {
  return options(s).map((move, index) => ({ ...move, id: 'm' + s.revision + '-' + index }))
}

export function play(before: Battle, move: Move): Battle {
  const s = structuredClone(before)
  s.revision++
  switch (move.kind) {
    case 'dark': dark(s); break
    case 'villain': villain(s); break
    case 'discard': discard(s, move.index!); break
    case 'play': use(s, move.index!); break
    case 'buy': buy(s, move.index!); break
    case 'choice': resolveChoice(s, move); break
    case 'attack': attack(s); break
    case 'end': finishTurn(s); break
  }
  while (s.pending.length) {
    const next = s.pending[0]!
    if (next.kind === 'discard' && (!next.count || !current(s).hand.length)) s.pending.shift()
    else if (next.kind === 'influence') {
      s.pending.shift()
      addInfluence(s)
    } else break
  }
  return s
}
