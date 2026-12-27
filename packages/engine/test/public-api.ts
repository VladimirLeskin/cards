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

type BoardState = { route: number[] }
type WithBoard<K extends string> = MatchState<{ kind: 'build' }, {
  action: never; event: never; cardData: object; view: MatchView; mutable: K
}> & { park: BoardState; readonly season: string }
type Park = WithBoard<'park'>
declare const boardCheck: engine.Check<BoardState>
declare const boardConfig: GameConfig<Park>
declare const ctx: engine.SetupContext<Park>
const originalSeed: number = ctx.seed
// @ts-expect-error the starting seed is immutable
ctx.seed = 1
const updates: engine.Changes<Park> = { changes: [], fields: { park: { route: [2] } } }
const checks: GameConfig<Park>['mutableFields'] = { park: boardCheck }
// @ts-expect-error mutable fields require all validators
const missingCheck: GameConfig<Park>['mutableFields'] = {}
// @ts-expect-error a validator must check the actual extension field type
const mismatchedCheck: GameConfig<Park>['mutableFields'] = { park: (v): v is number => typeof v === 'number' }
// @ts-expect-error a replacement must have the declared data type
const mismatchedData: engine.Changes<Park> = { changes: [], fields: { park: { route: ['x'] } } }
// @ts-expect-error only explicitly listed extension fields may change
const fixed: engine.Changes<Park> = { changes: [], fields: { season: 'summer' } }
// @ts-expect-error cannot register a base field
const illegalBase: GameConfig<WithBoard<'park' | 'queue'>> = boardConfig
// @ts-expect-error cannot register an undeclared field
const unknownField: GameConfig<WithBoard<'unknown'>> = boardConfig
// @ts-expect-error registration is unavailable without mutable
const undeclared: GameConfig<DurakMatchState> = { ...durakConfig, mutableFields: checks }
// @ts-expect-error immutable extension data cannot be mutated through a position
boardConfig.advance = s => { s.park.route.push(1); return null }
