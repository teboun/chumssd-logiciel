import { existsSync, statSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import type {
  BackupReason,
  BackupRunResult,
  BackupSettingsInput,
  BackupStatus,
  HomeSummary,
  SessionUser,
} from '../../shared/types'
import { recordAudit } from '../audit/service'
import { assertCan, assertSignedIn } from '../auth/guard'
import type { AppCore, CoreContext } from '../context'
import { AppError, Validator } from '../errors'
import { countLegalToVerify } from '../legal/service'
import { getSetting, setSetting, SETTING_KEYS } from '../settings/appSettings'
import {
  copyBackupTo,
  isBackupDue,
  listBackupsIn,
  pruneBackups,
  replaceDatabaseFile,
  verifyBackupFile,
  writeBackup,
} from './files'

export const DEFAULT_KEEP_COUNT = 30
export const BACKUP_INTERVAL_HOURS = 24

function keepCount(ctx: CoreContext): number {
  const stored = Number(getSetting(ctx, SETTING_KEYS.backupKeepCount))
  return Number.isInteger(stored) && stored > 0 ? stored : DEFAULT_KEEP_COUNT
}

function dirReachable(dir: string | null): boolean {
  if (!dir) return false
  try {
    return existsSync(dir) && statSync(dir).isDirectory()
  } catch {
    return false
  }
}

/**
 * Makes a backup in the local folder, then copies it to the extra folder
 * (USB key or cloud-synced folder) if one is set. A failed extra copy does
 * not fail the backup; it is reported so the screen can warn.
 */
export function runBackup(ctx: CoreContext, localDir: string, reason: BackupReason): BackupRunResult {
  const keep = keepCount(ctx)
  let result: BackupRunResult
  try {
    const backup = writeBackup(ctx.db, localDir, reason, ctx.now())
    pruneBackups(localDir, keep)
    let extraCopyError: string | null = null
    const extraDir = getSetting(ctx, SETTING_KEYS.backupExtraDir)
    if (extraDir) {
      try {
        if (!dirReachable(extraDir)) throw new Error('folder not found (USB key unplugged?)')
        copyBackupTo(join(localDir, backup.name), backup.name, extraDir)
        pruneBackups(extraDir, keep)
      } catch (error) {
        extraCopyError = `Copy to ${extraDir} failed: ${(error as Error).message}`
      }
    }
    result = { backup, extraCopyError }
  } catch (error) {
    setSetting(ctx, SETTING_KEYS.backupLastError, (error as Error).message)
    throw error
  }
  setSetting(ctx, SETTING_KEYS.backupLastAt, result.backup.createdAt)
  setSetting(ctx, SETTING_KEYS.backupLastError, result.extraCopyError)
  return result
}

export function runManualBackup(ctx: CoreContext, actor: SessionUser | null, localDir: string): BackupRunResult {
  assertCan(actor, 'backup.run')
  const result = runBackup(ctx, localDir, 'manual')
  recordAudit(ctx, {
    userId: actor.id,
    action: 'backup.manual',
    entity: 'backup',
    entityId: result.backup.name,
    details: result.extraCopyError ? { extraCopyError: result.extraCopyError } : undefined,
  })
  return result
}

/** Runs an automatic backup when the last one is more than a day old. */
export function runAutoBackupIfDue(ctx: CoreContext, localDir: string): BackupRunResult | null {
  if (!isBackupDue(getSetting(ctx, SETTING_KEYS.backupLastAt), ctx.now(), BACKUP_INTERVAL_HOURS)) return null
  return runBackup(ctx, localDir, 'auto')
}

export function getBackupStatus(ctx: CoreContext, actor: SessionUser | null, localDir: string): BackupStatus {
  assertCan(actor, 'backup.manage')
  const extraDir = getSetting(ctx, SETTING_KEYS.backupExtraDir)
  const reachable = dirReachable(extraDir)
  const backups = [
    ...listBackupsIn(localDir, 'local'),
    ...(extraDir && reachable ? listBackupsIn(extraDir, 'extra') : []),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return {
    lastBackupAt: getSetting(ctx, SETTING_KEYS.backupLastAt),
    lastError: getSetting(ctx, SETTING_KEYS.backupLastError),
    localDir,
    extraDir,
    extraDirReachable: reachable,
    keepCount: keepCount(ctx),
    backups,
  }
}

export function updateBackupSettings(
  ctx: CoreContext,
  actor: SessionUser | null,
  input: BackupSettingsInput,
): void {
  assertCan(actor, 'backup.manage')
  const v = new Validator()
  const extraDir = v.optionalText('extraDir', input?.extraDir, 1000)
  if (extraDir) v.check('extraDir', isAbsolute(extraDir) && dirReachable(extraDir))
  const keep = input?.keepCount
  v.check('keepCount', Number.isInteger(keep) && keep >= 3 && keep <= 365, 'out_of_range')
  v.throwIfInvalid()
  ctx.db.transaction(() => {
    setSetting(ctx, SETTING_KEYS.backupExtraDir, extraDir)
    setSetting(ctx, SETTING_KEYS.backupKeepCount, String(keep))
    recordAudit(ctx, {
      userId: actor.id,
      action: 'backup.settings',
      details: { extraDir, keepCount: keep },
    })
  })
}

/** Finds a listed backup by its opaque id. Never accepts a path from the screen. */
export function resolveBackupFile(ctx: CoreContext, localDir: string, id: unknown): string {
  if (typeof id !== 'string') throw new AppError('not_found', 'Backup id missing')
  const [location, ...rest] = id.split(':')
  const name = rest.join(':')
  const dir = location === 'local' ? localDir : location === 'extra' ? getSetting(ctx, SETTING_KEYS.backupExtraDir) : null
  const found = dir ? listBackupsIn(dir, location === 'local' ? 'local' : 'extra').find((b) => b.name === name) : undefined
  if (!dir || !found) throw new AppError('not_found', `Backup ${id} not found`)
  return join(dir, found.name)
}

/**
 * Replaces the shop's data with a backup. A safety backup of the current
 * data is made first; if anything fails, the current data is put back.
 * The caller must sign the user out afterwards: the restored data may not
 * contain the same users.
 */
export function restoreBackup(
  core: AppCore,
  actor: SessionUser | null,
  localDir: string,
  backupFile: string,
): { safetyBackup: string } {
  assertCan(actor, 'backup.manage')
  verifyBackupFile(backupFile)
  const safety = writeBackup(core.db, localDir, 'pre-restore', core.now())
  const safetyFile = join(localDir, safety.name)
  const from = backupFile.split(/[\\/]/).pop() ?? backupFile
  recordAudit(core, {
    userId: actor.id,
    action: 'backup.restore_started',
    entity: 'backup',
    entityId: from,
    details: { safetyBackup: safety.name },
  })

  core.close()
  try {
    replaceDatabaseFile(core.dbPath, backupFile)
    core.reopen()
  } catch (error) {
    // Put the data back as it was before the restore attempt.
    replaceDatabaseFile(core.dbPath, safetyFile)
    core.reopen()
    throw new AppError('backup_failed', `Restore from ${from} failed: ${(error as Error).message}`)
  }
  // Written into the restored data, so the log shows where it came from.
  recordAudit(core, {
    userId: null,
    action: 'backup.restored',
    entity: 'backup',
    entityId: from,
    details: { by: actor.username, safetyBackup: safety.name },
  })
  return { safetyBackup: safety.name }
}

export function homeSummary(ctx: CoreContext, actor: SessionUser | null): HomeSummary {
  assertSignedIn(actor)
  const lastBackupAt = getSetting(ctx, SETTING_KEYS.backupLastAt)
  return {
    legalToVerify: countLegalToVerify(ctx),
    lastBackupAt,
    // A little slack over the daily schedule before warning.
    backupOverdue: isBackupDue(lastBackupAt, ctx.now(), BACKUP_INTERVAL_HOURS + 6),
    lastBackupError: getSetting(ctx, SETTING_KEYS.backupLastError),
  }
}
