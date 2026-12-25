// The supplied rulebook is not a full component manifest. "variant" marks an
// original card or a card whose missing numbers or effects are specific to this edition.
export const colors = {
  red: 'красный', blue: 'синий', brown: 'бурый', green: 'зелёный', yellow: 'жёлтый', white: 'белый',
} as const
export const kinds = {
  entrance: 'Вход', attraction: 'Аттракцион', cafe: 'Кафе', ride: 'Горка',
  transport: 'Транспорт', exit: 'Выход', focus: 'Фокус-группа',
} as const
export type Color = keyof typeof colors
export type Kind = keyof typeof kinds
export const symbols: Record<Color, string> = { red: '■', blue: '●', brown: '✦', green: '▼', yellow: '✚', white: '◆' }

type Item = { id: string; name: string; text: string; variant: boolean }
export type Hero = Item & { move: number; dice: number; range: number }
export type Plan = { id: string; center: Color; neighbor: Color; text: string; variant: boolean }
export type Reaction = Item & { kind: 'disease' | 'event' | 'heart'; effect: string; points: number; draw: number }
export type Tile = Item & {
  kind: Kind
  color: Color
  points: number
  requires?: { color?: Color; kind?: Kind; second?: Color }
  bonus?: Color
  control?: Color | true
  transport?: number
  draw?: number
  reaction?: boolean
  reward?: 'points' | 'draw' | 'marker'
}

export const heroes: Record<string, Hero> = {
  rick: { id: 'rick', name: 'Рик', move: 3, dice: 2, range: 3, variant: false,
    text: '+1 ПО, если построить рядом с квадратом, который вы передвинули в этот ход.' },
  morty: { id: 'morty', name: 'Морти', move: 3, dice: 1, range: 3, variant: false,
    text: 'При доборе возьмите три квадрата вместо двух и верните один из них под стопку.' },
  annie: { id: 'annie', name: 'Энни', move: 2, dice: 2, range: 2, variant: false,
    text: 'Если в начале хода с вами или рядом есть другой герой, получите +2 к движению, +1 к бою и +1 к дальности.' },
  bloom: { id: 'bloom', name: 'Доктор Ксенон Блум', move: 3, dice: 2, range: 2, variant: true,
    text: 'Сразу после постройки можно шагнуть на соседний квадрат. Транспорт не даёт дополнительных шагов.' },
  poncho: { id: 'poncho', name: 'Пончо', move: 2, dice: 3, range: 3, variant: true,
    text: 'За каждую уничтоженную болезнь получите 1 ПО сверх обычной награды.' },
  scout: { id: 'scout', name: 'Разведчица', move: 4, dice: 1, range: 2, variant: true,
    text: 'Каждая построенная вами станция транспорта приносит 1 дополнительное ПО.' },
}

export const tiles: Record<string, Tile> = {}
function tile(id: string, name: string, color: Color, kind: Kind, points: number, text: string,
  traits: Partial<Omit<Tile, keyof Item | 'color' | 'kind' | 'points'>> = {}, variant = true) {
  tiles[id] = { id, name, color, kind, points, text, variant, ...traits }
}

tile('entrance', 'Вход в парк', 'white', 'entrance', 0,
  'Здесь начинается маршрут. В конце хода сюда возвращаются отрезанные от входа герои.', {}, false)

// The illustrated examples on pages 3, 7, 8 and 11 keep their printed scoring.
tile('lock', 'Шлюз пищевода', 'red', 'attraction', 1, 'Возьмите один квадрат.', { draw: 1 }, false)
tile('krill', 'Бар и Криль', 'red', 'cafe', 0, 'Сразу получите 1 ПО за каждый соседний бурый квадрат.', { bonus: 'brown' }, false)
tile('spleen', 'Пик Селезёнки', 'red', 'ride', 1,
  'Положите маркер. В конце партии владелец получит по 1 ПО за каждый синий квадрат рядом.', { control: 'blue' }, false)
tile('pirates', 'Пираты Поджелудочного моря', 'red', 'ride', 5,
  'Стройте только без постоянных эффектов. Положите маркер. При каждом сдвиге владелец теряет 1 ПО.', { control: true }, false)
tile('snacks', 'Закусочки', 'blue', 'cafe', 0,
  'Можно показать свои оставшиеся кафе и фокус-группы. Каждая показанная карта приносит 1 ПО.', {}, false)
tile('carousel', 'Сосочная карусель', 'blue', 'ride', 3,
  'Рядом нужны аттракцион и бурый квадрат. Это может быть один и тот же квадрат.', { requires: { kind: 'attraction', color: 'brown' } }, false)
tile('rectodrome', 'Ректодром', 'brown', 'ride', 2, 'Постройте рядом с кафе.', { requires: { kind: 'cafe' } }, false)
tile('fiesta', 'Черепашья фиеста', 'brown', 'cafe', 2, 'Откройте реакцию организма.', { reaction: true }, false)

// Additional park tiles provide a mix of free builds, adjacency puzzles and control.
tile('pulse', 'Пульсометр', 'red', 'attraction', 1, 'Можно поставить на любом свободном месте рядом с героем.')
tile('clot', 'Тромб-лабиринт', 'red', 'attraction', 2, 'Откройте реакцию организма.', { reaction: true })
tile('capillary', 'Капиллярный тир', 'red', 'attraction', 3, 'Рядом нужны синий и бурый квадраты.', { requires: { color: 'blue', second: 'brown' } })
tile('berry', 'Плазменный смузи', 'red', 'cafe', 1, 'Возьмите один квадрат.', { draw: 1 })
tile('snackBar', 'Сердечная закусочная', 'red', 'cafe', 1, 'Положите маркер. В конце партии по 1 ПО за каждый соседний красный квадрат.', { control: 'red' })
tile('loop', 'Аортальная петля', 'red', 'ride', 2, 'Постройте рядом с синим квадратом.', { requires: { color: 'blue' } })
tile('valve', 'Склон клапана', 'red', 'ride', 2, 'Откройте реакцию организма.', { reaction: true })

tile('forest', 'Лес альвеол', 'blue', 'attraction', 1, 'Положите маркер. В конце партии по 1 ПО за каждый соседний бурый квадрат.', { control: 'brown' })
tile('oxygen', 'Кислородный батут', 'blue', 'attraction', 1, 'Возьмите один квадрат.', { draw: 1 })
tile('diving', 'Нырок в лёгкое', 'blue', 'attraction', 2, 'Откройте реакцию организма.', { reaction: true })
tile('echo', 'Пещера эха', 'blue', 'attraction', 2, 'Постройте рядом с горкой.', { requires: { kind: 'ride' } })
tile('breeze', 'Свежий вдох', 'blue', 'cafe', 1, 'Можно поставить на любом свободном месте рядом с героем.')
tile('soda', 'Лёгкая газировка', 'blue', 'cafe', 2, 'Откройте реакцию организма.', { reaction: true })
tile('bubble', 'Пузырьковая', 'blue', 'cafe', 1, 'Сразу получите ещё 1 ПО за каждый красный квадрат рядом.', { bonus: 'red' })
tile('spiral', 'Вихрь бронхов', 'blue', 'ride', 1, 'Положите маркер. В конце партии по 1 ПО за каждый соседний красный квадрат.', { control: 'red' })
tile('bobsled', 'Морозный спуск', 'blue', 'ride', 2, 'Постройте рядом с бурым квадратом.', { requires: { color: 'brown' } })

tile('dam', 'Дамба сфинктера', 'brown', 'attraction', 1,
  'Смойте один соседний квадрат, кроме входа. Болезни на нём исчезают без награды, герои в конце хода возвращаются на вход.')
tile('digest', 'Пищевой квест', 'brown', 'attraction', 1, 'Возьмите один квадрат.', { draw: 1 })
tile('bile', 'Жёлчный водопад', 'brown', 'attraction', 2, 'Откройте реакцию организма.', { reaction: true })
tile('grotto', 'Грот аппендикса', 'brown', 'attraction', 1, 'Положите маркер. В конце партии по 1 ПО за каждый соседний синий квадрат.', { control: 'blue' })
tile('stomach', 'Желудочный дворик', 'brown', 'cafe', 1, 'Сразу получите ещё 1 ПО за каждый синий квадрат рядом.', { bonus: 'blue' })
tile('waffles', 'Кишечные вафли', 'brown', 'cafe', 1, 'Положите маркер. В конце партии по 1 ПО за каждый соседний бурый квадрат.', { control: 'brown' })
tile('grill', 'Гастрогриль', 'brown', 'cafe', 2, 'Постройте рядом с красным квадратом.', { requires: { color: 'red' } })
tile('bend', 'Крутой изгиб', 'brown', 'ride', 3, 'Рядом нужны красный квадрат и кафе.', { requires: { kind: 'cafe', color: 'red' } })
tile('rapids', 'Кислотные пороги', 'brown', 'ride', 2, 'Откройте реакцию организма.', { reaction: true })

const exits = ['Правая ноздря', 'Шлюз «Выдох»', 'Наружный люк', 'Вентиляция', 'Портал спасения', 'Смотровое окно']
const stations = ['Бронхиальный мостик', 'Лимфоэкспресс', 'Микрометро', 'Нейротрамвай', 'Сосудистый лифт', 'Венозный тоннель']
for (const [i, name] of exits.entries()) {
  tile('exit' + i, name, 'green', 'exit', 1,
    'Стройте у любого квадрата парка. Здесь можно выйти из парка и получить 3 ПО в базовой игре.', {}, i !== 0)
}
for (const [i, name] of stations.entries()) {
  const transport = i % 2 + 2
  tile('station' + i, name, 'yellow', 'transport', 1,
    `Стройте у любого квадрата парка. Продлите путь по прямой на ${transport} клетки. У входа получите ещё 1 ПО.`, { transport })
}

const districts = ['red', 'blue', 'brown'] as const
const venues = ['attraction', 'cafe', 'ride'] as const
const prizes = {
  points: 'Получите 2 ПО.',
  draw: 'Возьмите два квадрата.',
  marker: 'Возьмите квадрат или замените маркер на своей клетке, если на ней предусмотрен контроль.',
}
for (const [c, color] of districts.entries()) {
  for (const [k, kind] of venues.entries()) {
    const reward = (['points', 'draw', 'marker'] as const)[(c + k + 2) % 3]!
    tile(`focus-${color}-${kind}`, 'Фокус-группа', 'white', 'focus', 0,
      `Постройте рядом с героем. Соседи стройки — ${colors[color]} квадрат и ${kinds[kind].toLowerCase()}. ${prizes[reward]}`,
      { requires: { color, kind }, reward }, !(color === 'blue' && kind === 'attraction'))
  }
}

export const plans: Record<string, Plan> = {}
for (const center of districts) {
  for (const neighbor of districts) {
    if (neighbor === center) continue
    const id = center + '-' + neighbor
    plans[id] = { id, center, neighbor, variant: !(neighbor === 'red' || (center === 'blue' && neighbor === 'brown')),
      text: `+2 ПО за каждый ${colors[center]} квадрат, у которого не менее двух соседей цвета «${colors[neighbor]}».` }
  }
}

export const reactions: Record<string, Reaction> = {}
function reaction(id: string, kind: Reaction['kind'], effect: string, name: string, text: string,
  variant = true, points = 0, draw = 0) {
  reactions[id] = { id, kind, effect, name, text, variant, points, draw }
}
reaction('heart1', 'heart', 'heart', 'Инфаркт', 'Осталось по два полных хода, начиная со следующего игрока. Второй инфаркт немедленно завершит партию.', false)
reaction('heart2', 'heart', 'heart', 'Инфаркт', 'Второй инфаркт немедленно завершает партию.', false)
reaction('gonorrhea', 'disease', 'gonorrhea', 'Гонорея', 'Каждый передаёт один квадрат соседу слева, если есть что передать.', false, 1, 5)
reaction('hepatitis', 'disease', 'hepatitis', 'Гепатит С', 'Можно уничтожить другую болезнь на этом или соседнем квадрате и получить награду.', false, 2, 1)
reaction('ecoli', 'disease', 'ecoli', 'Кишечная палочка', 'Пока болезнь в парке, у героев на её клетке на один шаг меньше.', true, 2)
reaction('tuberculosis', 'disease', 'tuberculosis', 'Туберкулёз', 'Дальность всех героев уменьшается на один, но остаётся не меньше единицы.', true, 2, 1)
reaction('fever', 'disease', 'fever', 'Лихорадка', 'Взявший карту теряет 1 ПО.', true, 3)
reaction('cold', 'disease', 'cold', 'Насморк', 'Болезнь появляется на вашей клетке. В начале хода с ней придётся сбросить квадрат.', true, 1, 2)
const events = [
  ['sneeze', 'Чихание', 'Каждый передвигает героя соседа справа ровно на три клетки без повторов. Если пути нет, герой остаётся на месте.'],
  ['gas', 'Метеоризм', 'Каждый герой сдвигается на клетку дальше от входа, если есть путь.'],
  ['diarrhea', 'Острая диарея', 'Передвиньте граничный квадрат на шаг наружу. Можно двигать вход и транспорт.'],
  ['loose', 'Жидкий стул', 'Передвиньте на шаг квадрат с одним соседом. Можно двигать вход и транспорт.'],
  ['migraine', 'Мигрень', 'Сделайте ещё один ход. После выхода из парка ход пропадает.'],
  ['slow', 'Судорога', 'До конца вашего следующего хода у вас на один шаг меньше.'],
  ['blur', 'Туман в глазах', 'До конца вашего следующего хода ваша дальность меньше на один.'],
  ['luck', 'Прилив сил', 'До конца следующего хода у вас на кубик больше, но не больше трёх.'],
  ['draw', 'Второе дыхание', 'Возьмите один квадрат.'],
  ['lose', 'Икота', 'Потеряйте 1 ПО.'],
  ['flee', 'Озноб', 'Переместите каждую болезнь на одну клетку.'],
] as const
for (const [i, [effect, name, text]] of events.entries()) {
  reaction(effect, 'event', effect, name, text, effect !== 'sneeze')
  if (i < 5) reaction(effect + '-2', 'event', effect, name, text)
}
