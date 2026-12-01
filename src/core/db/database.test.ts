import { describe, expect, it } from 'vitest'
import { AppError } from '../errors'
import { Database } from './database'
import { currentSchemaVersion, LATEST_SCHEMA_VERSION, migrate, MIGRATIONS } from './migrations'

const now = () => new Date('2026-11-04T09:00:00.000Z')

function freshDb(): Database {
  const db = new Database(':memory:')
  db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT NOT NULL)')
  return db
}

describe('Database', () => {
  it('binds named parameters, booleans and undefined', () => {
    const db = freshDb()
    db.exec('CREATE TABLE f (a INTEGER, b TEXT)')
    db.run('INSERT INTO f (a, b) VALUES (@a, @b)', { a: true, b: undefined })
    expect(db.get('SELECT a, b FROM f')).toEqual({ a: 1, b: null })
  })

  it('commits a transaction', () => {
    const db = freshDb()
    db.transaction(() => db.run("INSERT INTO t (v) VALUES ('a')"))
    expect(db.all('SELECT v FROM t')).toEqual([{ v: 'a' }])
  })

  it('rolls back everything when the transaction throws', () => {
    const db = freshDb()
    expect(() =>
      db.transaction(() => {
        db.run("INSERT INTO t (v) VALUES ('a')")
        throw new Error('boom')
      }),
    ).toThrow('boom')
    expect(db.all('SELECT v FROM t')).toEqual([])
  })

  it('rolls back only the inner part of a nested transaction', () => {
    const db = freshDb()
    db.transaction(() => {
      db.run("INSERT INTO t (v) VALUES ('outer')")
      expect(() =>
        db.transaction(() => {
          db.run("INSERT INTO t (v) VALUES ('inner')")
          throw new Error('inner fails')
        }),
      ).toThrow('inner fails')
    })
    expect(db.all('SELECT v FROM t')).toEqual([{ v: 'outer' }])
  })

  it('refuses an async transaction callback and rolls back', () => {
    const db = freshDb()
    expect(() =>
      db.transaction(() => {
        db.run("INSERT INTO t (v) VALUES ('a')")
        return Promise.resolve()
      }),
    ).toThrow(/synchronous/)
    expect(db.all('SELECT v FROM t')).toEqual([])
  })

  it('enforces foreign keys', () => {
    const db = new Database(':memory:')
    db.exec('CREATE TABLE p (id INTEGER PRIMARY KEY); CREATE TABLE c (p_id INTEGER REFERENCES p (id))')
    expect(() => db.run('INSERT INTO c (p_id) VALUES (42)')).toThrow(/FOREIGN KEY/)
  })
})

describe('migrations', () => {
  it('have strictly increasing versions starting at 1', () => {
    MIGRATIONS.forEach((m, i) => expect(m.version).toBe(i + 1))
  })

  it('apply once and are idempotent', () => {
    const db = new Database(':memory:')
    expect(migrate(db, now)).toEqual(MIGRATIONS.map((m) => m.version))
    expect(migrate(db, now)).toEqual([])
    expect(currentSchemaVersion(db)).toBe(LATEST_SCHEMA_VERSION)
  })

  it('refuse a database made by a newer app version', () => {
    const db = new Database(':memory:')
    migrate(db, now)
    db.run("INSERT INTO schema_migrations (version, name, applied_at) VALUES (@v, 'future', 'x')", {
      v: LATEST_SCHEMA_VERSION + 1,
    })
    try {
      migrate(db, now)
      expect.fail('should have thrown')
    } catch (error) {
      expect(error).toBeInstanceOf(AppError)
      expect((error as AppError).code).toBe('schema_too_new')
    }
  })
})
