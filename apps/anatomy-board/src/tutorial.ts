import { startGame, type BoardMatch, type View } from './game.js'

type Move = View['moves'][number]
type Step = {
  title: string
  text: string
  hero: 'morty' | 'rick'
  turn: number
  reaction?: string
  move: Pick<Move, 'kind' | 'tile' | 'cell' | 'disease'>
}

// The ordinary shuffle and dice produce the entire lesson, including the tie-break.
export function startLesson(): BoardMatch {
  return startGame(['morty', 'rick'], false, 10827)
}

export const lesson: readonly Step[] = [
  {
    title: 'Морти у входа',
    text: 'Вы играете за обоих героев. Сначала идёт перемещение, затем одно действие. Пока идти некуда, выберите «Остаться на месте».',
    hero: 'morty', turn: 1, move: { kind: 'stay' },
  },
  {
    title: 'Первый аттракцион Морти',
    text: 'Выберите на руке «Нырок в лёгкое» и поставьте его справа от входа. За постройку Морти получит 2 победных очка (ПО).',
    hero: 'morty', turn: 1, move: { kind: 'build', tile: 'diving', cell: '1,0' },
  },
  {
    title: 'Морти подхватил насморк',
    text: 'Аттракцион вызвал реакцию организма. Нажмите «Выполнить эффект». Болезнь появится у входа, где стоит Морти.',
    hero: 'morty', turn: 1, reaction: 'cold', move: { kind: 'accept' },
  },
  {
    title: 'Рик тоже у входа',
    text: 'За каждую болезнь на своей клетке в начале хода герой сбрасывает один квадрат. Сбросьте «Капиллярный тир».',
    hero: 'rick', turn: 2, move: { kind: 'discard', tile: 'capillary' },
  },
  {
    title: 'Рик отходит на шаг',
    text: 'Переведите Рика на «Нырок в лёгкое». Ходить можно по соседним квадратам, по диагонали нельзя.',
    hero: 'rick', turn: 2, move: { kind: 'walk', cell: '1,0' },
  },
  {
    title: 'Рик против насморка',
    text: 'Нажмите «Стрелять · Насморк» или выберите болезнь у входа. Рик бросит два кубика. Для попадания хватит одной шестёрки.',
    hero: 'rick', turn: 2, move: { kind: 'shoot', cell: '0,0', disease: 'cold' },
  },
  {
    title: 'Путь для Морти свободен',
    text: 'Выпали 6 и 1! Рик получил 1 ПО и два квадрата. Теперь переведите Морти на «Нырок в лёгкое» к Рику.',
    hero: 'morty', turn: 3, move: { kind: 'walk', cell: '1,0' },
  },
  {
    title: 'Способность Морти',
    text: 'Обычно за действие берут два квадрата. Морти может выбирать из трёх. Нажмите «Взять 3 и вернуть 1».',
    hero: 'morty', turn: 3, move: { kind: 'drawExtra' },
  },
  {
    title: 'Что оставит Морти?',
    text: 'Верните «Кислородный батут» под стопку. Вернуть можно только один из трёх новых квадратов. В конце хода лимит руки — пять.',
    hero: 'morty', turn: 3, move: { kind: 'return', tile: 'oxygen' },
  },
  {
    title: 'Рик нашёл выход',
    text: 'За меткий выстрел Рику досталось «Смотровое окно». Выберите «Остаться на месте», чтобы сразу перейти к стройке.',
    hero: 'rick', turn: 4, move: { kind: 'stay' },
  },
  {
    title: 'Рик строит выход',
    text: 'Поставьте зелёный квадрат «Смотровое окно» под аттракционом. Рик заработает ещё 1 ПО и сравняется с Морти.',
    hero: 'rick', turn: 4, move: { kind: 'build', tile: 'exit5', cell: '1,1' },
  },
  {
    title: 'Морти идёт к выходу',
    text: 'Переведите Морти на «Смотровое окно». Чтобы покинуть парк, нужно сначала встать на зелёный квадрат.',
    hero: 'morty', turn: 5, move: { kind: 'walk', cell: '1,1' },
  },
  {
    title: 'Морти выбирается наружу',
    text: 'Нажмите «Покинуть парк». В базовой игре выход принесёт 3 ПО при подсчёте. Ходов у Морти больше не будет.',
    hero: 'morty', turn: 5, move: { kind: 'exit' },
  },
  {
    title: 'Теперь очередь Рика',
    text: 'Переведите Рика на «Смотровое окно». Одним выходом могут воспользоваться несколько героев.',
    hero: 'rick', turn: 6, move: { kind: 'walk', cell: '1,1' },
  },
  {
    title: 'Последний ход Рика',
    text: 'Нажмите «Покинуть парк» за Рика. Когда все герои снаружи, партия заканчивается. Кто победит при равных очках?',
    hero: 'rick', turn: 6, move: { kind: 'exit' },
  },
]

export const lessonSummary = {
  title: 'Морти побеждает при счёте 5:5',
  text: 'За выход оба получили по 3 ПО. При равном счёте выигрывает тот, у кого меньше маркеров на поле. Здесь их поровну, поэтому всё решила рука — у Морти четыре квадрата, у Рика три.',
}

export function lessonMove(v: View, index: number): Move {
  const step = lesson[index]
  if (step && !v.result && !v.advanced && v.turn.number === step.turn &&
    v.players[v.active]?.hero === step.hero && v.reaction === (step.reaction ?? null)) {
    const { kind, tile, cell, disease } = step.move
    const move = v.moves.find(m => m.kind === kind && m.tile === tile && m.cell === cell &&
      m.disease === disease && !m.focus)
    if (move) return move
  }
  throw new Error('Сценарий обучения сбился на шаге ' + (index + 1))
}
