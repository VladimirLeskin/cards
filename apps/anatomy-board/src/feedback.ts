import { reactions, tiles } from './catalog.js'
import type { View } from './game.js'
import { placementPoints, tileAt } from './geometry.js'

type Move = Omit<View['moves'][number], 'action'>
type Feedback = { title: string; detail: string; cells: string[]; seats: number[] }

const effects: Record<string, string> = {
  heart: 'Осталось по два хода', slow: '−1 шаг', blur: '−1 к дальности', luck: '+1 кубик, максимум 3',
  migraine: 'Дополнительный ход', sneeze: 'Сосед справа · 3 шага', gas: 'Шаг от входа',
  diarrhea: 'Сдвиг крайнего квадрата', loose: 'Сдвиг квадрата с одним соседом', flee: 'Болезни движутся на шаг',
  gonorrhea: 'Обмен по кругу', hepatitis: 'Можно убрать другую болезнь',
  ecoli: 'На этой клетке −1 шаг', tuberculosis: 'У всех −1 к дальности',
}
const squares = (n: number) => n + (n === 1 ? ' квадрат' : n < 5 ? ' квадрата' : ' квадратов')
const signed = (n: number) => (n > 0 ? '+' : '−') + Math.abs(n)

export function activeEffects(v: View, seat: number) {
  const pos = v.players[seat]!.pos
  if (!pos) return []
  return [...v.effects.filter(e => e.seat === seat),
    ...v.diseases.filter(d => d.id === 'tuberculosis' || d.pos === pos)]
}

export function affectedSeats(v: View, id: string) {
  const effect = reactions[id]!.effect
  const all = ['sneeze','gas','heart','tuberculosis','gonorrhea'].includes(effect)
  return v.players.flatMap((p, i) => p.pos && (all || i === v.active ||
    (effect === 'ecoli' && p.pos === v.players[v.active]!.pos)) ? [i] : [])
}

type StackStep = { kind: 'draw'; tile: string } | { kind: 'track'; cell: string } | { kind: 'recycle' }

// Read the same viewer’s event stream on both sides of the command. An exchange
// can leave the hand size unchanged, and a spent focus can be drawn right back.
export function visibleChanges(before: View, after: View) {
  const hand = before.viewerId + ':hand'
  const points = new Map<string, number>(), stack: StackStep[] = []
  let discarded = before.discarded > 0, reaction = false
  let built: { tile: string; cell: string } | undefined
  let destination: 'discard' | 'deck' | undefined
  for (const e of after.history.slice(before.history.length)) {
    if (e.kind === 'resourceChanged' && e.resourceId === 'points') {
      points.set(e.playerId, (points.get(e.playerId) ?? 0) + e.after - e.before)
    } else if (e.kind === 'tileBuilt') {
      built = e
    } else if (e.kind === 'deckRecycled' && discarded) {
      stack.push({ kind: 'recycle' })
    } else if (e.kind === 'cardDrawn' || e.kind === 'cardMoved') {
      if (e.fromZoneId === 'deck' && e.toZoneId === hand && e.tile) stack.push({ kind: 'draw', tile: e.tile })
      if (e.fromZoneId === 'deck' && e.toZoneId === 'board' && e.cell) stack.push({ kind: 'track', cell: e.cell })
      if (e.fromZoneId === 'reactions' && e.toZoneId === 'reaction') reaction = true
      if (e.fromZoneId === hand) {
        if (e.toZoneId === 'discard') discarded = true
        if (e.toZoneId === 'deck' || e.toZoneId === 'discard') destination = e.toZoneId
      }
    }
  }
  return { points, stack, reaction, built, destination }
}

// The notice can outlive the private view. Only public actions (build and reveal)
// may name a card from the hand. Labels, prompts and logs are private.
export function feedback(before: View, move: Move, after: View): Feedback {
  const { active, players, board } = before
  const actor = players[active]!, changes = visibleChanges(before, after)
  const name = (seat: number) => players[seat]!.hero === 'bloom' ? 'Блум' : players[seat]!.name
  const place = (cell: string) => tileAt(board, cell)?.name ?? 'Квадрат'
  const cells = new Set<string>(), seats = new Set([active])
  const mark = (...positions: (string | null | undefined)[]) => {
    for (const pos of positions) if (pos) cells.add(pos)
  }
  const has = (v: View, kind: string) => v.moves.some(m => m.kind === kind)
  const notes: string[] = []
  let title = ''
  const points = changes.points.get(actor.id) ?? 0
  let drawn = changes.stack.filter(step => step.kind === 'draw').length
  const { kind, cell, disease } = move
  const illness = disease && reactions[disease]!.name
  switch (kind) {
    case 'stay':
      title = name(active) + ' остаётся на месте'
      mark(actor.pos)
      break
    case 'step':
    case 'walk': {
      // The final step can send disconnected heroes back to the entrance.
      // Determine the right-hand neighbor before any such relocation.
      let seat = active
      if (before.exactSteps) {
        do { seat = (seat + players.length - 1) % players.length } while (seat !== active && !players[seat]!.pos)
      }
      seats.add(seat)
      mark(players[seat]!.pos, cell)
      title = name(seat) + ' → ' + place(cell!)
      if (kind === 'step') notes.push(before.exactSteps ? 'Чихание · 3 шага' :
        has(before, 'skip') ? 'Бонусный шаг' : 'Метеоризм · шаг от входа')
      break
    }
    case 'shift':
    case 'slide':
      mark(move.from, cell)
      title = 'Сдвиг · ' + place(move.from!)
      break
    case 'diseases':
      title = 'Болезни приходят в движение'
      for (const d of before.diseases) mark(d.pos)
      break
    case 'push':
      mark(before.diseases.find(d => d.id === disease)?.pos, cell)
      title = illness + ' → ' + place(cell!)
      break
    case 'build': {
      const tile = tiles[move.tile!]!
      mark(actor.pos, cell)
      title = 'Постройка · ' + tile.name
      const focus = move.focus && tiles[move.focus]!.reward
      const base = placementPoints(board, cell!, tile.id)
      if (base > tile.points) notes.push('За соседство +' + (base - tile.points))
      if (focus) notes.push(focus === 'points' ? 'Фокус-группа +2' : 'Фокус-группа')
      if (points > base + (focus === 'points' ? 2 : 0)) notes.push(name(active) + ' +1')
      if (after.board[cell!]?.owner === active) notes.push('Маркер установлен')
      if (has(after, 'direction')) notes.push('Выберите путь')
      break
    }
    case 'marker':
      mark(cell, before.markerTo)
      title = 'Перенос маркера'
      notes.push(place(cell!) + ' → ' + place(before.markerTo!))
      break
    case 'direction': {
      const track = changes.stack.flatMap(step => step.kind === 'track' ? [step.cell] : [])
      mark(before.trackFrom, ...track)
      title = 'Путь проложен'
      notes.push(place(before.trackFrom!) + ' · ' + squares(track.length))
      break
    }
    case 'wash': {
      mark(before.washFrom, cell)
      title = 'Дамба смывает «' + place(cell!) + '»'
      if (before.diseases.some(d => d.pos === cell)) notes.push('Без награды за болезни')
      break
    }
    case 'reveal':
      mark(actor.pos)
      title = 'Показано · ' + tiles[move.tile!]!.name
      break
    case 'shoot':
    case 'kill': {
      mark(actor.pos, cell)
      const hit = kind === 'kill' || after.roll.includes(6)
      title = (kind === 'kill' ? 'Болезнь уничтожена · ' : hit ? 'Попадание · ' : 'Промах · ') + illness
      if (kind === 'shoot') notes.push('Бросок ' + after.roll.join(', '))
      if (hit && points > reactions[disease!]!.points) notes.push('Пончо +1')
      if (has(after, 'push')) notes.push('Можно оттолкнуть болезнь')
      break
    }
    case 'skip':
      if (has(before, 'push')) {
        const id = before.moves.find(m => m.kind === 'push')!.disease
        mark(before.diseases.find(d => d.id === id)?.pos)
        title = 'Болезнь остаётся на месте'
      } else {
        mark(actor.pos)
        title = has(before, 'step') ? 'Блум остаётся на месте' :
          has(before, 'kill') ? 'Без дополнительной атаки' : 'Показ завершён'
      }
      break
    case 'draw':
    case 'drawExtra':
      title = name(active) + ' берёт ' + squares(drawn)
      drawn = 0
      if (has(after, 'return')) notes.push('Один квадрат нужно вернуть под стопку')
      break
    case 'return':
      title = 'Квадрат возвращён под стопку'
      break
    case 'discard':
      title = 'Квадрат отправлен в сброс'
      notes.push(before.phase === 'start' ? 'Болезнь на клетке' : 'Лимит руки · 5 квадратов')
      if (before.phase === 'start') mark(actor.pos)
      break
    case 'passTile':
      title = 'Передача квадрата'
      if (before.transferTo !== undefined) {
        seats.add(before.transferTo)
        notes.push(name(active) + ' → ' + name(before.transferTo))
      }
      break
    case 'exit':
      mark(actor.pos)
      title = name(active) + ' покидает парк'
      notes.push(before.advanced ? 'План засчитывается даже при инфаркте' : '+3 ПО в конце партии')
      break
    case 'power':
      mark(actor.pos)
      title = name(active) + (after.usePower ? ' включает бонус' : ' отключает бонус')
      if (actor.hero === 'annie') notes.push('Шаги ' + after.stats.move + ' · кубики ' + after.stats.dice + ' · дальность ' + after.stats.range)
      break
    case 'accept':
    case 'decline': {
      mark(actor.pos)
      if (!before.reaction) {
        title = 'Фокус-группа'
        if (kind === 'accept' && !after.markerTo) notes.push('Маркер на клетке «' + place(actor.pos!) + '»')
        break
      }
      const card = reactions[before.reaction]!
      for (const seat of affectedSeats(before, card.id)) seats.add(seat)
      if (card.effect === 'flee') for (const d of before.diseases) mark(d.pos)
      if (['loose', 'diarrhea'].includes(card.effect)) for (const m of after.moves) mark(m.from)
      title = (card.kind === 'disease' ? 'Болезнь · ' : 'Реакция · ') + card.name
      if (kind === 'decline') notes.push('Не получилось')
      if (card.kind === 'disease') notes.push(place(actor.pos!))
      const effect = effects[card.effect]
      const noChoice = after.phase !== 'choice' && ['sneeze', 'gas', 'diarrhea', 'loose', 'flee'].includes(card.effect)
      if (noChoice) notes.push('Нет доступных перемещений')
      else if (effect && (!['hepatitis', 'gonorrhea'].includes(card.effect) || after.phase === 'choice')) notes.push(effect)
      if (!points && (kind === 'decline' || ['lose', 'fever'].includes(card.effect))) notes.push('Нет ПО для штрафа')
      break
    }
  }

  if (points) notes.unshift(signed(points) + ' ПО')
  if (drawn > 0) notes.push('+' + squares(drawn))
  if (changes.stack.some(step => step.kind === 'recycle')) notes.push('Сброс перемешан в новую стопку')
  if (after.markerTo) notes.push('Выберите маркер для переноса')
  if (after.result?.reason === 'secondHeart') notes.push('Второй инфаркт')
  else if (changes.reaction) notes.push('Реакция организма')
  if (kind === 'marker' || kind === 'accept' || kind === 'wash') {
    for (const pos of cells) {
      const previous = board[pos]?.owner
      if (previous !== undefined && after.board[pos]?.owner !== previous) seats.add(previous)
    }
  }
  for (const [i, p] of players.entries()) {
    const next = after.players[i]!
    if (p.pos !== next.pos) mark(p.pos, next.pos)
    const delta = changes.points.get(p.id) ?? 0
    if (i !== active && delta) notes.push(name(i) + ' ' + signed(delta) + ' ПО')
    if (p.pos !== next.pos || delta) seats.add(i)
  }
  return { title, detail: notes.join(' · '), cells: [...cells], seats: [...seats] }
}
