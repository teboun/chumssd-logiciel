import { dialog, ipcMain, shell, type BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import { CHANNEL_NAMES, type ChannelInput, type ChannelName, type ChannelOutput } from '../shared/channels'
import type { ApiResult } from '../shared/errors'
import type { SessionUser } from '../shared/types'
import { listAudit } from '../core/audit/service'
import { assertCan, assertSignedIn } from '../core/auth/guard'
import { changeOwnPassword, login, logout, needsSetup, setupShop } from '../core/auth/service'
import {
  getBackupStatus,
  homeSummary,
  resolveBackupFile,
  restoreBackup,
  runBackup,
  runManualBackup,
  updateBackupSettings,
} from '../core/backup/service'
import type { AppCore } from '../core/context'
import { AppError } from '../core/errors'
import { listLegalParameters, recordLegalParameter } from '../core/legal/service'
import { getShop, readShop, updateShop } from '../core/shop/service'
import { loadSessionUser } from '../core/users/records'
import {
  createUser,
  listUsers,
  resetUserPassword,
  setOwnLanguage,
  setUserActive,
  updateUser,
} from '../core/users/service'
import type { Logger } from './logger'

/** Who is signed in. Re-read from the database on every call, so a
 * disabled or demoted user loses access immediately. */
export class Session {
  private userId: number | null = null

  actor(core: AppCore): SessionUser | null {
    if (this.userId === null) return null
    const user = loadSessionUser(core, this.userId)
    if (!user) this.userId = null
    return user
  }

  set(user: SessionUser): void {
    this.userId = user.id
  }

  clear(): void {
    this.userId = null
  }
}

export interface MainContext {
  core: AppCore
  session: Session
  backupDir: string
  logger: Logger
  version: string
  window(): BrowserWindow | null
}

type Handler<K extends ChannelName> = (
  input: ChannelInput<K>,
  ctx: MainContext,
  actor: SessionUser | null,
) => ChannelOutput<K> | Promise<ChannelOutput<K>>

type Handlers = { [K in ChannelName]: Handler<K> }

/** Channels a user may call while they still have to change their password. */
const ALLOWED_BEFORE_PASSWORD_CHANGE = new Set<ChannelName>([
  'app.status',
  'auth.logout',
  'auth.changePassword',
  'auth.setLanguage',
])

function restoreFile(ctx: MainContext, actor: SessionUser | null, file: string): { safetyBackup: string } {
  const result = restoreBackup(ctx.core, actor, ctx.backupDir, file)
  // The restored data may have other users: everyone signs in again.
  ctx.session.clear()
  ctx.logger.info(`Restored ${file}; safety backup ${result.safetyBackup}`)
  return result
}

const handlers: Handlers = {
  'app.status': (_input, ctx, actor) => {
    const shop = readShop(ctx.core)
    return {
      needsSetup: needsSetup(ctx.core),
      shopName: shop?.name ?? null,
      defaultLanguage: shop?.defaultLanguage ?? 'fr',
      user: actor,
      version: ctx.version,
    }
  },
  'app.home': (_input, ctx, actor) => homeSummary(ctx.core, actor),

  'auth.setup': (input, ctx) => {
    const user = setupShop(ctx.core, input)
    ctx.session.set(user)
    try {
      runBackup(ctx.core, ctx.backupDir, 'auto')
    } catch (error) {
      ctx.logger.error('First backup after setup failed', error)
    }
    return user
  },
  'auth.login': (input, ctx) => {
    const user = login(ctx.core, ctx.core.throttle, input)
    ctx.session.set(user)
    return user
  },
  'auth.logout': (_input, ctx, actor) => {
    logout(ctx.core, actor)
    ctx.session.clear()
    return null
  },
  'auth.changePassword': (input, ctx, actor) => changeOwnPassword(ctx.core, actor, input),
  'auth.setLanguage': (input, ctx, actor) => setOwnLanguage(ctx.core, actor, input),

  'users.list': (_input, ctx, actor) => listUsers(ctx.core, actor),
  'users.create': (input, ctx, actor) => createUser(ctx.core, actor, input),
  'users.update': (input, ctx, actor) => updateUser(ctx.core, actor, input),
  'users.setActive': (input, ctx, actor) => setUserActive(ctx.core, actor, input),
  'users.resetPassword': (input, ctx, actor) => resetUserPassword(ctx.core, actor, input),

  'shop.get': (_input, ctx, actor) => getShop(ctx.core, actor),
  'shop.update': (input, ctx, actor) => updateShop(ctx.core, actor, input),

  'legal.list': (_input, ctx, actor) => listLegalParameters(ctx.core, actor),
  'legal.record': (input, ctx, actor) => recordLegalParameter(ctx.core, actor, input),

  'backup.status': (_input, ctx, actor) => getBackupStatus(ctx.core, actor, ctx.backupDir),
  'backup.run': (_input, ctx, actor) => runManualBackup(ctx.core, actor, ctx.backupDir),
  'backup.updateSettings': (input, ctx, actor) => {
    updateBackupSettings(ctx.core, actor, input)
    return getBackupStatus(ctx.core, actor, ctx.backupDir)
  },
  'backup.chooseFolder': async (_input, ctx, actor) => {
    assertCan(actor, 'backup.manage')
    const win = ctx.window()
    const options = { properties: ['openDirectory', 'createDirectory'] as ('openDirectory' | 'createDirectory')[] }
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    return result.canceled ? null : (result.filePaths[0] ?? null)
  },
  'backup.restore': (input, ctx, actor) => {
    assertCan(actor, 'backup.manage')
    return restoreFile(ctx, actor, resolveBackupFile(ctx.core, ctx.backupDir, input?.id))
  },
  'backup.restoreFromFile': async (_input, ctx, actor) => {
    assertCan(actor, 'backup.manage')
    const win = ctx.window()
    const options = {
      properties: ['openFile'] as 'openFile'[],
      filters: [{ name: 'Optics backup', extensions: ['sqlite'] }],
    }
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    const file = result.canceled ? undefined : result.filePaths[0]
    return file ? restoreFile(ctx, actor, file) : null
  },
  'backup.openFolder': async (_input, ctx, actor) => {
    assertCan(actor, 'backup.manage')
    const problem = await shell.openPath(ctx.backupDir)
    if (problem) throw new Error(`Could not open ${ctx.backupDir}: ${problem}`)
    return null
  },

  'audit.list': (input, ctx, actor) => listAudit(ctx.core, actor, input ?? {}),
}

function isTrustedSender(event: IpcMainInvokeEvent): boolean {
  const url = event.senderFrame?.url ?? ''
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  return url.startsWith('file://') || (devUrl !== undefined && url.startsWith(devUrl))
}

export function registerIpc(ctx: MainContext): void {
  for (const name of CHANNEL_NAMES) {
    const handler = handlers[name] as Handler<typeof name>
    ipcMain.handle(name, async (event, input: unknown): Promise<ApiResult<unknown>> => {
      if (!isTrustedSender(event)) {
        ctx.logger.warn(`Rejected ${name} from untrusted frame ${event.senderFrame?.url ?? '(none)'}`)
        return { ok: false, error: { code: 'forbidden', message: 'Untrusted sender' } }
      }
      try {
        const actor = ctx.session.actor(ctx.core)
        if (actor?.mustChangePassword && !ALLOWED_BEFORE_PASSWORD_CHANGE.has(name)) {
          assertSignedIn(actor)
          throw new AppError('forbidden', `User ${actor.id} must change their password first`)
        }
        const data = await handler(input as never, ctx, actor)
        return { ok: true, data }
      } catch (error) {
        if (error instanceof AppError) {
          ctx.logger.info(`${name}: ${error.code} — ${error.message}`)
          return { ok: false, error: error.toPayload() }
        }
        ctx.logger.error(`${name} failed`, error)
        return { ok: false, error: { code: 'internal', message: 'Internal error' } }
      }
    })
  }
}
