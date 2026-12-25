# Подкидной «Дурак» для двух игроков

Проект реализации на [API Deckforge](engine-design.md) от 24 декабря 2026 года. Одна партия — одна раздача. Вся логика игры помещается в конфигурацию `Game<DurakMatchState>`. У партии пять зон, три фазы, четыре вида действий и одно собственное поле. Способности карт, собственные эффекты и `Decision` для этой версии не понадобились.

[Правила](#правила-раздачи) · [Модель](#карты-и-зоны) · [Ход](#ход-и-право-действовать) · [Действия](#четыре-действия) · [Итог](#завершение-атаки-и-партии) · [Видимость](#представление-игрока) · [Снимок](#сохранение-и-проверка) · [Сборка](#сборка-игры) · [Проверка](#контрольная-партия)

Для реализации принят [общий цикл исполнения партии](match-execution.md#дурак). Функции `durakSetup`, `durakPlan` и `durakAdvance` связывают исходные примеры ниже с общими контрактами. Правила раздачи и контрольные команды сохраняются.

## Правила раздачи

Из [ранее разобранного сценария](engine-design.md#подкидной-дурак) сохраняем двух игроков, подкидывание по одной карте после отбоя предыдущей и немедленное закрытие атаки после «беру». Перевода нет. Номер хода меняется после всей атаки, включая подкидывания.

Для полноты примера приняты следующие условия. Раздачу, старшинство и добор сверили с [описанием правил на Pagat](https://www.pagat.com/beating/podkidnoy_durak.html). Варианты с дополнительным подкидыванием после «беру» и обменом козырной шестёрки здесь не используются.

- В колоде 36 карт четырёх мастей. Ранги по возрастанию — 6, 7, 8, 9, 10, валет, дама, король, туз.
- Раздаём по одной карте по очереди до шести на руке у каждого. Следующая карта открывается и кладётся под колоду. Она входит в оставшиеся 24 карты. Её масть становится козырной.
- Первым заходит владелец младшего козыря на руках. При отсутствии козырей в обеих руках выбираем первого генератором партии. Публикуем, кто начинает. Показывать младший козырь не требуется.
- Начинать можно с любой карты. Побить карту можно старшей картой той же масти. Некозырную карту также можно побить любым козырем. Защитник вправе взять весь стол, даже если у него есть подходящая карта.
- Подкидывать можно по рангу любой карты на столе, включая карты защиты. Лимит с первого хода — шесть атакующих карт и не больше, чем было у защитника в начале атаки.
- После «бито» карты уходят в закрытый отбой, заходит бывший защитник. После «беру» весь стол переходит защитнику, снова заходит прежний атакующий. Оба сначала добирают до шести, прежний атакующий первым.
- После закрытия атаки и добора выигрывает тот, у кого не осталось карт. Если обе руки пусты, фиксируем ничью. Условие окончания проверяется при пустой колоде. Турнирный счёт и следующие раздачи находятся за пределами партии.

## Карты и зоны

Дальше приведены связанные фрагменты TypeScript для приложения. Типы сущностей взяты из [проекта движка](engine-design.md#согласованные-решения). Сигнатуры локальных функций отражают исходный пример. Для подключения к конфигурации игры используются [общие контракты исполнения](match-execution.md#контракты-правил).

```ts
type Suit = 'clubs' | 'diamonds' | 'hearts' | 'spades';
type Face = { suit: Suit; rank: number };
interface DurakMatchState extends MatchState {
  readonly trumpSuit: Suit;
}

type S = DurakMatchState;
const suits: Suit[] = ['clubs', 'diamonds', 'hearts', 'spades'];
const symbol = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠' };
const ranks = ['6', '7', '8', '9', '10', 'В', 'Д', 'К', 'Т'];
const cards: Record<string, CardDefinition & { data: Face }> = {};

for (const suit of suits) {
  ranks.forEach((name, i) => {
    const rank = i + 6;
    const id = suit + '-' + rank;
    cards[id] = {
      id, name: name + symbol[suit], data: { suit, rank },
      tags: [], text: '', abilities: [],
    };
  });
}
```

| Ключ в `zones` | Назначение | Порядок |
|---|---|---|
| `deck` | Колода добора | Снизу вверх. Открытый козырь по индексу 0, добираем с конца |
| `hand:anya` | Рука Ани | `ownerId = 'anya'` |
| `hand:borya` | Рука Бори | `ownerId = 'borya'` |
| `table` | Текущая атака | Атака, защита, атака, защита и так далее |
| `discard` | Отбой | Закрытые пары, в игру не возвращаются |

Идентификаторы игроков в таблице приведены для примера. По одному экземпляру каждого шаблона, каждая копия находится ровно в одной зоне. Владелец указан у руки. У экземпляра карты постоянного владельца нет. Когда защитник забирает карты, достаточно переместить их в его руку. Сортировка руки на экране не меняет порядок в состоянии.

```ts
const hand = (p: PlayerId) => 'hand:' + p;
const ids = (s: S, z: ZoneId) => s.zones[z].cardIds;
const face = (s: S, c: CardId) => cards[s.cards[c].definitionId].data;
const attacker = (s: S) => s.turn.playerIds[0];
const other = (s: S, p: PlayerId) => s.order[0] === p ? s.order[1] : s.order[0];
const defender = (s: S) => other(s, attacker(s));
```

## Подготовка партии

`createMatch({ players, seed })` проверяет число участников и создаёт их записи с уникальными идентификаторами и пустыми `resources`. Для подготовки предлагаем дать правилу исходный порядок игроков и две функции партии. `nextCardId()` резервирует идентификатор через `nextId`. `shuffle(items)` возвращает перемешанную копию с использованием того же генератора, что и эффект `shuffle`. Их результаты и расход генератора фиксирует `Match`. Подготовка работает с новыми локальными данными.

```ts
type DealContext = {
  order: readonly [PlayerId, PlayerId];
  nextCardId(): CardId;
  shuffle<T>(items: readonly T[]): T[];
};

function setup(ctx: DealContext) {
  const [a, b] = ctx.order;
  const copies: S['cards'] = {};
  const all = Object.keys(cards).map(definitionId => {
    const id = ctx.nextCardId();
    copies[id] = { id, definitionId, counters: {} };
    return id;
  });
  const deck = ctx.shuffle(all);
  const aHand: CardId[] = [], bHand: CardId[] = [];
  for (let i = 0; i < 6; i++) {
    aHand.push(deck.pop()!);
    bHand.push(deck.pop()!);
  }
  deck.unshift(deck.pop()!);
  const data = (id: CardId) => cards[copies[id].definitionId].data;
  const trumpSuit = data(deck[0]).suit;
  const low = (h: CardId[]) => Math.min(...h.map(data)
    .filter(c => c.suit === trumpSuit).map(c => c.rank));
  const x = low(aHand), y = low(bHand);
  const first = x < y ? a : y < x ? b : ctx.shuffle(ctx.order)[0];

  const zones: S['zones'] = {
    deck: { id: 'deck', kind: 'drawPile', cardIds: deck },
    [hand(a)]: { id: hand(a), kind: 'hand', ownerId: a, cardIds: aHand },
    [hand(b)]: { id: hand(b), kind: 'hand', ownerId: b, cardIds: bHand },
    table: { id: 'table', kind: 'play', cardIds: [] },
    discard: { id: 'discard', kind: 'discard', cardIds: [] },
  };
  return { cards: copies, zones, trumpSuit,
    turn: { number: 1, playerIds: [first], phaseId: 'lead' } };
}
```

Уникальность карт исключает равенство младших козырей. Если у обоих нет козырей, `Math.min` от пустого списка даёт `Infinity`, которое используется только для сравнения и в снимок не попадает. `Match` сохраняет `players`, `order`, обновлённые `rng` и `nextId`, объединяет их с результатом подготовки. Начальные `history` и `queue` пусты, `pending` и `outcome` равны `null`. Повторная загрузка снимка не вызывает `setup`.

## Ход и право действовать

`turn.playerIds[0]` обозначает атакующего до конца хода. Пока он ждёт ответа, решения принимает второй игрок. `pending` остаётся равным `null`.

```mermaid
flowchart TD
    L["lead · первый заход"] -->|attack| D["defend · ответ защитника"]
    D -->|defend| T["throwIn · подкинуть или сказать «бито»"]
    T -->|attack| D
    D -->|take| B["Весь стол в руку защитника"]
    T -->|finish| F["Весь стол в отбой"]
    B --> R["Добор до шести. Атакующий первым"]
    F --> R
    R --> Q{"Кто остался без карт?"}
    Q -->|Одна или обе руки пусты| E["Победа или ничья"]
    Q -->|Оба с картами| N["Новый ход. После взятия атакующий прежний, после отбоя меняется"]
    N --> L
```

| Фаза | Кто отвечает | Разрешённые действия | Стол в момент ожидания |
|---|---|---|---|
| `lead` | Атакующий | `attack(cardId)` | Пустой |
| `defend` | Защитник | `defend(cardId)` или `take` | Последняя карта ещё не побита |
| `throwIn` | Атакующий | `attack(cardId)` или `finish` | Одна или несколько закрытых пар |

«Беру» и «бито» — полноценные действия. Когда защитнику нечем бить, ему всё равно нужно сказать «беру». Когда атакующему нечего добавить, он говорит «бито». Автоматическое закрытие в зависимости от состава чужой руки раскрыло бы часть закрытых сведений. Для простоты даже на шестой паре остаётся явное «бито».

## Четыре действия

```ts
type DurakAction =
  | { kind: 'attack'; cardId: CardId }
  | { kind: 'defend'; cardId: CardId }
  | { kind: 'take' }
  | { kind: 'finish' };

function beats(cover: Face, target: Face, trump: Suit) {
  return cover.suit === target.suit
    ? cover.rank > target.rank
    : cover.suit === trump;
}

function allowed(s: S, p: PlayerId, a: DurakAction): boolean {
  if (s.outcome || s.pending || s.queue.length) return false;
  const phase = s.turn.phaseId;
  const t = ids(s, 'table');
  const defending = phase === 'defend';
  if (p !== (defending ? defender(s) : attacker(s))) return false;
  if (a.kind === 'take') return defending;
  if (a.kind === 'finish') return phase === 'throwIn';
  if (!ids(s, hand(p)).includes(a.cardId)) return false;

  const card = face(s, a.cardId);
  if (a.kind === 'defend') {
    return defending && beats(card, face(s, t[t.length - 1]), s.trumpSuit);
  }
  if (phase === 'lead') return true;
  return phase === 'throwIn' && t.length < 12
    && ids(s, hand(defender(s))).length > 0
    && t.some(id => face(s, id).rank === card.rank);
}
```

После каждой пары защитник потратил ровно одну карту. В фазе `throwIn` проверка «меньше шести пар и у защитника ещё есть карты» точно воспроизводит исходный лимит. Отдельно запоминать размер руки при заходе не требуется.

Для `getAvailableActions(p)` создаём кандидатов только из собственной руки игрока и фильтруем через `allowed`. Для прямого `submit(p, action)` проверяем форму и применяем тот же `allowed` к одному запросу. До чтения карты проверяем право игрока действовать и принадлежность карты руке. Для чужого, неизвестного или устаревшего идентификатора ответ одинаков — `invalidAction` без изменений.

### Перемещения и добор

Все действия раскладываются в два встроенных эффекта. `moveCard` переносит известную копию. `draw` берёт верх на момент выполнения. Сначала планируем перенос всего стола. Для «беру» при расчёте добора учитываем размер руки защитника **после** получения стола. Сверх шести карты остаются у игрока.

```ts
function move(cardId: CardId, fromZoneId: ZoneId, toZoneId: ZoneId): Effect {
  return { kind: 'moveCard', cardId, fromZoneId, toZoneId, position: 'top' };
}

function effects(s: S, p: PlayerId, a: DurakAction): Effect[] {
  if (a.kind === 'attack' || a.kind === 'defend') {
    return [move(a.cardId, hand(p), 'table')];
  }

  const t = ids(s, 'table');
  const to = a.kind === 'take' ? hand(defender(s)) : 'discard';
  const plan = t.map(id => move(id, 'table', to));
  let left = ids(s, 'deck').length;
  for (const who of [attacker(s), defender(s)]) {
    const z = hand(who);
    const size = ids(s, z).length + (z === to ? t.length : 0);
    const count = Math.min(left, Math.max(0, 6 - size));
    for (let i = 0; i < count; i++) {
      plan.push({ kind: 'draw', fromZoneId: 'deck', toZoneId: z });
    }
    left -= count;
  }
  return plan;
}
```

В этом варианте нет реакций, меняющих руки между доборами. Один `submit` выполняет план до конца. Если колода содержит одну карту и обоим не хватает двух, прежний атакующий получает последнюю карту. Защитник в этом случае ничего не добирает. Если добавить способности, меняющие колоду при доборе, расчёт числа следующих доборов придётся перенести на момент их исполнения.

### Описание действий для Game

Один обработчик на вид действия. Вызов `candidates` используется только при перечислении. Внешняя команда проходит `validate` до проверки позиции. Движок выбирает обработчик по собственному ключу таблицы, неизвестные имена отклоняются. Лишние параметры, в том числе переданный внутри команды `playerId`, запрещены.

```ts
function actionRule(kind: DurakAction['kind']) {
  const withCard = kind === 'attack' || kind === 'defend';
  return {
    validate(value: unknown): value is DurakAction {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
      const a = value as Record<string, unknown>;
      if (!Object.hasOwn(a, 'kind') || a.kind !== kind) return false;
      return withCard
        ? Object.keys(a).length === 2 && Object.hasOwn(a, 'cardId')
          && typeof a.cardId === 'string'
        : Object.keys(a).length === 1;
    },
    candidates(s: S, p: PlayerId): DurakAction[] {
      if (!s.order.includes(p)) return [];
      if (kind === 'take' || kind === 'finish') return [{ kind }];
      return ids(s, hand(p)).map(cardId => ({ kind, cardId }));
    },
    allowed, effects,
  };
}

const actions = {
  attack: actionRule('attack'),
  defend: actionRule('defend'),
  take: actionRule('take'),
  finish: actionRule('finish'),
};
```

## Завершение атаки и партии

Здесь важен порядок вызовов. Для этой игры `Match` вызывает `outcome` **после всей очереди** и до `advance`. Если получен итог, номер последнего хода и фаза его последнего действия сохраняются. Иначе `advance` предлагает новый `Turn` или возвращает `null`, когда пора ждать ввода. Применяет результат сам `Match`.

```ts
function outcome(s: S): Outcome | null {
  if (s.queue.length || s.pending || ids(s, 'table').length || ids(s, 'deck').length)
    return null;
  const empty = s.order.filter(p => ids(s, hand(p)).length === 0);
  if (empty.length === 2) return { kind: 'draw', reason: 'bothOut' };
  if (empty.length === 1) {
    return { kind: 'victory', winnerIds: [empty[0]], reason: 'outOfCards' };
  }
  return null;
}

function advance(s: S): Turn | null {
  const { number, phaseId } = s.turn;
  const a = attacker(s);
  const n = ids(s, 'table').length;
  if (n === 0) {
    if (phaseId === 'lead') return null;
    const next = phaseId === 'defend' ? a : defender(s);
    return { number: number + 1, playerIds: [next], phaseId: 'lead' };
  }
  const nextPhase = n % 2 === 1 ? 'defend' : 'throwIn';
  return phaseId === nextPhase ? null
    : { number, playerIds: [a], phaseId: nextPhase };
}
```

Пустой стол после `defend` возможен только при «беру», после `throwIn` только при «бито». Этого достаточно для выбора следующего атакующего. При непустом столе новая фаза определяется числом карт. На старте и при очередном запросе представления повторных переходов нет. Для этой игры поля `lastAction`, `defenderId`, `attackLimit`, `round` и отдельная фаза добора избыточны.

## Представление игрока

В примере используются [согласованные события перемещения и добора](builtin-effects.md#перемещение-и-добор). В журнале показываем открытые розыгрыши, одно сообщение о результате каждой атаки и факты добора. Лицо закрытой карты видит только получатель. Последнюю карту колоды до добора видели оба игрока. При доборе с верха её можно узнать по исходному индексу 0, даже если партия уже загружена из снимка. Отдельная ссылка в состоянии не требуется.

```ts
function view(s: S, viewerId: PlayerId) {
  const deck = ids(s, 'deck');
  const show = (c: CardId) => ({ id: c, ...face(s, c) });
  const players = s.order.map(id => ({ id, name: s.players[id].name }));
  const hands = s.order.map(id => {
    const h = ids(s, hand(id));
    return id === viewerId
      ? { ownerId: id, count: h.length, cards: h.map(show) }
      : { ownerId: id, count: h.length };
  });
  const history: object[] = [];
  let collecting = false;
  for (const e of s.history) {
    if (e.kind === 'cardMoved' && e.fromZoneId === 'table') {
      if (!collecting) history.push(e.toZoneId === 'discard'
        ? { kind: 'beaten' } : { kind: 'taken', to: e.toZoneId });
      collecting = true;
      continue;
    }
    collecting = false;
    if (e.kind === 'cardMoved' && e.toZoneId === 'table') {
      history.push({ kind: 'played', from: e.fromZoneId, ...face(s, e.cardId) });
    } else if (e.kind === 'cardDrawn') {
      const exposed = e.fromZoneId === 'deck' && e.fromIndex === 0;
      history.push(exposed || e.toZoneId === hand(viewerId)
        ? { kind: 'drawn', to: e.toZoneId, ...face(s, e.cardId) }
        : { kind: 'drawn', to: e.toZoneId });
    }
  }
  return {
    viewerId, players, trumpSuit: s.trumpSuit, turn: s.turn,
    actingPlayerId: s.outcome ? null :
      s.turn.phaseId === 'defend' ? defender(s) : attacker(s),
    zones: {
      hands, table: ids(s, 'table').map(show),
      deck: { count: deck.length, bottom: deck.length ? show(deck[0]) : null },
      discard: { count: ids(s, 'discard').length },
    },
    history, decision: null, outcome: s.outcome,
  };
}
```

`Match.getView` проверяет участника и отделяет результат от живого состояния, включая вложенные поля `turn` и `outcome`. Формат `zones` здесь относится к представлению «Дурака». В снимке это по-прежнему словарь зон. После последнего добора `bottom` равен `null`, а `trumpSuit` остаётся. Соперник не получает список идентификаторов чужой руки, порядок колоды, внутренние события или состояние генератора. ИИ пользуется теми же `getView` и `getAvailableActions`.

## Сохранение и проверка

В точке возврата управления `pending === null` и `queue` пуста. Сохранять можно после захода, каждого отбоя и подкидывания, после «беру» и «бито», а также после завершения. Восстановление не раздаёт карты заново и не вызывает `advance`. Сначала движок выполняет [общие проверки](engine-design.md#проверки-при-восстановлении). Затем `validateState` проверяет ограничения именно этой раздачи.

```ts
function validateState(s: S): void {
  const check = (ok: boolean, path: string) => {
    if (!ok) throw new Error('Invalid snapshot at ' + path);
  };
  check(s.order.length === 2 && new Set(s.order).size === 2
    && Object.keys(s.players).length === 2, 'order');
  check(s.turn.playerIds.length === 1 && s.order.includes(attacker(s))
    && Number.isSafeInteger(s.turn.number) && s.turn.number > 0, 'turn');
  check(s.pending === null && s.queue.length === 0, 'pending/queue');
  check(suits.includes(s.trumpSuit), 'trumpSuit');
  const [a, b] = s.order;
  const expected = ['deck', 'table', 'discard', hand(a), hand(b)];
  check(Object.keys(s.zones).length === 5 &&
    expected.every(z => Object.hasOwn(s.zones, z)), 'zones');
  for (const p of s.order) {
    const z = s.zones[hand(p)];
    check(z.kind === 'hand' && z.ownerId === p, hand(p));
  }
  for (const [id, kind] of Object.entries({
    deck: 'drawPile', table: 'play', discard: 'discard'
  })) check(s.zones[id].kind === kind && s.zones[id].ownerId === undefined, id);
  const copies = Object.values(s.cards);
  const all = expected.flatMap(z => ids(s, z));
  check(copies.length === 36 && new Set(copies.map(c => c.definitionId)).size === 36
    && copies.every(c => c.ownerId === undefined), 'cards');
  check(all.length === 36 && new Set(all).size === 36
    && all.every(id => Object.hasOwn(s.cards, id)), 'zones.cardIds');
  const deck = ids(s, 'deck'), t = ids(s, 'table');
  check(deck.length <= 24 && (!deck.length || face(s, deck[0]).suit === s.trumpSuit),
    'deck');
  check(ids(s, 'discard').length % 2 === 0, 'discard');
  const n = t.length, covered = Math.floor(n / 2);
  const d = ids(s, hand(defender(s))).length;
  check(Math.ceil(n / 2) <= Math.min(6, d + covered), 'attackLimit');
  for (let i = 0; i < n; i++) {
    const f = face(s, t[i]);
    if (i % 2) check(beats(f, face(s, t[i - 1]), s.trumpSuit), 'cover');
    else if (i > 0) check(t.slice(0, i).some(c => face(s, c).rank === f.rank),
      'throwIn');
  }
  const phase = s.turn.phaseId;
  const empty = s.order.filter(p => ids(s, hand(p)).length === 0);
  if (s.outcome) {
    check(n === 0 && !deck.length && (phase === 'defend' || phase === 'throwIn'),
      'finished');
    if (s.outcome.kind === 'victory') {
      check(empty.length === 1 && s.outcome.reason === 'outOfCards'
        && s.outcome.winnerIds.length === 1 && s.outcome.winnerIds[0] === empty[0],
        'winnerIds');
    } else {
      check(empty.length === 2 && s.outcome.kind === 'draw'
        && s.outcome.reason === 'bothOut', 'outcome');
    }
    if (phase === 'defend') check(d > 0, 'take');
    return;
  }
  check(n > 0 || empty.length === 0, 'outcome');
  check(phase === (n === 0 ? 'lead' : n % 2 ? 'defend' : 'throwIn'), 'phaseId');
  if (deck.length) check(d + covered >= 6 &&
    ids(s, hand(attacker(s))).length + Math.ceil(n / 2) >= 6, 'handSize');
}
```

Проверка итоговой позиции сопоставляет записанный результат с размерами рук. Она не исполняет эффекты и не меняет итог. При пустой колоде допустимость масти проверяется по списку мастей. Восстановить её по произвольной оставшейся карте нельзя. Проверки выявляют нарушения структуры и правил позиции, но сами по себе не доказывают подлинность файла сохранения.

## Сборка игры

Сигнатуры выше уточняют [точки расширения Game](engine-design.md#расширение-game). В примере `playerCount` задаётся границами, каталоги — словарями. Для раздачи не нужно создавать подкласс.

```ts
const durak = new Game<DurakMatchState>({
  name: 'Подкидной дурак',
  playerCount: { min: 2, max: 2 },
  cards,
  resources: {},
  phases: {
    lead:    { id: 'lead',    name: 'Заход' },
    defend:  { id: 'defend',  name: 'Защита' },
    throwIn: { id: 'throwIn', name: 'Подкидывание' },
  },
  setup, actions, advance, outcome, view, validateState,
});
```

### Вызовы приложения

В примере используется [предложенная привязка места](public-api.md#место-игрока). Индекс берётся из исходного списка участников. Кто заходит первым, определяют правила раздачи.

Пример первого захода и восстановления перед ответом. Для демонстрации берём первый разрешённый заход. В контрольной партии ниже карты выбирались по отдельному правилу. После создания используем выданные игрой идентификаторы. В доверенном приложении хранится весь снимок. Клиенту игрока передаются только его собственные представление и варианты действий.

```ts
const match = durak.createMatch({
  seed: 42, players: [{ name: 'Аня' }, { name: 'Боря' }],
});
const p1 = playerIdForSeat(0);
const p2 = playerIdForSeat(1);
const first = match.getAvailableActions(p1).length ? p1 : p2;
const second = first === p1 ? p2 : p1;
const attack = match.getAvailableActions(first)[0];
if (!attack) throw new Error('В начале раздачи ожидается заход');
const accepted = match.submit(first, attack);
if (!accepted.ok) throw new Error(accepted.code);

const saved = JSON.stringify(match.save());
const resumed = durak.restoreMatch(JSON.parse(saved));
const screen = resumed.getView(second);
const responses = resumed.getAvailableActions(second);
```

После каждой принятой команды приложение заново получает доступные действия и представление нужного участника. При `invalidAction` текущая позиция сохраняется, при `ruleError` движок откатывает вызов. При `outcome !== null` экран показывает итог. Последующий `submit` возвращает `matchFinished`.

### Две ветви из одной позиции

Из [прежнего примера](engine-design.md#подкидной-дурак) берём пустую колоду, козырь ♥, руки Ани 7♣, 9♦, 8♦ и Бори 9♣, 6♥, 8♠. Остальные 30 карт в отбое. Это отдельно заданная контрольная позиция.

| Команда | Стол после команды | Что доступно дальше |
|---|---|---|
| Аня — `attack(7♣)` | 7♣ | Боря может побить 9♣, побить 6♥ или взять. Сохраняем партию. |
| Боря — `defend(8♠)` | 7♣ | Ошибка. Все три допустимых ответа прежние. |
| Боря — `defend(9♣)` | 7♣, 9♣ | Аня может подкинуть 9♦ по рангу карты защиты или сказать «бито». |
| Аня — `attack(9♦)` | 7♣, 9♣, 9♦ | Боря может побить 6♥ или взять. |
| Боря — `defend(6♥)` | 7♣, 9♣, 9♦, 6♥ | У Ани осталась 8♦. Доступно только «бито». |
| Аня — `finish` | Пусто | Новый ход Бори. У него 8♠, у Ани 8♦, в отбое 34 карты. |
| Боря — `attack(8♠)`, Аня — `take` | Пусто | Боря победил. У Ани 8♦ и 8♠. |

Если восстановить снимок после 7♣ и сразу выбрать `take`, у Бори будет четыре карты, у Ани две. Аня начнёт следующий ход. В первой ветви результат и отбой не изменятся.

## Контрольная партия

[Данные раздачи и все 58 вызовов submit](examples/durak-match.json) позволяют воспроизвести пример без привязки к алгоритму перемешивания. Файл содержит обе руки и порядок колоды. Он предназначен для проверки в доверенной среде.

- `cards` сопоставляет идентификаторы копий с шаблонами. В этом примере `nextCardId()` выдаёт `c1`, …, `c36` в порядке создания шаблонов.
- `shuffledTopFirst` — полная последовательность от верха до раздачи. При воспроизведении тестовая `shuffle` для колоды возвращает её копию в обратном порядке. В рабочей партии перемешивание обеспечивает движок.
- `initial` показывает ожидаемые руки и порядок добора от верха после переноса козыря под колоду. `turns[].submissions` содержит отдельные аргументы `playerId` и `action`. После каждой атаки сверяем добор, размер колоды, размеры рук и итог с `expected`.
- Это журнал входов и ожидаемых результатов для теста. Для обычного сохранения и загрузки используется `match.save()`.

Аня получила 6♦, 7♥, 9♦, 10♦, Д♥, 10♥. Боря получил 9♣, К♣, 6♣, К♠, Т♥, 10♠. Открыта Д♦. Козырь ♦, у Ани 6♦, поэтому она начинает. Тестовый игрок выбирает младшую допустимую некозырную карту, затем младший допустимый козырь. При равном ранге сохраняет порядок руки. Говорит «беру» или «бито», когда других вариантов нет.

В колонке «Стол» пара записана как атака / защита. Одиночная карта в конце осталась непобитой. В последней колонке указаны размеры рук Ани и Бори после всех перемещений и добора.

| Ход | Заходит | Стол | Решение | Добор Ани | Добор Бори | Колода | Руки А / Б |
|---:|---|---|---|---|---|---:|---:|
| 1 | Аня | 7♥ / Т♥ | Бито | Д♠ | 8♠ | 22 | 6 / 6 |
| 2 | Боря | 6♣ / 6♦ | Бито | 8♣ | 7♣ | 20 | 6 / 6 |
| 3 | Аня | 8♣ / 9♣ · 9♦ | Беру | 6♥, К♦ | — | 18 | 6 / 8 |
| 4 | Аня | 6♥ / 9♦ | Бито | В♥ | — | 17 | 6 / 7 |
| 5 | Боря | 7♣ / 10♦ · 10♠ / Д♠ | Бито | К♥, В♠ | Т♣ | 14 | 6 / 6 |
| 6 | Аня | 10♥ | Беру | 7♠ | — | 13 | 6 / 7 |
| 7 | Аня | 7♠ / 8♠ | Бито | 8♦ | — | 12 | 6 / 6 |
| 8 | Боря | 8♣ / 8♦ | Бито | 8♥ | Т♠ | 10 | 6 / 6 |
| 9 | Аня | 8♥ / 10♥ | Бито | 9♥ | 6♠ | 8 | 6 / 6 |
| 10 | Боря | 6♠ / В♠ | Бито | Д♣ | 9♠ | 6 | 6 / 6 |
| 11 | Аня | 9♥ | Беру | В♦ | — | 5 | 6 / 7 |
| 12 | Аня | В♥ | Беру | Т♦ | — | 4 | 6 / 8 |
| 13 | Аня | Д♥ | Беру | 10♣ | — | 3 | 6 / 9 |
| 14 | Аня | 10♣ / К♣ · К♥ | Беру | 7♦, В♣ | — | 1 | 6 / 11 |
| 15 | Аня | В♣ / К♣ · В♦ | Беру | Д♦ | — | 0 | 5 / 13 |
| 16 | Аня | Д♣ / К♣ · Д♦ | Беру | — | — | 0 | 3 / 15 |
| 17 | Аня | 7♦ / В♦ | Бито | — | — | 0 | 2 / 14 |
| 18 | Боря | 9♣ / К♦ · 9♠ / Т♦ | Бито | — | — | 0 | 0 / 12 |

**Ход 3.** Боря отбился 9♣. Аня смогла подкинуть 9♦ именно по этой девятке. Боря взял все три карты. Аня добрала две и сохранила право захода.

**Ход 15.** После «беру» в колоде оставалась только открытая Д♦. Она ушла Ане. В начале хода 16 в представлении уже нет нижней карты, а масть ♦ продолжает действовать.

**Ход 18.** Боря зашёл 9♣. Аня побила К♦, Боря подкинул 9♠, Аня побила Т♦. Боря сказал «бито». У Ани нет карт, у Бори 12, в отбое 24. Итог — `{ kind: 'victory', winnerIds: ['anya'], reason: 'outOfCards' }`. Ход 19 не создаётся.

## Проверки и выводы для API

| Граничный случай | Ожидаемое поведение |
|---|---|
| На обеих руках нет козырей | Первый игрок выбирается из двоих генератором партии. Снимок сохраняет уже выбранного. |
| Защитник начинал с двумя картами | После двух отбоев дальнейшее подкидывание запрещено, даже если на руке атакующего есть подходящий ранг. |
| Шесть пар, у обоих остались карты | Седьмая атака запрещена. Остаётся «бито». |
| На руках по одной карте, колода пуста | После захода игра продолжается. Если защитник взял, победил атакующий. После успешного отбоя и «бито» — ничья. |
| В колоде один козырь, после закрытия стола на руках четыре и пять карт | Прежний атакующий добирает козырь первым, у обоих становится по пять. |
| Обменяли закрытую карту соперника с закрытой картой в колоде | При прежней публичной позиции своё представление и свои доступные действия остаются прежними. |
| Повреждён снимок | Повтор карты, неверная фаза, невозможное покрытие, неверная масть при открытом козыре или противоречивый итог приводят к отказу при загрузке. |

**Что проверено.** Фрагменты TypeScript проверены в строгом режиме по локальным описаниям проектируемых типов. В изолированной модели применялись функции из этого документа, два вида перемещений и тестовый генератор.

- Проверены все 5 040 сочетаний для отбоя — 36 атакующих карт, 35 возможных ответов и четыре козырные масти.
- На 256 раздачах проверены повторяемость подготовки и первый заход. В трёх раздачах у обоих участников не было козырей.
- При фиксированной стратегии 242 партии закончились победой одного из игроков и 14 вничью. Выполнено 15 030 действий. По этим числам нельзя судить о балансе игры.
- В 17 партиях перед каждым действием проверены сериализация и восстановление данных, совпадение представлений, доступных действий и итогового состояния. Всего проверено 1 054 позиции.
- Контрольная партия из JSON воспроизведена с проверкой допустимости каждой команды, добора, размеров рук, колоды и итога.

**Что уточняет пример.** Достаточно одного дополнительного поля `trumpSuit`. Для реализации API важно, чтобы `setup` мог использовать генератор и выделять идентификаторы, а `Match` позволял проверить итог после опустошения очереди и до перехода на новый ход. Полезно иметь единые проверки допустимости для перечисления и отправки действий. Отдельный `Board`, постоянный владелец каждой карты и эффекты «побить», «взять весь стол» или «объявить бито» движку для этой игры не нужны.

Разбор варианта принят. Согласованные [контракты исполнения](match-execution.md#контракты-правил) уточняют сигнатуры раннего примера. Проверка по настоящим `Game` и `Match` остаётся на этап реализации движка.
