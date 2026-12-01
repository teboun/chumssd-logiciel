import { AppError } from '../errors'
import type { Database } from './database'
import { m0001 } from './schema/0001_foundation'

export interface Migration {
  version: number
  name: string
  sql: string
}

/** Append only. Never edit a migration that has shipped. */
export const MIGRATIONS: readonly Migration[] = [m0001]

export const LATEST_SCHEMA_VERSION = MIGRATIONS.reduce((max, m) => Math.max(max, m.version), 0)

export function currentSchemaVersion(db: Database): number {
  const table = db.get<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'",
  )
  if (!table) return 0
  return db.get<{ v: number | null }>('SELECT MAX(version) AS v FROM schema_migrations')?.v ?? 0
}

/** Applies every pending migration, each in its own transaction. */
export function migrate(db: Database, now: () => Date): number[] {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version    INTEGER PRIMARY KEY,
      name       TEXT NOT NULL,
      applied_at TEXT NOT NULL
    )
  `)
  const current = currentSchemaVersion(db)
  if (current > LATEST_SCHEMA_VERSION) {
    throw new AppError(
      'schema_too_new',
      `Database schema v${current} is newer than this app (v${LATEST_SCHEMA_VERSION}). Update the app.`,
    )
  }
  const applied: number[] = []
  for (const migration of MIGRATIONS) {
    if (migration.version <= current) continue
    db.transaction(() => {
      db.exec(migration.sql)
      db.run('INSERT INTO schema_migrations (version, name, applied_at) VALUES (@v, @n, @at)', {
        v: migration.version,
        n: migration.name,
        at: now().toISOString(),
      })
    })
    applied.push(migration.version)
  }
  return applied
}
