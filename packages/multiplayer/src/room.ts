export type RoomStatus = {
  team: string[]; bots: string[]; host: string; me: string; present: string[]; started: boolean
}

export type Frame<View = { log: readonly string[] }, Settings extends object = {}, Animation extends object = {}> = {
  status: RoomStatus & Settings
  revision: number
  view?: View
} & Partial<Animation>

type Setup<Settings> = {
  team: readonly string[]
  host: string
  settings: Settings
  bots?: ReadonlySet<string>
  started?: boolean
  revision?: number
}

// The host keeps the game private. The transport identifies a seat before an
// adapter sees a command. Only the adapter knows which moves that seat may make.
export abstract class HostedRoom<View, Settings extends object = {}, Animation extends object = {}> {
  private readonly team: string[]
  private readonly settings: Settings
  private readonly present: Set<string>
  protected readonly bots: ReadonlySet<string>
  readonly host: string
  private running: boolean
  private revision: number
  private planned: { seat: number; id: string } | undefined

  protected constructor({ team, host, settings, bots = new Set(), started = false, revision = 0 }: Setup<Settings>) {
    if (!team.includes(host) || bots.has(host) || team.length - bots.size < 2 ||
      new Set(team).size !== team.length || [...bots].some(id => !team.includes(id)))
      throw Error('Нужны ведущий и хотя бы один гость на разных местах')
    if (!Number.isSafeInteger(revision) || revision < 0 || (!started && revision !== 0))
      throw Error('Некорректная версия комнаты')
    this.host = host
    this.team = [...team]
    this.bots = new Set(bots)
    this.settings = settings
    this.present = new Set([host])
    this.running = started
    this.revision = revision
  }

  get guests() { return this.team.filter(id => id !== this.host && !this.bots.has(id)) }
  get ready() { return this.present.size === this.team.length - this.bots.size }
  get started() { return this.running }

  setPresent(id: string, online: boolean) {
    if (!this.guests.includes(id)) return
    if (online) this.present.add(id)
    else this.present.delete(id)
  }

  start() {
    if (!this.ready || this.started) return false
    this.running = true
    return true
  }

  protected abstract apply(seat: number, moveId: string): boolean
  protected abstract project(seat: number, animate: boolean): { view: View } & Partial<Animation>
  protected abstract snapshot(): unknown

  play(id: string, revision: number, moveId: string) {
    if (!this.started || !this.ready || !this.present.has(id) || revision !== this.revision) return false
    return this.commit(this.team.indexOf(id), moveId)
  }

  // Bot policy belongs to the adapter. Both paths count accepted commands,
  // including decisions that have not yet produced a public event.
  protected botMove(): { seat: number; id: string } | undefined { return undefined }
  get botTurn() {
    if (!this.started || !this.ready || !this.bots.size) return false
    this.planned ??= this.botMove()
    return !!this.planned && this.bots.has(this.team[this.planned.seat]!)
  }
  playBot() {
    if (!this.botTurn || !this.planned) return false
    return this.commit(this.planned.seat, this.planned.id)
  }

  private commit(seat: number, id: string) {
    if (!this.apply(seat, id)) return false
    this.planned = undefined
    this.revision++
    return true
  }

  frame(me: string, animate = false): Frame<View, Settings, Animation> {
    if (!this.present.has(me)) throw Error('Участник не подключён')
    const status = {
      ...this.settings, team: [...this.team], bots: [...this.bots], host: this.host, me,
      present: [...this.present], started: this.started,
    }
    const projection: { view?: View } & Partial<Animation> = this.started
      ? this.project(this.team.indexOf(me), animate) : {}
    return { ...projection, status, revision: this.revision }
  }

  // Only for the host's storage. Presence and animations do not survive reload.
  save() { return { host: this.host, started: this.started, party: this.snapshot() } }
}
