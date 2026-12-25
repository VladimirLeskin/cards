import type { Issue, Path } from '../types/config.js'

export class InvalidData extends Error {
  constructor(readonly path: Path) {
    super('Invalid value at ' + path.join('.'))
  }
}

export function requireValid(condition: unknown, path: Path = []): asserts condition {
  if (!condition) throw new InvalidData(path)
}

export function checked(path: Path, check: (issue: Issue) => boolean): void {
  let detail: Path | undefined
  const ok = check((...parts) => {
    detail ??= parts
    return false
  })
  requireValid(ok === true, [...path, ...detail ?? []])
}

export function record(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

export function text(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

export function only(value: object, ...keys: string[]): boolean {
  return Object.keys(value).every(key => keys.includes(key))
}

export function has<T>(table: Readonly<Record<string, T>> | undefined, id: unknown): id is string {
  return !!table && text(id) && Object.hasOwn(table, id)
}

export function numeric(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
    && (!Number.isInteger(value) || Number.isSafeInteger(value))
}

export function natural(n: unknown, min = 0): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= min
}

// JSON data must survive a round trip without dropping properties or
// retaining aliases between two independently mutable parts of the state.
export function copyData<T>(value: T, path: Path = [], allowCode = false): T {
  const ancestors = new Set<object>()
  function visit(v: unknown, at: Path): unknown {
    if (v === null || typeof v === 'string' || typeof v === 'boolean' || numeric(v)) return v
    if (allowCode && typeof v === 'function') return v
    requireValid(record(v) || Array.isArray(v), at)
    requireValid(!ancestors.has(v), at)
    ancestors.add(v)
    const array = Array.isArray(v)
    const keys = Reflect.ownKeys(v)
    if (array) requireValid(keys.length === v.length + 1, at)
    const result = array ? [] : {}
    for (const key of keys) {
      if (array && key === 'length') continue
      requireValid(typeof key === 'string', at)
      if (array) requireValid(String(+key) === key && natural(+key) && +key < v.length, at)
      const next = [...at, array ? +key : key]
      const entry = Object.getOwnPropertyDescriptor(v, key)!
      requireValid(entry.enumerable && 'value' in entry, next)
      Object.defineProperty(result, key, {
        value: visit(entry.value, next), enumerable: true, writable: true, configurable: true,
      })
    }
    ancestors.delete(v)
    return result
  }
  return visit(value, path) as T
}

export function freeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const item of Object.values(value)) freeze(item)
  }
  return value
}
