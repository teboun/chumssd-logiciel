import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite'

export type SqlParam = SQLInputValue | boolean | undefined
export type NamedParams = Record<string, SqlParam>

export interface RunResult {
  changes: number
  lastInsertRowid: number
}

/**
 * Thin wrapper over Node's built-in SQLite driver (no native module to
 * rebuild for Electron). All SQL uses named parameters: `@name` in the SQL,
 * `{ name: value }` in the call.
 */
export class Database {
  readonly path: string
  private readonly raw: DatabaseSync
  private readonly statements = new Map<string, StatementSync>()
  private transactionDepth = 0

  constructor(path: string, options: { readOnly?: boolean } = {}) {
    this.path = path
    const readOnly = options.readOnly ?? false
    this.raw = new DatabaseSync(path, { readOnly, enableForeignKeyConstraints: true })
    this.raw.exec('PRAGMA busy_timeout = 5000')
    if (!readOnly && path !== ':memory:') {
      this.raw.exec('PRAGMA journal_mode = WAL')
      // FULL: a sale written to disk survives a power cut.
      this.raw.exec('PRAGMA synchronous = FULL')
    }
  }

  run(sql: string, params: NamedParams = {}): RunResult {
    const result = this.statement(sql).run(normalize(params))
    return { changes: Number(result.changes), lastInsertRowid: Number(result.lastInsertRowid) }
  }

  get<T>(sql: string, params: NamedParams = {}): T | undefined {
    return this.statement(sql).get(normalize(params)) as T | undefined
  }

  all<T>(sql: string, params: NamedParams = {}): T[] {
    return this.statement(sql).all(normalize(params)) as T[]
  }

  exec(sql: string): void {
    this.raw.exec(sql)
  }

  /**
   * Runs `fn` atomically. Nested calls use savepoints. `fn` must be
   * synchronous: an awaited step would run after the commit.
   */
  transaction<T>(fn: () => T): T {
    const savepoint = `sp_${this.transactionDepth}`
    this.raw.exec(this.transactionDepth === 0 ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${savepoint}`)
    this.transactionDepth++
    try {
      const result = fn()
      if (result instanceof Promise) {
        throw new Error('Database.transaction() callback must be synchronous')
      }
      this.transactionDepth--
      this.raw.exec(this.transactionDepth === 0 ? 'COMMIT' : `RELEASE ${savepoint}`)
      return result
    } catch (error) {
      this.transactionDepth--
      if (this.transactionDepth === 0) {
        this.raw.exec('ROLLBACK')
      } else {
        this.raw.exec(`ROLLBACK TO ${savepoint}`)
        this.raw.exec(`RELEASE ${savepoint}`)
      }
      throw error
    }
  }

  /** Writes a consistent, compacted copy of the whole database to `file`. */
  copyTo(file: string): void {
    this.raw.prepare('VACUUM INTO ?').run(file)
  }

  close(): void {
    this.statements.clear()
    if (this.raw.isOpen) this.raw.close()
  }

  private statement(sql: string): StatementSync {
    let statement = this.statements.get(sql)
    if (!statement) {
      statement = this.raw.prepare(sql)
      this.statements.set(sql, statement)
    }
    return statement
  }
}

function normalize(params: NamedParams): Record<string, SQLInputValue> {
  const out: Record<string, SQLInputValue> = {}
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) out[key] = null
    else if (typeof value === 'boolean') out[key] = value ? 1 : 0
    else out[key] = value
  }
  return out
}
