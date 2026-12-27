// Part 1 of the supplied booklet. The copy counts and additions are documented in CARDS.md.
export type HeroId = 'harry' | 'ron' | 'hermione' | 'neville'
type Entry = { id: string; name: string; text: string; variant: boolean }
export type Hero = Entry & { id: HeroId; deck: string[] }
export type Card = Entry & { kind: 'spell' | 'item' | 'ally'; cost: number; effect: string }
export type DarkArt = Entry & { effect: string }
export type Villain = Entry & { effect: string; health: number; reward: string }
export type Location = Entry & { limit: number; events: number }

const copies = (id: string, count: number): string[] => Array(count).fill(id)
const starting = (a: string, b: string, c: string) => [...copies('alohomora', 7), a, b, c]

export const heroes: Record<HeroId, Hero> = {
  harry: {
    id: 'harry', name: 'Гарри Поттер', variant: false,
    text: 'Мантия защищает от урона, а «Молния» даёт печать за победу над злодеем.',
    deck: starting('bolt', 'cloak', 'hedwig'),
  },
  ron: {
    id: 'ron', name: 'Рон Уизли', variant: true,
    text: 'Ладья даёт атаку и печать, а свисток помогает восстановить здоровье.',
    deck: starting('rook', 'whistle', 'sparrow'),
  },
  hermione: {
    id: 'hermione', name: 'Гермиона Грейнджер', variant: true,
    text: 'Конспект позволяет взять ещё одну карту, а перо даёт атаку и печать.',
    deck: starting('quill', 'notes', 'owl'),
  },
  neville: {
    id: 'neville', name: 'Невилл Долгопупс', variant: true,
    text: 'Напоминалка даёт две печати при сбросе, а ножницы помогают в бою и лечат.',
    deck: starting('remembrall', 'shears', 'robin'),
  },
}

const card = (id: string, kind: Card['kind'], cost: number, name: string, text: string, variant = false): Card =>
  ({ id, kind, cost, name, text, effect: id, variant })
const companion = 'На выбор +1 к атаке или +2 здоровья.'

export const cards: Record<string, Card> = Object.fromEntries([
  card('alohomora', 'spell', 0, 'Алохомора!', '+1 печать.'),
  card('bolt', 'item', 0, 'Молния', '+1 к атаке. Если победите злодея в этот ход, получите 1 печать.'),
  card('cloak', 'item', 0, 'Мантия-невидимка', '+1 печать. Пока в руке, каждое событие или злодей отнимает не более 1 здоровья.'),
  card('hedwig', 'ally', 0, 'Букля', companion),
  card('rook', 'item', 0, 'Шахматная ладья', '+1 к атаке и +1 печать.', true),
  card('whistle', 'item', 0, 'Латунный свисток', '+1 печать и +1 здоровье.', true),
  card('sparrow', 'ally', 0, 'Воробей с башни', companion, true),
  card('quill', 'item', 0, 'Перо с рунами', '+1 к атаке и +1 печать.', true),
  card('notes', 'item', 0, 'Конспект чар', '+1 печать. Возьмите карту.', true),
  card('owl', 'ally', 0, 'Библиотечная сова', companion, true),
  card('remembrall', 'item', 0, 'Напоминалка', '+1 печать. При сбросе по эффекту получите 2 печати.'),
  card('shears', 'item', 0, 'Садовые ножницы', '+1 к атаке и +1 здоровье.', true),
  card('robin', 'ally', 0, 'Малиновка', companion, true),

  card('dumbledore', 'ally', 8, 'Альбус Дамблдор', 'Каждому +1 к атаке, +1 печать, +1 здоровье и карта из своей колоды.'),
  card('hagrid', 'ally', 4, 'Рубеус Хагрид', '+1 к атаке. Все получают +1 к здоровью.'),
  card('reparo', 'spell', 3, 'Репаро!', 'Получите 2 печати или возьмите карту.'),
  card('hat', 'item', 4, 'Распределяющая шляпа', '+2 печати. Купленных в этот ход союзников можно класть на верх колоды.'),
  card('quidditch', 'item', 3, 'Снаряжение для квиддича', '+1 к атаке и +1 здоровье.'),
  card('lumos', 'spell', 4, 'Люмос!', 'Все берут по карте.'),
  card('snitch', 'item', 5, 'Золотой снитч', '+2 печати. Возьмите карту.'),
  card('counter', 'spell', 6, 'Встречное заклятие', '+2 к атаке.', true),
].map(c => [c.id, c]))

export const marketDeck = [
  ...copies('dumbledore', 2), ...copies('hagrid', 4), ...copies('reparo', 6), ...copies('hat', 4),
  ...copies('quidditch', 6), ...copies('lumos', 4), ...copies('snitch', 3), 'counter',
]

export const darkArts: Record<string, DarkArt> = {
  name: {
    id: 'name', effect: 'name', name: 'Тот-Кого-Нельзя-Называть', variant: false,
    text: 'Добавьте 1 жетон влияния злодеев на локацию.',
  },
  expulso: {
    id: 'expulso', effect: 'expulso', name: 'Экспульсо!', variant: false,
    text: 'Активный волшебник теряет 2 здоровья.',
  },
  flipendo: {
    id: 'flipendo', effect: 'flipendo', name: 'Флиппендо!', variant: false,
    text: 'Активный волшебник теряет 1 здоровье и сбрасывает карту с руки.',
  },
}
export const darkDeck = [...copies('name', 4), ...copies('expulso', 3), ...copies('flipendo', 3)]

export const villains: Record<string, Villain> = {
  draco: {
    id: 'draco', effect: 'draco', name: 'Драко Малфой', health: 6, variant: false,
    text: 'Каждый новый жетон влияния на локации отнимает у активного волшебника 2 здоровья.',
    reward: 'Уберите 1 жетон влияния с локации.',
  },
  quirrell: {
    id: 'quirrell', effect: 'quirrell', name: 'Квиринус Квиррелл', health: 6, variant: false,
    text: 'Активный волшебник теряет 1 здоровье.',
    reward: 'Каждый получает 1 печать и восстанавливает 1 здоровье.',
  },
  crabbe: {
    id: 'crabbe', effect: 'crabbe', name: 'Крэбб и Гойл', health: 5, variant: false,
    text: 'Если событие или злодей заставляет сбросить карту, сбросивший теряет 1 здоровье.',
    reward: 'Все берут по карте.',
  },
}
export const villainDeck = Object.keys(villains)

export const locations: Location[] = [
  { id: 'alley', name: 'Косой переулок', limit: 4, events: 1, variant: false,
    text: 'Каждый ход открывайте 1 событие тёмных искусств.' },
  { id: 'mirror', name: 'Зеркало Еиналеж', limit: 4, events: 1, variant: false,
    text: 'Каждый ход открывайте 1 событие тёмных искусств.' },
]
