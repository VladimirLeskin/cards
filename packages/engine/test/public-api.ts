// Compiled against the package declarations. Never executed.
import * as engine from '@deckforge/engine'
import type { Action, GameConfig, Match, MatchState, MatchView } from '@deckforge/engine'
import { durakConfig, type DurakMatchState } from './fixtures/durak.js'
import { parkConfig, type ParkState } from './fixtures/park.js'

const game = new engine.Game(durakConfig)
const match: Match<DurakMatchState> = game.restoreMatch({} as unknown)
const raw: unknown = {}
if (engine.isAction(durakConfig, raw)) match.submit('p1', raw)
const actions: readonly Action<DurakMatchState>[] = match.getAvailableActions('p1')
if (actions[0]) match.submit('p1', actions[0])
const keys: Record<keyof typeof engine, true> = { Game: true, GameError: true, isAction: true, playerIdForSeat: true }

// @ts-expect-error only Game may create a match
new engine.Match()
// @ts-expect-error no internal module imports
import { execute } from '@deckforge/engine/src/runtime/execution.js'
// @ts-expect-error service types are private
import type { Api } from '@deckforge/engine'
// @ts-expect-error unsupported action
match.submit('p1', { kind: 'buy', cardId: 'c1' })
// @ts-expect-error missing cardId
match.submit('p1', { kind: 'attack' })
// @ts-expect-error snapshots and positions are deeply read-only
match.save().zones.deck!.cardIds.pop()
// @ts-expect-error handler table cannot omit kinds
const missing: GameConfig<DurakMatchState>['actions'] = { take: durakConfig.actions.take }
// @ts-expect-error rules cannot replace engine fields
const illegal: engine.Changes<ParkState> = { changes: [], fields: { queue: [] } }
// @ts-expect-error state and contract are linked
const wrong: GameConfig<DurakMatchState> = parkConfig
type Reserved = MatchState<never, { action: { kind: 'choose' }; event: never; cardData: object; view: MatchView }>
// @ts-expect-error choose is reserved
const clash: GameConfig<Reserved> = {} as GameConfig<MatchState>
