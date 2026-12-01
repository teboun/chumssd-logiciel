import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { BackupInfo, BackupLocation, BackupReason } from '../../shared/types'
import { Database } from '../db/database'
import { currentSchemaVersion, LATEST_SCHEMA_VERSION } from '../db/migrations'
import { AppError } from '../errors'

const REASONS: readonly BackupReason[] = ['auto', 'manual', 'quit', 'pre-restore']
/** Backups made by the app itself; only these are pruned automatically. */
const PRUNABLE: readonly BackupReason[] = ['auto', 'quit']
const NAME = /^optics_(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})-(\d{3})_(auto|manual|quit|pre-restore)\.sqlite$/

/** optics_2026-11-04_14-30-05-123_auto.sqlite (UTC, sorts by time). */
export function backupFileName(date: Date, reason: BackupReason): string {
  const stamp = date.toISOString().replace('T', '_').replace(/[:.]/g, '-').replace('Z', '')
  return `optics_${stamp}_${reason}.sqlite`
}

export function parseBackupFileName(name: string): { createdAt: string; reason: BackupReason } | null {
  const m = NAME.exec(name)
  if (!m) return null
  const [, y, mo, d, h, mi, s, ms, reason] = m
  const createdAt = `${y}-${mo}-${d}T${h}:${mi}:${s}.${ms}Z`
  if (Number.isNaN(Date.parse(createdAt)) || !REASONS.includes(reason as BackupReason)) return null
  return { createdAt, reason: reason as BackupReason }
}

export function backupId(location: BackupLocation, name: string): string {
  return `${location}:${name}`
}

export function listBackupsIn(dir: string, location: BackupLocation): BackupInfo[] {
  if (!existsSync(dir)) return []
  const backups: BackupInfo[] = []
  for (const name of readdirSync(dir)) {
    const parsed = parseBackupFileName(name)
    if (!parsed) continue
    backups.push({
      id: backupId(location, name),
      name,
      reason: parsed.reason,
      createdAt: parsed.createdAt,
      sizeBytes: statSync(join(dir, name)).size,
      location,
    })
  }
  return backups.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

/**
 * Opens a backup read-only and checks it is a healthy Optics database this
 * version of the app can open. Returns its schema version.
 */
export function verifyBackupFile(file: string): number {
  let db: Database | null = null
  try {
    db = new Database(file, { readOnly: true })
    const integrity = db.get<{ integrity_check: string }>('PRAGMA integrity_check')
    if (integrity?.integrity_check !== 'ok') throw new Error(`integrity_check: ${integrity?.integrity_check}`)
    const version = currentSchemaVersion(db)
    if (version < 1) throw new Error('not an Optics database (no schema_migrations)')
    if (version > LATEST_SCHEMA_VERSION) {
      throw new AppError('schema_too_new', `Backup schema v${version} is newer than this app`)
    }
    return version
  } catch (error) {
    if (error instanceof AppError) throw error
    throw new AppError('backup_invalid', `Backup ${file} is not usable: ${(error as Error).message}`)
  } finally {
    db?.close()
  }
}

/** Writes a verified copy of `db` into `dir`. */
export function writeBackup(db: Database, dir: string, reason: BackupReason, now: Date): BackupInfo {
  mkdirSync(dir, { recursive: true })
  const name = backupFileName(now, reason)
  const finalPath = join(dir, name)
  const partialPath = `${finalPath}.partial`
  try {
    rmSync(partialPath, { force: true })
    db.copyTo(partialPath)
    verifyBackupFile(partialPath)
    renameSync(partialPath, finalPath)
  } catch (error) {
    rmSync(partialPath, { force: true })
    throw new AppError('backup_failed', `Backup to ${dir} failed: ${(error as Error).message}`)
  }
  return {
    id: backupId('local', name),
    name,
    reason,
    createdAt: now.toISOString(),
    sizeBytes: statSync(finalPath).size,
    location: 'local',
  }
}

/** Copies an existing backup file to another folder (USB key, cloud folder). */
export function copyBackupTo(sourceFile: string, name: string, dir: string): void {
  mkdirSync(dir, { recursive: true })
  const target = join(dir, name)
  const partial = `${target}.partial`
  try {
    copyFileSync(sourceFile, partial)
    renameSync(partial, target)
  } catch (error) {
    rmSync(partial, { force: true })
    throw error
  }
}

/**
 * Keeps the newest `keep` automatic backups in `dir`. Manual and
 * pre-restore backups are never removed by the app.
 */
export function pruneBackups(dir: string, keep: number): string[] {
  const automatic = listBackupsIn(dir, 'local').filter((b) => PRUNABLE.includes(b.reason))
  const removed: string[] = []
  for (const backup of automatic.slice(Math.max(keep, 1))) {
    rmSync(join(dir, backup.name), { force: true })
    removed.push(backup.name)
  }
  return removed
}

export function isBackupDue(lastBackupAt: string | null, now: Date, intervalHours = 24): boolean {
  if (!lastBackupAt) return true
  const last = Date.parse(lastBackupAt)
  if (Number.isNaN(last)) return true
  return now.getTime() - last >= intervalHours * 3600 * 1000
}

/**
 * Replaces the database file with a backup. The database must be closed.
 * Copies to a temporary file first, then renames, so a failed copy never
 * leaves a half-written database behind.
 */
export function replaceDatabaseFile(dbPath: string, backupFile: string): void {
  const temp = `${dbPath}.restoring`
  copyFileSync(backupFile, temp)
  rmSync(`${dbPath}-wal`, { force: true })
  rmSync(`${dbPath}-shm`, { force: true })
  renameSync(temp, dbPath)
}
