# Анатомический парк

Реализация на [API Deckforge](engine-design.md). От одного до четырёх игроков вместе проходят два сектора. У каждого героя своя колода. Команда покупает карты на общем рынке, лечит раненых и решает, сколько атаки потратить на паразитов, а сколько оставить на локацию. Для победы нужно пройти «Ядро аттракциона» до конца 18-го круга включительно.

[Правила](#правила-и-каталог) · [Состояние](#состояние-партии) · [Подготовка](#подготовка) · [Ход](#личный-ход) · [Действия](#действия-игрока) · [Реакции](#розыгрыш-и-реакции) · [Рынок](#рынок-и-добор) · [Угрозы](#урон-и-выбор-карты) · [Бой](#паразиты-и-локации) · [Итог](#результат-партии) · [Снимок](#сохранение-и-восстановление) · [Сборка](#сборка-игры) · [Партия](#контрольная-партия)

[Браузерная игра](../apps/anatomy-park) использует [конфигурацию](../apps/anatomy-park/src/park.ts), [модель](../apps/anatomy-park/src/park-model.ts) и [правила](../apps/anatomy-park/src/park-rules.ts). Из корня репозитория после `npm ci` выполните `npm run build:anatomy-park` и откройте `apps/anatomy-park/dist/index.html`.

В [контрольной партии](examples/anatomy-park-match.json) Боря покупает «Стажёра» на втором ходу, второго на пятом. На восьмом он восстанавливается после оглушения, разыгрывает обе карты и тратит два жетона. На десятом Ане приходится дважды подряд отвечать на «Отказ системы». Эти эпизоды проверяют разделение покупки и розыгрыша, порядок реакций и загрузку между двумя вопросами.

Для реализации принят [общий механизм исполнения партии](match-execution.md#анатомический-парк). Используем `parkSetup`, `parkPlan` и `parkAdvance` с явным переходом в уборку. Ниже сохранён исходный вариант для сравнения. Правила игры и контрольные команды те же.

## Правила и каталог

Правила контрольной партии зафиксированы в этом документе. За основу взят вариант из прежнего приложения и движка, сохранённый в Git в коммите `4519696`. Ниже — связанные фрагменты TypeScript для будущего API. Сигнатуры локальных функций отражают исходный пример. Общие типы и ответственность `Match` описаны в [проекте движка](engine-design.md#согласованные-решения).

### Герои и предметы

Порядок мест постоянный. Все участники входят в команду `party`, начинают с 10 здоровья и девяти личных карт. Три числа в таблице задают количество карт в порядке «Удар скальпелем», «Пробирка», «Бинт».

| Герой | Старт | Правило |
|---|---|---|
| Рик Санчез · `rick` | 6 / 2 / 1 | «Импровизация» даёт 1 атаку и 1 единицу валюты. |
| Морти Смит · `morty` | 3 / 3 / 3 | «Нервы» дают добор одной карты. |
| Саммер Смит · `summer` | 2 / 6 / 1 | «Вскрытие» изгоняет верхнюю карту закрытой колоды рынка и даёт атаку по цене карты. |
| Бет Смит · `beth` | 4 / 4 / 1 | «Хирургия» автоматически восстанавливает 1 здоровье в начале своего хода, максимум до 10. |

Первые три способности доступны по одному разу за свой ход. Общая «Портальная пушка» (`portal-gun`) даёт активному игроку один добор за личный ход. Её использование независимо от способности героя. Морти может добрать дважды. При пустых личной колоде и сбросе добор пропускается, использование засчитывается.

У «образца» в этой игре два разных значения. **Валюта `samples`** идёт на покупки и сгорает в конце хода. **Жетон `sample`** сохраняется между ходами, в том числе при оглушении. Игрок может вернуть свой жетон в общий запас и получить 1 атаку. Изначально все восемь жетонов лежат в запасе. При пустом запасе награда жетоном пропускается.

### Карты игроков и рынка

В каталоге 18 шаблонов. У каждого есть `id`, `name`, `text`, `tags`, `abilities` и `data`. В `data` помещаем применимые параметры `cost`, `stays`, `health`, `attack`. Стоимость и здоровье принадлежат шаблону. Владелец и накопленный урон относятся к конкретной копии.

У каждого шаблона один тег. У «Сыворотки» и «Защитного костюма» — `item`, у «Стажёра» — `ally`, у остальных карт игроков и рынка — `tool`. У паразитов — `parasite`, у секторов — `sector`, у осложнений — `complication`.

| Шаблон | Название | Копий на рынке | Цена | При розыгрыше |
|---|---|---:|---:|---|
| `ap-swipe` | Удар скальпелем | — | — | +1 атака |
| `ap-vial` | Пробирка | — | — | +1 валюта |
| `ap-bandage` | Бинт | — | — | +1 лечение |
| `ap-serum` | Сыворотка | 2 | 2 | +2 лечения |
| `ap-armor` | Защитный костюм | 2 | 2 | +1 атака и +1 лечение |
| `ap-laser` | Лазерный резак | 2 | 3 | +2 атаки |
| `ap-gadget` | Полевой гаджет | 2 | 3 | +1 атака и +1 валюта |
| `ap-intern` | Стажёр | 2 | 4 | Добрать одну карту, затем получить жетон при наличии. Остаётся в игре. |
| `ap-scalpel` | Вскрытие | 1 | 4 | То же правило, что у Саммер. |

### Паразиты и сектора

| Шаблон | Название | Копий | Здоровье | Атака | Награда за победу |
|---|---|---:|---:|---:|---|
| `ap-mite` | Клещ | 3 | 4 | 1 | Один жетон из запаса, если есть |
| `ap-crawler` | Ползун | 2 | 5 | 1 | Нет |
| `ap-organ` | Одержимый орган | 2 | 6 | 2 | Две единицы валюты |

| Локация в порядке прохождения | Здоровье | Паразитов при открытии | Осложнений за ход | Начало хода |
|---|---:|---:|---:|---|
| Вход в парк · `ap-entrance` | 14 | 1 | 1 | Без урона |
| Ядро аттракциона · `ap-core` | 18 | 2 | 2 | 1 урон активному герою |

Разрешено атаковать локацию при живых паразитах. На обоих секторах помещаются три паразита. Попытка добавить четвёртого приводит к захвату сектора. При закрытии «Входа» по любой причине сразу открывается «Ядро». Судьба «Ядра» определяет результат команды.

### Осложнения

В колоде по три экземпляра каждого шаблона. Открытые карты остаются до уборки.

| Шаблон | Название | Результат |
|---|---|---|
| `ap-spasm` | Спазм | Активный герой получает 1 урон. |
| `ap-infestation` | Заражение | Добавить паразита с проверкой вместимости сектора. |
| `ap-fever` | Лихорадка | Все герои получают по 1 урону. |
| `ap-collapse` | Отказ системы | Сбросить одну карту с руки. При пустой руке получить 2 урона. |

**Открытый вопрос.** Текст «Отказа системы» допускает добровольное получение урона. В контрольной партии при непустой руке сброс обязателен. С одной картой сброс автоматический. С двумя и более выбирает игрок. Если разрешить добровольный урон, при любой непустой руке добавится вариант «Получить 2 урона», включая руку из одной карты.

## Состояние партии

Собственное поле игры только одно — `heroByPlayer`. Выбор героя сохраняется вместе с партией. Второй экземпляр `Game` для другого состава команды не нужен. Остальные данные укладываются в [MatchState](engine-design.md#предлагаемый-состав-matchstate). Уточняем обязательные для игры `counters` и `tokens`.

```ts
type Hero = 'rick' | 'morty' | 'summer' | 'beth';
type ParkEffect =
  | { kind: 'buyCard'; buyerId: PlayerId; cardId: CardId }
  | { kind: 'play' | 'strike'; playerId: PlayerId; cardId: CardId }
  | { kind: 'dissect' | 'takeOne' | 'grantSample' | 'spend' | 'tidy'; playerId: PlayerId }
  | { kind: 'resolveEvent' | 'enemyHit'; index: number }
  | { kind: 'spawn' | 'reveal' | 'coreHit' };

interface ParkState extends MatchState<ParkEffect> {
  readonly heroByPlayer: Readonly<Record<PlayerId, Hero>>;
  counters: { heroUsed: number; gunUsed: number };
  tokens: { sample: TokenPile };
}
type S = ParkState;
type E = Effect<ParkEffect>;
const slots = ['slot0', 'slot1', 'slot2', 'slot3', 'slot4'];
const ids = (s: S, z: ZoneId) => s.zones[z].cardIds;
const def = (s: S, c: CardId) => s.cards[c].definitionId;
const active = (s: S) => s.turn.playerIds[0];
const pool = (s: S, p: PlayerId) => s.players[p].resources;
const round = (s: S) => 1 + Math.floor((s.turn.number - 1) / s.order.length);
const damage = (s: S, c: CardId) => s.cards[c].counters.damage ?? 0;
const core = (s: S) => def(s, ids(s, 'sector')[0]) === 'ap-core';
```

- `players[p].resources` хранит постоянное `health` от 0 до 10 и временные `attack`, `samples`, `heal`. Все значения целые и неотрицательные. Ноль здоровья означает оглушение.
- `counters.heroUsed` и `counters.gunUsed` равны 0 или 1. Действует только один герой, при уборке оба значения сбрасываются. Пушка не перемещается и не имеет владельца.
- `turn.number` растёт на каждом личном ходу, даже если герой пропустил фазу действий. Никто не выбывает из порядка. Поэтому для 18 кругов достаточно формулы `round(s)`.
- `cards[c].counters.damage` хранит урон паразита или сектора. Пока карта лежит на столе, урон сохраняется между ходами. Остаток здоровья равен `data.health - damage(s, c)`.

| Зоны | Что хранится |
|---|---|
| `p:deck`, `p:hand`, `p:discard`, `p:play` для каждого `p` | Личная колода, открытая рука, сброс, сыгранные карты. У зон и карт один владелец. |
| `market`, `slot0` … `slot4`, `banished` | Закрытая колода, пять независимых мест по 0–1 карте, изгнание. При покупке остальные предложения остаются на своих местах. |
| `parasites`, `active`, `defeated` | Колода, открытый ряд слева направо, общий сброс паразитов. |
| `events`, `revealed`, `spent` | Колода осложнений, открытые карты в порядке применения, сброс. |
| `locations`, `sector`, `done`, `lost` | Будущие локации, текущая локация, пройденные и захваченные сектора. |

Всего `17 + 4N` зон и `32 + 9N` экземпляров для `N` игроков. Каждая копия находится ровно в одной зоне. Верх колоды — последний элемент `cardIds`. Игровое поле для интерфейса собирается из этих зон. Отдельных `Board`, `Deck` и экземпляров взаимозаменяемых жетонов не требуется.

## Подготовка

`createMatch` проверяет число мест, присваивает уникальные идентификаторы игроков и передаёт их в `setup` вместе с настройками. Если герой не указан, берётся герой по номеру места из таблицы. Повтор героя, включая совпадение с таким значением по умолчанию, отклоняется. Пустое имя недопустимо. Назначение человека или ИИ остаётся в приложении.

```ts
type Setup = {
  seats: { id: PlayerId; name: string; heroId?: Hero }[];
  nextCardId(): CardId;
  shuffle<T>(items: readonly T[]): T[];
};
const starters = { rick: [6, 2, 1], morty: [3, 3, 3], summer: [2, 6, 1], beth: [4, 4, 1] };
const names = ['swipe', 'vial', 'bandage'];
function setup(ctx: Setup) {
  const cards: S['cards'] = {}, zones: S['zones'] = {}, players: S['players'] = {};
  const heroByPlayer: Record<PlayerId, Hero> = {}, holders: Record<PlayerId, number> = {};
  const order = ctx.seats.map(p => p.id);
  const zone = (id: ZoneId, kind = id, ownerId?: PlayerId) =>
    (zones[id] = { id, kind, ...(ownerId ? { ownerId } : {}), cardIds: [] as CardId[] }).cardIds;
  function pile(counts: Record<string, number>, ownerId?: PlayerId) {
    return Object.entries(counts).flatMap(([key, n]) => Array.from({ length: n }, () => {
      const id = ctx.nextCardId();
      cards[id] = { id, definitionId: 'ap-' + key, counters: {}, ...(ownerId ? { ownerId } : {}) };
      return id;
    }));
  }
  const market = zone('market'), enemies = zone('parasites'), events = zone('events');
  market.push(...ctx.shuffle(pile({ serum: 2, armor: 2, laser: 2, gadget: 2, intern: 2, scalpel: 1 })));
  enemies.push(...ctx.shuffle(pile({ mite: 3, crawler: 2, organ: 2 })));
  events.push(...ctx.shuffle(pile({ spasm: 3, infestation: 3, fever: 3, collapse: 3 })));
  const locations = zone('locations');
  locations.push(...pile({ core: 1, entrance: 1 }));
  for (const z of ['banished', 'defeated', 'revealed', 'spent', 'done', 'lost']) zone(z);
  ctx.seats.forEach(({ id, name, heroId }, i) => {
    const hero = heroId ?? (Object.keys(starters) as Hero[])[i];
    if (!name.trim() || !Object.hasOwn(starters, hero) || Object.values(heroByPlayer).includes(hero))
      throw Error('seat');
    heroByPlayer[id] = hero;
    players[id] = { id, name: name.trim(), teamId: 'party',
      resources: { health: 10, attack: 0, samples: 0, heal: 0 } };
    holders[id] = 0;
    const counts = Object.fromEntries(names.map((k, j) => [k, starters[hero][j]]));
    const deck = zone(id + ':deck', 'deck', id);
    deck.push(...ctx.shuffle(pile(counts, id)));
    zone(id + ':hand', 'hand', id).push(...deck.splice(-5).reverse());
    zone(id + ':play', 'play', id);
    zone(id + ':discard', 'discard', id);
  });
  for (const id of slots) zone(id, 'offer').push(market.pop()!);
  zone('sector').push(locations.pop()!);
  zone('active').push(enemies.pop()!);
  const queue = complications(1);
  return { players, order, cards, zones, heroByPlayer, queue, tokens: { sample: { supply: 8, holders } },
    counters: { heroUsed: 0, gunUsed: 0 },
    turn: { number: 1, playerIds: [order[0]], phaseId: 'threat' } };
}
```

`Match` сохраняет текущее состояние генератора и значение `nextId` после выдачи идентификаторов. При создании `pending` и `outcome` равны `null`, история пуста. У всех полное здоровье, открыт «Вход», поэтому первая очередь начинается с `complications(1)`. До первого запроса игрока `Match` выполняет её вплоть до вопроса, ожидания обычного действия или итога.

## Личный ход

```mermaid
flowchart TD
  A[Начало личного хода] --> B[Восстановление, Бет, эффект сектора]
  B --> C[Открыть все осложнения]
  C --> D{Осталось осложнение?}
  D -->|Да| E[Применить следующее]
  E -->|Нужен сброс| F[Ожидать choose]
  F --> D
  E -->|Готово| D
  D -->|Нет| G[Атаки текущего ряда]
  G --> H{Активный герой в сознании?}
  H -->|Да| I[Действия игрока]
  I -->|Действие и реакции| I
  I -->|endTurn| J[Уборка и добор]
  H -->|Нет| J
  J --> K{Завершён круг 18?}
  K -->|Нет| A
  K -->|Да| L[Поражение по времени]
```

Схема показывает обычное продолжение. Оглушение всей команды и закрытие «Ядра» прерывают ход сразу. Выведенная человеку сводка угроз может ждать нажатия кнопки в интерфейсе. В проекте это локальная пауза экрана. Отдельного действия подтверждения для человека в правилах нет.

1. В начале своего хода оглушённый восстанавливает 10 здоровья и добирает пять карт. Затем Бет лечится на 1 в пределах максимума. После полного восстановления это ничего не меняет. Далее наносится урон «Ядра».
2. Сначала открываются **все** осложнения текущего сектора. Разрешаем их по порядку. Новая локация посреди фазы не запускает её заново.
3. После осложнений атакуют паразиты слева направо. Состав ряда читается при исполнении. В правилах этой игры атаки сами не меняют ряд. Пустые места и удары по уже оглушённому герою пропускаются.
4. Живой герой получает управление. Оглушённый переходит сразу к уборке. Если остальные герои в сознании, партия продолжается.
5. При уборке остаток руки уходит в сброс, затем туда же уходят сыгранные карты без `stays`. Обнуляются временные ресурсы и оба признака использования. Осложнения уходят в `spent`. Герой в сознании добирает пять карт. Рынок уже пополнен при каждой покупке. При пустой колоде свободные места остаются пустыми.
6. После проверки лимита начинается следующий личный ход. Возможны несколько автоматических переходов за один `submit`.

```ts
function afterReveal(n: number, first = 0): E[] {
  const plan: E[] = [];
  for (let index = first; index < n; index++) plan.push({ kind: 'resolveEvent', index });
  for (let index = 0; index < 3; index++) plan.push({ kind: 'enemyHit', index });
  return plan;
}

function complications(n: number): E[] {
  const reveal = Array.from({ length: n }, (): E => ({ kind: 'reveal' }));
  return [...reveal, ...afterReveal(n)];
}

function threats(s: S, p: PlayerId): E[] {
  const plan: E[] = [];
  const hp = pool(s, p).health;
  if (!hp) {
    plan.push(add(p, 'health', 10));
    for (let i = 0; i < 5; i++) plan.push({ kind: 'takeOne', playerId: p });
  } else if (s.heroByPlayer[p] === 'beth' && hp < 10) plan.push(add(p, 'health', 1));
  const atCore = core(s);
  if (atCore) plan.push({ kind: 'coreHit' });
  return [...plan, ...complications(atCore ? 2 : 1)];
}

function advance(s: S, ended: boolean) {
  const p = active(s);
  if (s.turn.phaseId === 'cleanup') {
    const next = s.order[s.turn.number % s.order.length];
    return { turn: { number: s.turn.number + 1, playerIds: [next], phaseId: 'threat' },
      effects: threats(s, next) };
  }
  if (s.turn.phaseId === 'action' && !ended) return null;
  if (s.turn.phaseId === 'threat' && pool(s, p).health)
    return { turn: { ...s.turn, phaseId: 'action' }, effects: [] };
  const plan: E[] = [{ kind: 'tidy', playerId: p }];
  if (pool(s, p).health) {
    for (let i = 0; i < 5; i++) plan.push({ kind: 'takeOne', playerId: p });
  }
  return { turn: { ...s.turn, phaseId: 'cleanup' }, effects: plan };
}
```

Здесь `advance` вызывается только при пустой очереди, без вопроса и итога. Рабочее уточнение к [примеру «Дурака»](durak.md#завершение-атаки-и-партии) — вместе с новым `turn` можно вернуть список операций входа в фазу. `Match` устанавливает оба значения за один переход. `null` означает ожидание обычного действия.

В этом исходном варианте `ended` передавал разовый признак принятого `endTurn`. В [согласованном варианте](match-execution.md#анатомический-парк) команда сразу возвращает план уборки. Оглушение после угроз приводит к тому же плану через `advance(s)`. Флаг и последнее действие хранить не требуется.

## Действия игрока

У игры восемь обычных видов действий. Для начатого вопроса используется общее действие `choose`. Параметр `playerId` передаётся отдельно в `submit`. Игрок указывает копию карты или цель лечения. Цена, владелец, количество урона и награда определяются правилами.

```ts
type ParkAction =
  | { kind: 'playCard' | 'buy' | 'attack'; cardId: CardId }
  | { kind: 'heal'; targetId: PlayerId }
  | { kind: 'useHero' | 'useGun' | 'spendSample' | 'endTurn' };

const offer = (s: S, c: CardId) => slots.find(z => ids(s, z)[0] === c);
const cost = (s: S, c: CardId) => cards[def(s, c)].data.cost!;
function allowed(s: S, p: PlayerId, a: ParkAction): boolean {
  if (s.outcome || s.pending || s.queue.length || s.turn.phaseId !== 'action' ||
      p !== active(s) || !pool(s, p).health) return false;
  const r = pool(s, p);
  switch (a.kind) {
    case 'playCard': return ids(s, p + ':hand').includes(a.cardId);
    case 'buy': return !!offer(s, a.cardId) && cost(s, a.cardId) <= r.samples;
    case 'attack': return r.attack > 0 &&
      (ids(s, 'active').includes(a.cardId) || ids(s, 'sector')[0] === a.cardId);
    case 'heal': return r.heal > 0 && s.order.includes(a.targetId) &&
      pool(s, a.targetId).health > 0 && pool(s, a.targetId).health < 10;
    case 'useHero': return s.heroByPlayer[p] !== 'beth' && !s.counters.heroUsed;
    case 'useGun': return !s.counters.gunUsed;
    case 'spendSample': return s.tokens.sample.holders[p] > 0;
    case 'endTurn': return true;
  }
}
```

Для `getAvailableActions(p)` получаем кандидатов из текущих зон. Перебираем карты руки для `playCard`, занятые места рынка для `buy`, паразитов и сектор для `attack`, игроков по порядку для `heal`. Добавляем четыре действия без параметров и фильтруем через `allowed`. При вопросе только адресату доступны ответы, после окончания все получают пустой список.

При прямом `submit` сначала проверяем вид действия и точную форму его параметров. Для обычного действия повторно вызываем `allowed` с одним кандидатом. Например, если по прежней цене можно купить новую карту на том же месте, запрос с идентификатором старой карты всё равно отклоняется. Предварительный запрос вариантов не требуется.

```ts
const move = (cardId: CardId, fromZoneId: ZoneId, toZoneId: ZoneId): BuiltinEffect =>
  ({ kind: 'moveCard', cardId, fromZoneId, toZoneId, position: 'top' });
const add = (playerId: PlayerId, resourceId: string, delta: number): BuiltinEffect =>
  ({ kind: 'changeResource', playerId, resourceId, delta });
const count = (key: string, delta: number, cardId?: CardId): BuiltinEffect =>
  ({ kind: 'changeCounter', key, delta, ...(cardId ? { cardId } : {}) });
const token = (from: PlayerId | null, to: PlayerId | null): BuiltinEffect =>
  ({ kind: 'moveToken', tokenId: 'sample', from, to, amount: 1 });

function effects(s: S, playerId: PlayerId, a: ParkAction): E[] {
  const take: E = { kind: 'takeOne', playerId };
  switch (a.kind) {
    case 'playCard': return [{ kind: 'play', playerId, cardId: a.cardId }];
    case 'buy': return [{ kind: 'buyCard', buyerId: playerId, cardId: a.cardId }];
    case 'attack': return [{ kind: 'strike', playerId, cardId: a.cardId }];
    case 'heal': return [add(playerId, 'heal', -1), add(a.targetId, 'health', 1)];
    case 'spendSample': return [{ kind: 'spend', playerId }];
    case 'useGun': return [count('gunUsed', 1), take];
    case 'useHero': {
      const hero = s.heroByPlayer[playerId];
      const use = count('heroUsed', 1);
      if (hero === 'rick') return [use, add(playerId, 'attack', 1), add(playerId, 'samples', 1)];
      if (hero === 'morty') return [use, take];
      if (hero === 'summer') return [use, { kind: 'dissect', playerId }];
      throw Error('hero');
    }
    case 'endTurn': return [];
  }
}
```

Функции `move`, `add`, `count` и `token` только создают описания [встроенных эффектов](engine-design.md#встроенные-эффекты-и-эффекты-игры). Для `changeCounter` отсутствие `cardId` указывает на счётчик партии. В `moveToken` значение `null` обозначает общий запас. Имена этих параметров рабочие.

Каждая атака тратит одну единицу и наносит один урон. Каждое лечение тратит одну единицу и восстанавливает одно здоровье. Лечить можно себя или раненого союзника в сознании. Обязательных трат перед `endTurn` нет. Между списанием лечения и восстановлением здоровья в этом каталоге никто не реагирует. Вся команда откатывается при ошибке.

## Розыгрыш и реакции

После `playCard` операция `play` перемещает копию из руки в `play` и публикует `cardPlayed`. Срабатывает только способность этой копии. Для победы над паразитом источником остаётся побеждённая карта, которая к моменту реакции уже в сбросе. Идентификатор источника в событии позволяет найти её без обхода всех зон.

| Факт игры | Кто реагирует | Что ставится перед оставшейся очередью |
|---|---|---|
| `cardPlayed(playerId, cardId)` | Разыгранная копия | Результат `onPlay` |
| `cardPurchased(buyerId, cardId)` | Никто в этом наборе | Только запись о покупке |
| `enemyDefeated(playerId, cardId)` | Побеждённая копия | Награда, затем `spawn` |
| `sectorClosed(cardId, result)` | Никто | Запись о прохождении или захвате |
| `sectorOpened(cardId)` | Новая локация | Для «Ядра» два `spawn` подряд |

```ts
function onPlay(s: S, p: PlayerId, c: CardId): E[] {
  switch (def(s, c)) {
    case 'ap-swipe': return [add(p, 'attack', 1)];
    case 'ap-vial': return [add(p, 'samples', 1)];
    case 'ap-bandage': return [add(p, 'heal', 1)];
    case 'ap-serum': return [add(p, 'heal', 2)];
    case 'ap-armor': return [add(p, 'attack', 1), add(p, 'heal', 1)];
    case 'ap-laser': return [add(p, 'attack', 2)];
    case 'ap-gadget': return [add(p, 'attack', 1), add(p, 'samples', 1)];
    case 'ap-scalpel': return [{ kind: 'dissect', playerId: p }];
    case 'ap-intern': return [{ kind: 'takeOne', playerId: p }, { kind: 'grantSample', playerId: p }];
    default: throw Error('unplayable');
  }
}
function onDefeat(s: S, p: PlayerId, c: CardId): E[] {
  const reward: E[] = [];
  if (def(s, c) === 'ap-mite') reward.push({ kind: 'grantSample', playerId: p });
  if (def(s, c) === 'ap-organ') reward.push(add(p, 'samples', 2));
  return [...reward, { kind: 'spawn' }];
}
```

В `CardDefinition.abilities` для сыгранных карт и паразитов достаточно одной `triggered`-способности с подходящим `on`. Ниже показана привязка для «Стажёра». Аналогично связываются `enemyDefeated` с `onDefeat` и `sectorOpened` с выставлением паразитов. Начальный состав «Входа» уже выставлен в `setup`, повторного события открытия при создании нет.

```ts
const playAbility = {
  id: 'whenPlayed', kind: 'triggered', on: 'cardPlayed',
  scope: 'eventCard',
  effects: ({ state, source, event }: PlayContext) => onPlay(state, event.playerId, source.id),
} as const;
```

В [согласованном механизме способностей](abilities.md#реакция-на-событие) `scope: 'eventCard'` выбирает копию, указанную в событии. `PlayContext` соответствует `Reaction<ParkState, 'cardPlayed'>` и содержит состояние, копию, её текущую зону и событие. Игровые функции получают данные для чтения. Находящийся в игре «Стажёр» не даёт повторной награды за следующий ход, розыгрыш второго «Стажёра», восстановление из снимка или перемешивание. Если между добором и наградой израсходовали последний жетон, `grantSample` увидит пустой запас.

## Рынок и добор

**Покупка.** При 4 единицах `samples` Боря выбирает «Стажёра» из `slot3`. Одна операция списывает 4, отправляет карту в его сброс, назначает владельца и заполняет то же место при наличии карты. Все реакции видят уже пополненный рынок. Жетоны и размер руки пока не меняются. Нельзя купить закрытую карту, даже зная её идентификатор.

**«Вскрытие».** И способность Саммер, и купленная карта используют [одну операцию](engine-design.md#вскрытие-от-очереди-до-результата). Верх закрытого рынка определяется один раз при исполнении. В первом «Вскрытии» контрольной партии туда попадает «Лазерный резак» ценой 3. Он уходит в изгнание, Боря получает 3 атаки. Открытый ряд сохраняется. Пустая колода даёт 1 атаку.

```ts
function buyCard(s: S, p: PlayerId, c: CardId) {
  const slot = offer(s, c);
  if (!slot || pool(s, p).samples < cost(s, c)) throw Error('buy');
  const changes: BuiltinEffect[] = [
    add(p, 'samples', -cost(s, c)), move(c, slot, p + ':discard'),
    { kind: 'setCardOwner', cardId: c, ownerId: p },
  ];
  if (ids(s, 'market').length)
    changes.push({ kind: 'draw', fromZoneId: 'market', toZoneId: slot });
  return { changes, events: [{ kind: 'cardPurchased', buyerId: p, cardId: c }] };
}

function dissect(s: S, p: PlayerId) {
  const c = ids(s, 'market').at(-1);
  const changes = c ? [move(c, 'market', 'banished')] : [];
  changes.push(add(p, 'attack', c ? Math.max(1, cost(s, c)) : 1));
  return { changes };
}

function drawOne(s: S, from: ZoneId, to: ZoneId, discard: ZoneId) {
  const changes: BuiltinEffect[] = [];
  if (!ids(s, from).length) {
    if (!ids(s, discard).length) return { changes };
    for (const c of ids(s, discard)) changes.push(move(c, discard, from));
    changes.push({ kind: 'shuffle', zoneId: from });
  }
  changes.push({ kind: 'draw', fromZoneId: from, toZoneId: to });
  return { changes };
}
```

`drawOne` описывает **один** добор из личной колоды, колоды осложнений или паразитов. Если колода пуста, её сброс переносится в прежнем порядке, перемешивается генератором партии и только затем берётся верхняя карта. При двух пустых зонах изменений нет. Для личного добора пяти карт выполняются пять самостоятельных `takeOne`. Колода может иссякнуть между второй и третьей картой. Осложнения текущего хода остаются в `revealed`, поэтому не попадают в перемешивание посреди раскрытия.

У рынка и локаций нет повторного перемешивания. Единственный способ освободить занятое место рынка — покупка с немедленным пополнением. «Вскрытие» уменьшает закрытую колоду. Поэтому в допустимой позиции с непустой колодой все места заняты и при уборке дополнительных доборов рынка не возникает.

## Урон и выбор карты

Урон героя ограничен его текущим здоровьем. При падении до нуля в той же операции сбрасываем руку, временные карты и ресурсы. Постоянные союзники и жетоны остаются. Оглушённый не получает дальнейший урон и лечение. Если оглушены не все, оставшиеся осложнения разрешаются. «Лихорадка» может ударить других участников, а «Заражение» — захватить сектор.

```ts
function clear(s: S, p: PlayerId): BuiltinEffect[] {
  const changes: BuiltinEffect[] = [];
  for (const z of [p + ':hand', p + ':play']) {
    for (const c of ids(s, z)) {
      if (z === p + ':play' && cards[def(s, c)].data.stays) continue;
      changes.push(move(c, z, p + ':discard'));
    }
  }
  for (const k of ['attack', 'samples', 'heal']) {
    if (pool(s, p)[k]) changes.push(add(p, k, -pool(s, p)[k]));
  }
  return changes;
}
function hurt(s: S, p: PlayerId, n: number): BuiltinEffect[] {
  const hp = pool(s, p).health;
  if (!hp) return [];
  return [add(p, 'health', -Math.min(n, hp)), ...(hp <= n ? clear(s, p) : [])];
}

function resolveEvent(s: S, index: number) {
  const p = active(s), hand = ids(s, p + ':hand');
  switch (def(s, ids(s, 'revealed')[index])) {
    case 'ap-spasm': return { changes: hurt(s, p, 1) };
    case 'ap-fever': return { changes: s.order.flatMap(q => hurt(s, q, 1)) };
    case 'ap-infestation': return spawn(s);
    case 'ap-collapse': {
      if (!hand.length) return { changes: hurt(s, p, 2) };
      const source = ids(s, 'revealed')[index];
      const options = hand.map(c => ({ id: source + '/' + c, label: cards[def(s, c)].name,
        effects: [move(c, p + ':hand', p + ':discard')] }));
      if (options.length === 1) return { changes: options[0].effects };
      return { decision: { kind: 'single' as const, playerId: p, prompt: 'Сбросьте карту', options } };
    }
    default: throw Error('event');
  }
}
```

Здесь `resolveEvent` получает индекс в уже открытом ряду. У первых трёх видов осложнений сразу есть результат. Для «Отказа системы» с несколькими картами результатом служит описание вопроса. `Match` выдаёт новый идентификатор через `nextId`. Применённые шаги не возвращаются в очередь. Идентификатор варианта связывает две открытые копии — осложнение и карту руки. Например, `c28/c40` означает сброс «Пробирки» `c40` по требованию `c28`. Клиент передаёт полученный идентификатор целиком.

В [коротком примере](engine-design.md#анатомический-парк) у героя 10 здоровья и две карты. «Ядро» наносит 1 урон. Оба осложнения открыты. Вопрос о сбросе останавливает игру на 9 здоровья. В очереди остаются `resolveEvent(1)` и три проверки `enemyHit`. После выбора «Спазм», «Клещ» и «Ползун» оставляют 6 здоровья. Третье место пусто.

## Паразиты и локации

```ts
function closeSector(s: S, result: 'done' | 'lost') {
  const c = ids(s, 'sector')[0];
  const changes = [move(c, 'sector', result)];
  for (const e of [...ids(s, 'active')].reverse()) {
    if (damage(s, e)) changes.push(count('damage', -damage(s, e), e));
    changes.push(move(e, 'active', 'defeated'));
  }
  const next = ids(s, 'locations').at(-1);
  if (next) changes.push(move(next, 'locations', 'sector'));
  const events = [{ kind: 'sectorClosed', cardId: c, result },
    ...(next ? [{ kind: 'sectorOpened', cardId: next }] : [])];
  return { changes, events };
}

function spawn(s: S) {
  return ids(s, 'active').length === 3 ? closeSector(s, 'lost')
    : drawOne(s, 'parasites', 'active', 'defeated');
}

function strike(s: S, p: PlayerId, c: CardId) {
  const enemy = ids(s, 'active').includes(c);
  if ((!enemy && ids(s, 'sector')[0] !== c) || !pool(s, p).attack) throw Error('target');
  const hp = cards[def(s, c)].data.health!;
  const changes = [add(p, 'attack', -1), count('damage', 1, c)];
  if (damage(s, c) + 1 < hp) return { changes };
  if (enemy) {
    changes.push(count('damage', -hp, c), move(c, 'active', 'defeated'));
    return { changes, events: [{ kind: 'enemyDefeated', cardId: c, playerId: p }] };
  }
  const closed = closeSector(s, 'done');
  return { changes: [...changes, ...closed.changes], events: closed.events };
}
```

- **Победа над паразитом.** Урон достигает здоровья. В той же операции карта уходит в `defeated` с обнулённым уроном. Факт `enemyDefeated` даёт ровно одну награду по шаблону и одну замену в конце ряда. Сброс может тут же перемешаться и вернуть ту же копию полностью здоровой. Выход во время действий сам по себе не запускает атаку.
- **Захват.** При трёх занятых местах проверяем вместимость до взятия четвёртой карты. Оставшиеся паразиты отправляются в сброс с конца ряда. У каждого снимается урон. Событий победы над ними нет, награды и замены за них не полагаются.
- **Новый сектор.** После закрытия «Входа» `sectorOpened` добавляет двух паразитов «Ядра» перед продолжением текущей фазы. Если захват вызван «Заражением», оба могут атаковать в этот же ход. Начальный урон «Ядра» и два новых осложнения ждут следующего хода. Если «Вход» пройден во время действий, оставшуюся атаку можно сразу потратить на «Ядро».

## Обработчики эффектов

Одна функция ниже объединяет ветви `resolve` для чтения. В конфигурации каждому виду соответствует своя пара `validate` и `resolve(ctx, effect)`. Для `play`, `strike` и `buyCard` проверяются идентификаторы игрока и карты. Для `resolveEvent` допустим индекс 0 или 1, для `enemyHit` — от 0 до 2. Остальные виды принимают ровно параметры из `ParkEffect`. Правила исполнения дополнительно проверяют текущие зоны и ресурсы.

```ts
function resolve(s: S, e: ParkEffect) {
  switch (e.kind) {
    case 'play': return {
      changes: [move(e.cardId, e.playerId + ':hand', e.playerId + ':play')],
      events: [{ kind: 'cardPlayed', playerId: e.playerId, cardId: e.cardId }],
    };
    case 'buyCard': return buyCard(s, e.buyerId, e.cardId);
    case 'dissect': return dissect(s, e.playerId);
    case 'strike': return strike(s, e.playerId, e.cardId);
    case 'spawn': return spawn(s);
    case 'spend': return { changes: [token(e.playerId, null), add(e.playerId, 'attack', 1)] };
    case 'grantSample': return { changes: s.tokens.sample.supply ? [token(null, e.playerId)] : [] };
    case 'takeOne': return drawOne(s, e.playerId + ':deck', e.playerId + ':hand', e.playerId + ':discard');
    case 'reveal': return drawOne(s, 'events', 'revealed', 'spent');
    case 'resolveEvent': return resolveEvent(s, e.index);
    case 'coreHit': return { changes: hurt(s, active(s), 1) };
    case 'enemyHit': {
      const c = ids(s, 'active')[e.index];
      return { changes: c ? hurt(s, active(s), cards[def(s, c)].data.attack!) : [] };
    }
    case 'tidy': {
      const changes = clear(s, e.playerId);
      for (const k of ['heroUsed', 'gunUsed'] as const)
        if (s.counters[k]) changes.push(count(k, -1));
      for (const c of ids(s, 'revealed')) changes.push(move(c, 'revealed', 'spent'));
      return { changes };
    }
  }
}
```

Результат `changes` содержит только встроенные изменения. `Match` последовательно проверяет их на рабочей копии. После успеха он записывает факты изменений и дополнительные `events`. Реакции помещаются перед хвостом очереди, сохраняя объявленный порядок. Внутри `changes` пауз нет. Так покупка неделима, а между добором «Стажёра» и выдачей жетона реакции допустимы.

Вызовы `spawn(s)` и `closeSector(s, ...)` внутри функций выше вычисляют описание одной операции. Они не вызывают `submit` и не исполняют очередь. В частности, постановка двух `spawn` за открытие «Ядра» происходит только по опубликованному факту. Верх рынка, количество жетонов и текущий ряд читаются при исполнении соответствующего эффекта.

## Результат партии

```ts
function outcome(s: S): Outcome | null {
  if (s.order.every(p => !pool(s, p).health)) return { kind: 'defeat', reason: 'all-stunned' };
  const hasCore = (z: ZoneId) => ids(s, z).some(c => def(s, c) === 'ap-core');
  if (hasCore('done')) return { kind: 'victory', reason: 'coreCleared',
    winnerIds: [s.order[0], ...s.order.slice(1)] };
  if (hasCore('lost')) return { kind: 'defeat', reason: 'locations-overrun' };
  if (s.turn.phaseId === 'cleanup' && !s.queue.length && !s.pending &&
      s.turn.number === 18 * s.order.length) return { kind: 'defeat', reason: 'turn-limit' };
  return null;
}
```

`Match` проверяет итог после неделимой операции и постановки вызванных ею реакций, перед следующим шагом или переходом. Общая гибель команды или закрытие последней локации завершают игру сразу. Таймер проверяется только после полной уборки последнего игрока 18-го круга. Втроём это ход 54. Прохождение «Ядра» на этом ходу даёт победу до проверки времени.

| Положение | Результат |
|---|---|
| «Вход» пройден или захвачен, «Ядро» открыто | Партия продолжается, пока есть герой в сознании и хватает времени. |
| «Ядро» пройдено | `victory`, все игроки в `winnerIds`, включая оглушённых. |
| «Ядро» захвачено | `defeat` с причиной `locations-overrun`. |
| Здоровье всех участников равно нулю | `defeat` с причиной `all-stunned`. В одиночной игре достаточно одного оглушения. |
| Уборка последнего хода завершена, «Ядро» ещё открыто | `defeat` с причиной `turn-limit`. |

Для победы предложен код `coreCleared`. В прежнем движке использовался `all-locations-cleared`, хотя победить можно и после захвата «Входа». Условие победы сохранено. При записи итога `Match` очищает очередь и вопрос. Дальнейшие команды возвращают `matchFinished`.

## Представление игрока

Руки, сбросы и сыгранные карты открыты всей команде. Для закрытых колод сообщаем только размеры. Игроки видят локацию, ряд паразитов, открытые осложнения, места рынка, здоровье, временные ресурсы и жетоны. Запросить действия за другого игрока через его представление нельзя. Человек и ИИ получают одинаковые данные за одно место.

```ts
function view(s: S, viewerId: PlayerId) {
  const d = s.pending;
  const decision = !d ? null : d.kind === 'single' && d.playerId === viewerId
    ? { status: 'choose', decisionId: d.id, prompt: d.prompt,
        options: d.options.map(({ id, label }) => ({ id, label })) }
    : { status: 'waiting', playerId: active(s) };
  const open = (z: ZoneId) => ids(s, z).map(id => ({
    id, definitionId: def(s, id), damage: damage(s, id),
  }));
  const players = s.order.map(id => ({
    id, name: s.players[id].name, heroId: s.heroByPlayer[id], resources: { ...pool(s, id) },
    samplesHeld: s.tokens.sample.holders[id], hand: open(id + ':hand'), play: open(id + ':play'),
    discard: open(id + ':discard'), deckSize: ids(s, id + ':deck').length,
  }));
  return structuredClone({
    viewerId, players, turn: s.turn, round: round(s), counters: s.counters, decision,
    supply: s.tokens.sample.supply, outcome: s.outcome, history: publicHistory(s.history),
    zones: { market: slots.map(z => open(z)[0] ?? null), sector: open('sector')[0] ?? null,
      parasites: open('active'), events: open('revealed'), done: open('done'), lost: open('lost'),
      remaining: Object.fromEntries(['market', 'parasites', 'events', 'locations']
        .map(z => [z, ids(s, z).length])) },
  });
}
```

`publicHistory` строит новые записи из разрешённых полей событий. Для пяти фактов игры выше это их вид, публичная карта, при наличии действующий игрок, покупатель или результат закрытия. Для сводки угроз можно показывать открытые осложнения, источник и фактическую потерю здоровья. Внутренние перемещения при перемешивании, порядок колод, `seed`, `rng`, `nextId`, `queue` и последствия ответов исключены. Нельзя включать начальное значение генератора и в публичный идентификатор партии.

Проверка видимости перед «Вскрытием» меняет местами две закрытые карты рынка. В обоих случаях должны совпасть представление, история, доступные действия и публичная ошибка при попытке купить закрытую карту. После «Вскрытия» результат может различаться.

## Сохранение и восстановление

Сохраняем полную независимую копию `ParkState`. Загружать можно перед обычным действием, на вопросе и после завершения. Сначала `Match` выполняет [общие проверки](engine-design.md#matchstate-и-snapshot). Затем `validateState` проверяет ограничения именно этой игры.

| Что проверяем | Когда отклоняем снимок |
|---|---|
| Игроки и ход | От 1 до 4 участников, у каждого ровно один известный уникальный герой. Отклоняем неверную команду, неизвестную фазу, номер за пределами `1…18N` или активного игрока, отличного от `order[(number - 1) % N]`. |
| Каталог и зоны | Нарушен состав копий по таблицам, одна карта встречается дважды или потеряна, вид карты не подходит зоне, личный владелец не совпадает. Покупки учитываем у нового владельца. |
| Рынок и сектор | В одном месте рынка две карты, есть пустое место при непустой колоде, в ряду больше трёх паразитов, нарушен порядок локаций либо в незавершённой партии отсутствует текущий сектор. |
| Здоровье и урон | Нецелые значения, отрицательные ресурсы, здоровье выше 10, оглушённый с картами в руке или временными ресурсами, побеждённый паразит с уроном в сбросе, активная цель с уроном не меньше её здоровья. |
| Жетоны и счётчики | Числа жетонов нецелые или отрицательные, неизвестен держатель, сумма запаса и всех держателей отличается от 8. Признаки использования выходят за пределы 0 и 1. |
| Пауза | Неверный адресат, источник, вариант, эффект даже в невыбранной ветви или продолжение очереди. Без вопроса и итога управление может ожидаться только в фазе действий живого героя. |
| Итог | Публичный результат противоречит положению «Ядра», здоровью команды или лимиту. Победители отличаются от полного состава. Остался вопрос или незавершённая очередь. |

Одна из проверок приложения приведена целиком. В этой игре единственная точка ожидания внутри угроз — «Отказ системы». После него остаются неразрешённые осложнения и три проверки мест паразитов. `sameData` сравнивает значения структурно, сохраняя порядок массивов. Проверка заново строит допустимые варианты по открытым картам без расхода идентификаторов и без применения эффектов.

```ts
function checkPause(s: S) {
  const d = s.pending, p = active(s);
  if (!d) {
    if (s.queue.length || (!s.outcome && s.turn.phaseId !== 'action')) throw Error('queue');
    return;
  }
  if (s.outcome || d.kind !== 'single' || d.playerId !== p || s.turn.phaseId !== 'threat')
    throw Error('pending');
  const opened = ids(s, 'revealed'), hand = ids(s, p + ':hand');
  const i = opened.findIndex(c => d.options[0]?.id === c + '/' + hand[0]);
  if (opened.length !== (core(s) ? 2 : 1) || i < 0 ||
      def(s, opened[i]) !== 'ap-collapse' || hand.length < 2) throw Error('source');
  const expected = afterReveal(opened.length, i + 1);
  const result = resolveEvent(s, i);
  if (!('decision' in result) || !sameData(d.options, result.decision.options) ||
      d.prompt !== result.decision.prompt || !sameData(s.queue, expected)) throw Error('continuation');
}
```

`restoreMatch` не раздаёт карты, не читает историю как команды и не вызывает заново вход в фазу. Состояние вопроса уже содержит `decisionId` в поле `pending.id`. Принятый ответ удаляет этот вопрос и ставит только выбранные эффекты перед хвостом. При немедленном втором вопросе выдаётся новый идентификатор. Другой игрок, устаревший ответ и попытка действовать вместо ответа получают `invalidAction` без изменений.

При внутренней ошибке или превышении [лимита автоматических шагов](engine-design.md#защита-от-бесконечных-реакций) возвращается `ruleError`. Откат охватывает весь текущий `submit` вместе с журналом, `rng`, `nextId` и выбором. Если первый ответ уже привёл ко второму вопросу, ошибка второго ответа восстанавливает именно второй вопрос. При создании партии ошибочная подготовка не выдаёт приложению частично созданный `Match`.

## Сборка игры

Для сборки нужны каталоги и привязки к [конфигурации Game](engine-design.md#расширение-game). Таблицы выше задают все карты. `actions` связывает виды обычных действий с проверками формы, перечислением кандидатов, `allowed` и `effects`. `effectHandlers` связывает каждый вид `ParkEffect` с проверкой параметров и вызовом `resolve(ctx.state, effect)`. `events` проверяет пять дополнительных фактов и определяет видимые поля журнала. `validateState` собирает проверки из таблицы, включая `checkPause`. В примере опущен повторяющийся код этих привязок.

```ts
const park = new Game<ParkState>({
  name: 'Анатомический парк',
  playerCount: { min: 1, max: 4 },
  cards,
  resources: {
    health: { id: 'health', name: 'Здоровье' },
    attack: { id: 'attack', name: 'Атака' },
    samples: { id: 'samples', name: 'Образцы' },
    heal: { id: 'heal', name: 'Сыворотка' },
  },
  phases: {
    threat: { id: 'threat', name: 'Угрозы' },
    action: { id: 'action', name: 'Действия' },
    cleanup: { id: 'cleanup', name: 'Уборка' },
  },
  setup, actions, effectHandlers, events, advance, outcome, view, validateState,
});
```

Пример приложения использует первый доступный вариант только для демонстрации вызова. В контрольной партии ниже указан точный выбор на каждом шаге. Идентификатор Ани получаем по [предложенной привязке места](public-api.md#место-игрока) в исходном списке. Передавать полный снимок клиенту игрока не требуется.

```ts
const match = park.createMatch({
  seed: 115,
  players: [
    { name: 'Аня', heroId: 'rick' },
    { name: 'Боря', heroId: 'summer' },
    { name: 'Вера', heroId: 'beth' },
  ],
});
const anya = playerIdForSeat(0);
const screen = match.getView(anya);
const options = match.getAvailableActions(anya);
if (options[0]) {
  const result = match.submit(anya, options[0]);
  if (!result.ok) throw Error(result.code);
}
const saved = JSON.stringify(match.save());
const resumed = park.restoreMatch(JSON.parse(saved));
const current = resumed.getView(anya);
const finalResult = resumed.outcome;
```

## Контрольная партия

[В файле JSON](examples/anatomy-park-match.json) записана партия троих игроков. Команда проходит оба сектора за **12 личных ходов и 134 команды**, включая пять ответов на вопросы. Два хода полностью автоматические. На седьмом у Ани есть только ответ на осложнение. Оглушение лишает её обычных действий.

| Ход | Игрок | Осложнения | Что произошло | Урон локации к концу хода |
|---:|---|---|---|---|
| 1 | Аня | Заражение | Покупает «Лазерный резак», побеждает «Клеща» четырьмя атаками. Полученный жетон тратит на удар по сектору. На замену выходит «Ползун». | Вход 1/14 |
| 2 | Боря | Спазм | «Вскрытие» изгоняет второй «Лазерный резак». Покупает первого «Стажёра» за 4. | Вход 6/14 |
| 3 | Вера | Лихорадка | Лечит Борю, покупает «Защитный костюм». | Вход 9/14 |
| 4 | Аня | Заражение | Тратит пять атак на «Вход», затем ещё две на уже открытое «Ядро». | Ядро 2/18 |
| 5 | Боря | Отказ системы, Спазм | Сбрасывает «Бинт», переживает атаки с 1 здоровьем. Покупает второго «Стажёра». | Ядро 5/18 |
| 6 | Вера | Спазм, Лихорадка | «Лихорадка» оглушает Борю. Вера лечит себя. | Ядро 7/18 |
| 7 | Аня | Заражение, Отказ системы | Сбрасывает «Бинт». В ряду три паразита. Аня оглушена, у Веры 2 здоровья. | Ядро 7/18 |
| 8 | Боря | Лихорадка, Отказ системы | Восстанавливается, сбрасывает «Пробирку», разыгрывает двух «Стажёров», лечит Веру и тратит оба жетона. | Ядро 11/18 |
| 9 | Вера | Две «Лихорадки» | Оглушена во время угроз. Игра автоматически переходит к Ане. | Ядро 11/18 |
| 10 | Аня | Два «Отказа системы» | Восстанавливается, сбрасывает две карты по очереди, дважды лечит Борю. | Ядро 16/18 |
| 11 | Боря | Два «Спазма» | Оглушён. Оба «Стажёра» остаются в игре. | Ядро 16/18 |
| 12 | Вера | Спазм, Лихорадка | Восстанавливается, лечит себя и Аню, наносит последние два удара. | Ядро 18/18 |

Итог — `victory` с причиной `coreCleared`. У Ани 5 здоровья, у Бори 0, у Веры 4. Победили все трое. Все восемь жетонов в запасе. Оба сектора в `done`. Игра заканчивается на последней атаке, без `endTurn`, добора или угроз следующего игрока.

### Два вопроса подряд

На десятом ходу Аня восстанавливает 10 здоровья, получает 1 урон от «Ядра». Обе карты уже открыты. В `revealed` находятся `c28` и `c30`. Генератор равен `671928383`.

| Момент | Рука Ани | Вопрос | Что осталось в очереди |
|---|---|---|---|
| После первого «Отказа» | `c34, c1, c35, c38, c40` | `d63`, пять вариантов | `resolveEvent(1)` и три `enemyHit` |
| После `choose(d63, c28/c40)` | `c34, c1, c35, c38` | `d64`, четыре варианта | Три `enemyHit` |
| После сохранения и загрузки | Те же четыре карты | Прежний `d64` | Те же три удара, у Ани 9 здоровья |
| После `choose(d64, c30/c34)` | `c1, c35, c38` | Нет | Очередь пуста. Удары на 1, 2 и 1 оставили 5 здоровья. Начались действия. |

Повтор `choose(d63, c28/c40)` в середине таблицы отклоняется. Даже если передать с `d63` карту, оставшуюся в руке, закрыть вопрос `d64` этим запросом нельзя. Если в снимке первого вопроса удалить `resolveEvent(1)`, варианты всё ещё указывают на `c28`. Поэтому проверка обнаружит пропущенное второе осложнение, хотя названия обеих карт совпадают.

### Как повторить проверку

Файл содержит входы и ожидаемые позиции. Для загрузки через `restoreMatch` нужен полноценный `save()`, полученный в ходе исполнения. Внешняя нумерация и генератор ниже заданы для воспроизводимости примера.

1. Взять `initial.options`. Места получают `p1`…`p3`. Общий `nextId` начинается с 1. Создание карты выдаёт `c` с текущим числом и увеличивает счётчик. Для вопроса используется префикс `d` и тот же счётчик. После подготовки 59 карт, следующий номер 60. `initial.definitions` связывает копии с шаблонами, `initial.zones` содержит непустые зоны до первых угроз.
2. Перемешивать массив от последнего индекса `i` до 1 включительно. Перед каждым обменом обновлять `rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0`. Менять местами элементы `i` и `Math.floor(rng * (i + 1) / 4294967296)`. Начальное значение 115. Следовать порядку `setup`, при повторном перемешивании — `drawOne`.
3. Выполнить первые угрозы. Для каждой записи `turns` сверить `before`, затем по порядку передать `submissions` как `submit(playerId, action)`. Дополнительное `beforeChoice` сверяется до ответа. После последней команды записи сверить `after`. Это ближайшая позиция, в которой управление возвращено приложению. Полностью автоматические ходы 9 и 11 не требуют фиктивных команд. В `skippedActions` показаны три пропуска фазы действий перед уборкой, включая ход 7.
4. В позициях `health` следует порядку мест, пары в `sector` и `parasites` содержат идентификатор и накопленный урон. `events` — открытые осложнения, `supply` — остаток жетонов. Для проверки восстановления сохранить позицию перед командой, загрузить в независимую партию и передать ей тот же остаток команд. Сравнить полные конечные состояния, включая историю, `rng` и `nextId`.

## Что проверено

[Интеграционный тест](../apps/anatomy-park/test/anatomy-park.test.ts) воспроизводит все 134 команды через реальный `Match`, проверяет восстановление перед каждой командой и соответствие кнопок стола доступным действиям. [Тесты правил](../apps/anatomy-park/test/park.test.ts) охватывают все размеры команды, восстановление, покупки, жетоны и исходы партии.

Ниже приведены результаты отдельной модели, на которой проверяли проект до реализации пакета.

- В контрольной партии проверены все 134 команды. Из каждой позиции перед командой восстановлена независимая копия через JSON. После оставшихся команд совпали полное состояние, история модели, итог, `rng` и `nextId`. Для всех пяти вопросов проверены другие варианты ответа, отказы на чужие и повторные команды, повреждённая ветвь и обрезанная очередь.
- Отдельно проверены пустой рынок при «Вскрытии», недоступный жетон, сохранение жетона при оглушении, одна и ноль карт при «Отказе системы», пример с 9 и 6 здоровья, скрытая перестановка рынка, повторная покупка и повторное применение пушки или героя.
- Проверены замена паразита с перемешиванием сброса, захват переполненного сектора, победа после потери «Входа», захват «Ядра» и обе развязки на границе 18 кругов.
- Для составов из 1–4 героев выполнено по 128 партий с начальными значениями от 1 до 128. Брали первые `N` мест из списка «Рик, Саммер, Бет, Морти». Всего 39 137 команд. Во всех партиях проверялись сохранность карт и жетонов, владельцы, очередность и остановки на вопросах. Простейшая стратегия выиграла 5 раз, проиграла 212 раз из-за оглушения команды и 295 раз из-за захвата «Ядра». Это проверка достижимости исходов. Для оценки баланса нужны другие стратегии и отдельные критерии.

Стратегия для повторения прогона сначала сбрасывает «Бинт», при его отсутствии «Пробирку», иначе первую карту руки. В фазе действий она использует героя, пушку, играет карты по порядку, лечит героя с наименьшим здоровьем среди допустимых целей и тратит жетоны. Затем покупает доступные карты в порядке предпочтения «Стажёр», «Лазерный резак», «Вскрытие», «Защитный костюм», «Полевой гаджет», «Сыворотка». На первых двух ходах до первой победы над паразитом атакует первого доступного «Клеща», иначе бьёт сектор. После каждой команды выбор начинается с начала. При равенстве берётся первая цель в порядке зоны или мест. Если ничего из перечисленного недоступно, игрок заканчивает ход.

## Выводы для API

1. **Остаётся один источник состояния.** Важные для игры различия выражаются зоной, владельцем, ресурсом, счётчиком или запасом жетонов. Из собственных полей нужен только выбор героя. Отдельные сущности для рынка, предмета, оглушения и номера круга не понадобились.
2. **Операция и продолжение разделены.** Покупка даёт один согласованный результат. Розыгрыш, награда и замена допускают реакции между шагами. Указание копии-источника в событии особенно полезно для побеждённого паразита, уже покинувшего ряд.
3. **Переходы согласованы для обеих игр.** [План](match-execution.md#контракты-правил) связывает новый `turn` с операциями входа. Оглушение команды проверяется сразу, истечение времени — после уборки. [Настраиваемый предел](match-execution.md#лимит-автоматических-шагов) по умолчанию составляет 1 024 шага за вызов.
