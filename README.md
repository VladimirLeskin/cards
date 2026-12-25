# Deckforge

Deckforge — движок настольных карточных игр на TypeScript. Одно приложение задаёт правила одной игры и может вести несколько независимых партий. Движок отвечает за состояние, выполнение действий, события и восстановление партии.

Ядро находится в [`packages/engine`](packages/engine). В комплекте есть две проверочные игры без графического интерфейса. [«Дурак»](packages/engine/test/fixtures/durak.ts) показывает обычные ходы и закрытые руки. [«Анатомический парк»](packages/engine/test/fixtures/park.ts) добавляет реакции, совместные ресурсы и паузы для выбора.

## Пример

После сборки пакета из корня репозитория запустите `node --import tsx --input-type=module -` и передайте код через стандартный ввод. Для примера используется конфигурация из тестов.

```js
import { Game } from '@deckforge/engine'
import { durakConfig } from './packages/engine/test/fixtures/durak.ts'

const game = new Game(durakConfig)
const match = game.createMatch({
  seed: 1,
  players: [{ name: 'Аня' }, { name: 'Боря' }],
})
const player = match.save().turn.playerIds[0]
const [attack] = match.getAvailableActions(player)
console.log(match.submit(player, attack))

const restored = game.restoreMatch(JSON.parse(JSON.stringify(match.save())))
console.log(restored.getView(player))
```

Полный снимок хранит ведущий. Участнику передавайте только его представление и разрешённые действия. В сетевой игре идентификатор участника определяет доверенная часть приложения.

## Документация

- [Согласованные решения и открытые вопросы](docs/engine-design.md) — основной документ проекта.
- [Архитектура в LikeC4](docs/deckforge.c4) и [структура пакета](docs/engine-structure.md).
- [Публичный API и GameConfig](docs/public-api.md), [исполнение партии](docs/match-execution.md), [эффекты и события](docs/builtin-effects.md), [способности](docs/abilities.md).
- Правила и контрольные партии [подкидного «Дурака»](docs/durak.md) и [«Анатомического парка»](docs/anatomy-park.md). Команды и ожидаемые позиции хранятся в [docs/examples](docs/examples).
- [Переписка](docs/chat-transcript.md) и [контекст для продолжения проектирования](docs/continue-prompt.md).

## Локальная проверка

```sh
npm ci
npm test
npm run build
```

Проверено на Node.js 22.12. `npm test` собирает пакет, проверяет типы и запускает тесты Pages, ядра и обеих игр. Перед каждой из 192 команд тесты восстанавливают независимую партию и сверяют результаты.

`npm run build` собирает ESM и декларации в `packages/engine/dist/`, затем статическую страницу в `site/`. Публикация основной страницы и стендов пул-реквестов описана в [workflow GitHub Pages](.github/workflows/pages.yml).
