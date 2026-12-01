import { Database } from './db/database'
import { migrate } from './db/migrations'
import { LoginThrottle } from './auth/throttle'

/** What every service needs: the open database and a clock. */
export interface CoreContext {
  readonly db: Database
  now(): Date
}

export function openDatabase(path: string, now: () => Date): Database {
  const db = new Database(path)
  try {
    migrate(db, now)
  } catch (error) {
    db.close()
    throw error
  }
  return db
}

/**
 * Owns the database connection so it can be swapped during a restore while
 * services keep using `core.db`.
 */
export class AppCore implements CoreContext {
  readonly dbPath: string
  readonly throttle: LoginThrottle
  private current: Database | null
  private readonly clock: () => Date

  constructor(dbPath: string, clock: () => Date = () => new Date()) {
    this.dbPath = dbPath
    this.clock = clock
    this.throttle = new LoginThrottle(clock)
    this.current = openDatabase(dbPath, clock)
  }

  get db(): Database {
    if (!this.current) throw new Error('Database is closed')
    return this.current
  }

  now(): Date {
    return this.clock()
  }

  close(): void {
    this.current?.close()
    this.current = null
  }

  reopen(): void {
    this.close()
    this.current = openDatabase(this.dbPath, this.clock)
  }
}
