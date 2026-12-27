import { button } from './screens.js'
import { lesson, lessonMove, startLesson } from './tutorial.js'
import type { BoardMatch, View } from './game.js'
import type { Selection } from './table.js'

export function lessonAt(index: number) {
  const match = startLesson()
  for (let i = 0; i < index; i++) {
    const id = match.save().turn.playerIds[0]!
    const move = lessonMove(match.getView(id), i)
    if (!match.submit(id, { kind: 'move', id: move.id }).ok) throw Error('Ошибка учебного хода')
  }
  return match
}

export type Practice = { index: number; original: BoardMatch | undefined }

export function coach(v: View, index: number, selection: Selection) {
  const step = lesson[index]!
  const move = lessonMove(v, index)
  const placing = move.kind === 'build' && selection.tile === move.tile
  const hint = placing ? 'Теперь нажмите на выделенную клетку. ' +
    (move.tile === 'diving' ? 'Аттракцион отправится с руки на поле, а очки — к Морти.' : 'Герои смогут выйти через этот квадрат.') : step.text
  const target = move.tile && !placing ? `[data-tile="${move.tile}"]` :
    move.cell && move.kind !== 'shoot' ? `[data-cell="${move.cell}"]` : `[data-move="${move.id}"]`
  const html = `<section class="coach" aria-live="polite">
    <div><b>Обучение · ${index + 1} из ${lesson.length}</b>
      ${index || placing ? button('previous','Назад','back') : ''}</div>
    <progress max="${lesson.length}" value="${index + 1}"></progress>
    <h3>${step.title}</h3><p id="guide-text">${hint}</p></section>`
  return { target, html, move }
}

export function highlight(app: HTMLElement, tip: ReturnType<typeof coach>) {
  const target = app.querySelector<HTMLElement>(tip.target)!
  target.classList.add('guide-target')
  target.setAttribute('aria-describedby', 'guide-text')
  const alternate = tip.move.kind === 'shoot' ? `[data-cell="${tip.move.cell}"]` : ''
  for (const el of app.querySelectorAll<HTMLButtonElement>('[data-cell], [data-tile], [data-move], [data-ui="shift"]')) {
    if (el !== target && !(alternate && el.matches(alternate))) {
      el.disabled = true
      el.classList.remove('hot','legal')
    }
  }
  if (target.dataset.tile) {
    const cards = app.querySelector('.cards')!
    const delta = target.getBoundingClientRect().left - cards.getBoundingClientRect().left
    if (delta < 0 || delta + target.offsetWidth > cards.clientWidth) {
      cards.scrollLeft += delta - (cards.clientWidth - target.offsetWidth) / 2
    }
  }
  const rect = target.getBoundingClientRect()
  if (rect.top < 0 || rect.bottom > innerHeight) target.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
