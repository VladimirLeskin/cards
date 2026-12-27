import type { CardDefinition } from './types/cards.js'
import type { CreateOptions, GameConfig, Rules, SubmitResult } from './types/config.js'
import type { Action, Api, Choose, MatchState, Outcome, PlayerId, ReadData, Snapshot, State, Tagged } from './types/state.js'
import { copyData, freeze, has, record, requireValid } from './runtime/data.js'
import { execute } from './runtime/execution.js'
import { configure, GameError, guard, isChoose, optionsFor, validAction } from './runtime/input.js'
import { shuffle } from './runtime/random.js'
import { restore, validateState, workingCopy } from './runtime/snapshot.js'

const rulesOf = Symbol('rules')

export class Game<S extends State = MatchState> {
  readonly [rulesOf]: Rules
  readonly name: string
  readonly playerCount: Readonly<Rules['playerCount']>
  readonly cards: Readonly<Record<string, CardDefinition<S>>>
  readonly resources: Rules['resources']
  readonly phases: Rules['phases']

  constructor(config: GameConfig<S>) {
    const rules = guard('invalidConfig', () => configure(config))
    this[rulesOf] = rules
    this.name = rules.name
    this.playerCount = rules.playerCount
    this.cards = rules.cards as unknown as typeof this.cards
    this.resources = rules.resources
    this.phases = rules.phases
  }

  createMatch(options: CreateOptions<S>): Match<S> {
    const rules = this[rulesOf]
    const { seats, seed } = guard('invalidOptions', () => optionsFor(rules, options))
    let preparing = true
    let nextId = 1
    const random = { rng: seed }
    const setup = () => {
      try {
        return rules.setup({
          seats, seed,
          nextCardId() {
            requireValid(preparing)
            return 'c' + nextId++
          },
          shuffle(items) {
            requireValid(preparing)
            return shuffle(random, items, rules.shuffleMode)
          },
        })
      } catch (error) {
        if (error instanceof GameError && error.code === 'invalidOptions') throw error
        throw new GameError('ruleError', ['setup'], { cause: error })
      } finally {
        preparing = false
      }
    }
    const initial = setup()
    return guard('ruleError', () => {
      const data = copyData(initial)
      requireValid(record(data))
      for (const field of ['history', 'pending', 'outcome', 'nextId', 'rng']) {
        requireValid(!Object.hasOwn(data, field), [field])
      }
      const state: State = {
        ...data, queue: data.queue === undefined ? [] : [...data.queue],
        nextId, rng: random.rng, outcome: null, pending: null, history: [],
      }
      validateState(rules, state, 'setup')
      requireValid(Object.keys(state.players).length === seats.length
        && seats.every(seat => state.players[seat.id]?.name === seat.name), ['players'])
      execute(rules, state)
      validateState(rules, freeze(state), 'commit')
      return new Match(this, state)
    })
  }

  restoreMatch(snapshot: unknown): Match<S> {
    return new Match(this, guard('invalidSnapshot', () => restore(this[rulesOf], snapshot)))
  }
}

function choices(s: State, playerId: string): Choose[] {
  const d = s.pending
  if (!d) return []
  const request = d.kind === 'single' ? d : d.requests.find(r => r.playerId === playerId && r.answerId === null)
  if (request?.playerId !== playerId) return []
  return request.options.map(o => ({ kind: 'choose', decisionId: d.id, optionId: o.id }))
}

function allowed(rules: Rules, s: State, playerId: string, a: Tagged): boolean {
  if (isChoose(a)) return choices(s, playerId).some(o =>
    o.decisionId === a.decisionId && o.optionId === a.optionId)
  if (s.pending) return false
  const result = rules.actions[a.kind]!.allowed(s, playerId, a)
  requireValid(typeof result === 'boolean')
  return result
}

class Match<S extends State = MatchState> {
  readonly #game: Game<S>
  #state: State
  #busy = false

  constructor(game: Game<S>, state: State) {
    this.#game = game
    this.#state = state
  }

  getView(playerId: PlayerId): ReadData<Api<S>['view']> {
    if (!has(this.#state.players, playerId)) throw new GameError('invalidPlayer')
    return guard('ruleError', () => {
      const view = copyData(this.#game[rulesOf].view(this.#state, playerId))
      requireValid(record(view) && view.viewerId === playerId)
      return view as ReadData<Api<S>['view']>
    })
  }

  getAvailableActions(playerId: PlayerId): readonly Action<S>[] {
    const s = this.#state
    if (!has(s.players, playerId)) throw new GameError('invalidPlayer')
    if (s.outcome) return []
    return guard('ruleError', () => {
      const rules = this.#game[rulesOf]
      const result: Tagged[] = choices(s, playerId)
      if (!s.pending) {
        for (const [kind, rule] of Object.entries(rules.actions)) {
          const candidates = freeze(copyData(rule.candidates(s, playerId)))
          requireValid(Array.isArray(candidates))
          for (const a of candidates) {
            requireValid(validAction(rules, a) && a.kind === kind)
            if (allowed(rules, s, playerId, a)) result.push(a)
          }
        }
      }
      return result as Action<S>[]
    })
  }

  submit(playerId: PlayerId, action: Action<S>): SubmitResult {
    if (this.#state.outcome) return { ok: false, code: 'matchFinished' }
    const invalid = { ok: false, code: 'invalidAction' } as const
    if (!has(this.#state.players, playerId)) return invalid
    if (this.#busy) return { ok: false, code: 'ruleError' }
    this.#busy = true
    try {
      const rules = this.#game[rulesOf]
      let input: unknown
      try { input = freeze(copyData(action)) } catch { return invalid }
      if (!validAction(rules, input) || !allowed(rules, this.#state, playerId, input)) return invalid
      const draft = workingCopy(this.#state)
      execute(rules, draft, { playerId, action: input })
      validateState(rules, freeze(draft), 'commit')
      this.#state = draft
      return { ok: true }
    } catch {
      return { ok: false, code: 'ruleError' }
    } finally {
      this.#busy = false
    }
  }

  save(): Snapshot<S> {
    return structuredClone(this.#state) as Snapshot<S>
  }

  get outcome(): ReadData<Outcome> | null {
    return structuredClone(this.#state.outcome)
  }
}

export type { Match }
