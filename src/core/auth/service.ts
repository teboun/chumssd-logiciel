import type { ChangePasswordInput, LoginInput, SessionUser, SetupInput } from '../../shared/types'
import { isLanguage } from '../../shared/types'
import { recordAudit } from '../audit/service'
import type { CoreContext } from '../context'
import { AppError, Validator } from '../errors'
import {
  findUserById,
  findUserByUsername,
  loadSessionUser,
  toSessionUser,
  validateNewPassword,
  validateUsername,
} from '../users/records'
import { assertSignedIn } from './guard'
import { hashPassword, verifyPassword } from './passwords'
import type { LoginThrottle } from './throttle'

export function needsSetup(ctx: CoreContext): boolean {
  return ctx.db.get('SELECT 1 AS found FROM users LIMIT 1') === undefined
}

/** First run: creates the shop and its owner account, then signs the owner in. */
export function setupShop(ctx: CoreContext, input: SetupInput): SessionUser {
  const v = new Validator()
  const shopName = v.requiredText('shopName', input?.shop?.name, 120)
  const language = input?.shop?.defaultLanguage
  v.check('defaultLanguage', isLanguage(language))
  const fullName = v.requiredText('fullName', input?.owner?.fullName, 120)
  const username = validateUsername(v, 'username', input?.owner?.username)
  const password = validateNewPassword(v, 'password', input?.owner?.password)
  v.throwIfInvalid()

  const passwordHash = hashPassword(password)
  return ctx.db.transaction(() => {
    if (!needsSetup(ctx)) throw new AppError('setup_already_done', 'The shop is already set up')
    const at = ctx.now().toISOString()
    ctx.db.run(
      `INSERT INTO shop (id, name, default_language, created_at, updated_at)
       VALUES (1, @name, @language, @at, @at)`,
      { name: shopName, language: language ?? 'fr', at },
    )
    const { lastInsertRowid: id } = ctx.db.run(
      `INSERT INTO users (username, full_name, role, password_hash, last_login_at, created_at, updated_at)
       VALUES (@username, @fullName, 'owner', @passwordHash, @at, @at, @at)`,
      { username, fullName, passwordHash, at },
    )
    recordAudit(ctx, { userId: id, action: 'shop.setup', entity: 'shop', entityId: 1, details: { name: shopName } })
    recordAudit(ctx, { userId: id, action: 'user.create', entity: 'user', entityId: id, details: { username, role: 'owner' } })
    recordAudit(ctx, { userId: id, action: 'auth.login', entity: 'user', entityId: id })
    const user = loadSessionUser(ctx, id)
    if (!user) throw new Error('Owner account missing right after creation')
    return user
  })
}

// Compared against when the username does not exist, so a wrong username
// takes as long as a wrong password.
let dummyHash: string | null = null

export function login(ctx: CoreContext, throttle: LoginThrottle, input: LoginInput): SessionUser {
  const username = typeof input?.username === 'string' ? input.username.trim() : ''
  const password = typeof input?.password === 'string' ? input.password : ''
  const v = new Validator()
  v.check('username', username !== '', 'required')
  v.check('password', password !== '', 'required')
  v.throwIfInvalid()

  const wait = throttle.secondsLocked(username)
  if (wait > 0) {
    throw new AppError('too_many_attempts', `Login locked for ${username}`, { params: { seconds: wait } })
  }

  const row = findUserByUsername(ctx, username)
  dummyHash ??= hashPassword('not-a-real-password')
  const passwordOk = verifyPassword(password, row?.password_hash ?? dummyHash)

  if (!row || !passwordOk) {
    throttle.recordFailure(username)
    recordAudit(ctx, {
      userId: row?.id ?? null,
      action: 'auth.login_failed',
      // The typed text is only kept when it is a real username: people
      // sometimes type their password into the username field.
      details: row ? { username: row.username } : { unknownUser: true },
    })
    throw new AppError('invalid_credentials', 'Wrong username or password')
  }
  if (row.is_active !== 1) {
    recordAudit(ctx, { userId: row.id, action: 'auth.login_refused', details: { reason: 'disabled' } })
    throw new AppError('account_disabled', `User ${row.id} is disabled`)
  }

  throttle.recordSuccess(username)
  ctx.db.run('UPDATE users SET last_login_at = @at WHERE id = @id', { at: ctx.now().toISOString(), id: row.id })
  recordAudit(ctx, { userId: row.id, action: 'auth.login', entity: 'user', entityId: row.id })
  return toSessionUser(row)
}

export function logout(ctx: CoreContext, actor: SessionUser | null): void {
  if (actor) recordAudit(ctx, { userId: actor.id, action: 'auth.logout', entity: 'user', entityId: actor.id })
}

export function changeOwnPassword(
  ctx: CoreContext,
  actor: SessionUser | null,
  input: ChangePasswordInput,
): SessionUser {
  assertSignedIn(actor)
  const v = new Validator()
  const current = typeof input?.currentPassword === 'string' ? input.currentPassword : ''
  v.check('currentPassword', current !== '', 'required')
  const next = validateNewPassword(v, 'newPassword', input?.newPassword)
  v.throwIfInvalid()

  const row = findUserById(ctx, actor.id)
  if (!row) throw new AppError('unauthenticated', `User ${actor.id} no longer exists`)
  if (!verifyPassword(current, row.password_hash)) {
    throw new AppError('validation', 'Current password is wrong', { fields: { currentPassword: 'mismatch' } })
  }
  const passwordHash = hashPassword(next)
  ctx.db.transaction(() => {
    ctx.db.run(
      `UPDATE users SET password_hash = @passwordHash, must_change_password = 0, updated_at = @at WHERE id = @id`,
      { passwordHash, at: ctx.now().toISOString(), id: actor.id },
    )
    recordAudit(ctx, { userId: actor.id, action: 'user.password_change', entity: 'user', entityId: actor.id })
  })
  const updated = loadSessionUser(ctx, actor.id)
  if (!updated) throw new AppError('unauthenticated', `User ${actor.id} no longer active`)
  return updated
}
