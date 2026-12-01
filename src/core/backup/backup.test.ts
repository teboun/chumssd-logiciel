import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { listAudit } from '../audit/service'
import { login } from '../auth/service'
import { AppError } from '../errors'
import { getShop, updateShop } from '../shop/service'
import { createTestCore, OWNER_PASSWORD, setupOwner, tempDir } from '../testing'
import { backupFileName, isBackupDue, parseBackupFileName, pruneBackups, verifyBackupFile, writeBackup } from './files'
import {
  getBackupStatus,
  homeSummary,
  resolveBackupFile,
  restoreBackup,
  runAutoBackupIfDue,
  runBackup,
  runManualBackup,
  updateBackupSettings,
} from './service'

const cleanups: (() => void)[] = []
afterEach(() => {
  while (cleanups.length) cleanups.pop()?.()
})

function workspace() {
  const tmp = tempDir()
  cleanups.push(tmp.cleanup)
  const dbPath = join(tmp.dir, 'optics.sqlite')
  const backupDir = join(tmp.dir, 'backups')
  const { core, clock } = createTestCore(dbPath)
  cleanups.unshift(() => core.close())
  return { core, clock, backupDir, root: tmp.dir }
}

function renameShop(core: Parameters<typeof getShop>[0], owner: Parameters<typeof getShop>[1], name: string) {
  const shop = getShop(core, owner)
  updateShop(core, owner, { ...shop, name })
}

describe('backup file names', () => {
  it('round-trip and sort by time', () => {
    const date = new Date('2026-11-04T14:30:05.123Z')
    const name = backupFileName(date, 'auto')
    expect(name).toBe('optics_2026-11-04_14-30-05-123_auto.sqlite')
    expect(parseBackupFileName(name)).toEqual({ createdAt: date.toISOString(), reason: 'auto' })
    expect(parseBackupFileName('optics.sqlite')).toBeNull()
    expect(parseBackupFileName('optics_2026-11-04_14-30-05-123_other.sqlite')).toBeNull()
  })

  it('a backup is due when none exists or the last is a day old', () => {
    const now = new Date('2026-11-04T09:00:00Z')
    expect(isBackupDue(null, now)).toBe(true)
    expect(isBackupDue('2026-11-03T09:00:01Z', now)).toBe(false)
    expect(isBackupDue('2026-11-03T09:00:00Z', now)).toBe(true)
    expect(isBackupDue('not a date', now)).toBe(true)
  })
})

describe('backups', () => {
  it('writes a healthy, verifiable copy of the data', () => {
    const { core, backupDir } = workspace()
    setupOwner(core)
    const backup = writeBackup(core.db, backupDir, 'manual', core.now())
    expect(verifyBackupFile(join(backupDir, backup.name))).toBeGreaterThan(0)
    expect(readdirSync(backupDir)).toEqual([backup.name])
  })

  it('rejects files that are not Optics backups', () => {
    const { root } = workspace()
    const junk = join(root, 'junk.sqlite')
    writeFileSync(junk, 'this is not a database')
    expect(() => verifyBackupFile(junk)).toThrow(AppError)
  })

  it('keeps only the newest automatic backups and never removes manual ones', () => {
    const { core, clock, backupDir } = workspace()
    setupOwner(core)
    writeBackup(core.db, backupDir, 'manual', core.now())
    for (let i = 0; i < 5; i++) {
      clock.advance(1000)
      writeBackup(core.db, backupDir, i % 2 ? 'quit' : 'auto', core.now())
    }
    const removed = pruneBackups(backupDir, 3)
    expect(removed).toHaveLength(2)
    const left = readdirSync(backupDir)
    expect(left).toHaveLength(4)
    expect(left.some((n) => n.endsWith('_manual.sqlite'))).toBe(true)
  })

  it('runs automatically once a day', () => {
    const { core, clock, backupDir } = workspace()
    setupOwner(core)
    expect(runAutoBackupIfDue(core, backupDir)).not.toBeNull()
    clock.advance(3600_000)
    expect(runAutoBackupIfDue(core, backupDir)).toBeNull()
    clock.advance(24 * 3600_000)
    expect(runAutoBackupIfDue(core, backupDir)).not.toBeNull()
  })

  it('copies to the extra folder, and reports (without failing) when it is unplugged', () => {
    const { core, backupDir, root } = workspace()
    const owner = setupOwner(core)
    const usb = join(root, 'usb')
    mkdirSync(usb)
    updateBackupSettings(core, owner, { extraDir: usb, keepCount: 30 })
    const ok = runBackup(core, backupDir, 'manual')
    expect(ok.extraCopyError).toBeNull()
    expect(existsSync(join(usb, ok.backup.name))).toBe(true)

    // Simulate the USB key being removed after it was configured.
    core.db.run("UPDATE app_settings SET value = @v WHERE key = 'backup.extra_dir'", { v: join(root, 'gone') })
    const unplugged = runBackup(core, backupDir, 'manual')
    expect(unplugged.extraCopyError).toMatch(/not found/)
    expect(existsSync(join(backupDir, unplugged.backup.name))).toBe(true)
    expect(homeSummary(core, owner).lastBackupError).toMatch(/not found/)
  })

  it('refuses an extra folder that does not exist', () => {
    const { core, root } = workspace()
    const owner = setupOwner(core)
    try {
      updateBackupSettings(core, owner, { extraDir: join(root, 'nope'), keepCount: 30 })
      expect.fail('should throw')
    } catch (error) {
      expect((error as AppError).fields).toEqual({ extraDir: 'invalid' })
    }
  })

  it('resolves backups by id only, never by a path from the screen', () => {
    const { core, backupDir } = workspace()
    const owner = setupOwner(core)
    const { backup } = runManualBackup(core, owner, backupDir)
    expect(resolveBackupFile(core, backupDir, backup.id)).toBe(join(backupDir, backup.name))
    expect(() => resolveBackupFile(core, backupDir, 'local:../../etc/passwd')).toThrow(AppError)
    expect(() => resolveBackupFile(core, backupDir, '/etc/passwd')).toThrow(AppError)
    expect(getBackupStatus(core, owner, backupDir).backups.map((b) => b.id)).toContain(backup.id)
  })
})

describe('restore', () => {
  it('brings the data back to the backup, keeping a safety copy of the current data', () => {
    const { core, clock, backupDir } = workspace()
    const owner = setupOwner(core)
    renameShop(core, owner, 'Before')
    const { backup } = runManualBackup(core, owner, backupDir)
    clock.advance(1000)
    renameShop(core, owner, 'After')

    const { safetyBackup } = restoreBackup(core, owner, backupDir, resolveBackupFile(core, backupDir, backup.id))
    expect(getShop(core, owner).name).toBe('Before')
    expect(existsSync(join(backupDir, safetyBackup))).toBe(true)
    // The restored data records where it came from.
    expect(listAudit(core, owner).entries[0]?.action).toBe('backup.restored')
    // Users from the backup can still sign in.
    expect(login(core, core.throttle, { username: 'owner', password: OWNER_PASSWORD }).id).toBe(owner.id)
  })

  it('refuses a broken file and leaves the current data untouched', () => {
    const { core, backupDir, root } = workspace()
    const owner = setupOwner(core)
    renameShop(core, owner, 'Current')
    const junk = join(root, 'junk.sqlite')
    writeFileSync(junk, 'garbage')
    expect(() => restoreBackup(core, owner, backupDir, junk)).toThrow(AppError)
    expect(getShop(core, owner).name).toBe('Current')
  })

  it('is owner-only', () => {
    const { core, backupDir } = workspace()
    setupOwner(core)
    expect(() => restoreBackup(core, null, backupDir, 'x')).toThrow(AppError)
  })
})
