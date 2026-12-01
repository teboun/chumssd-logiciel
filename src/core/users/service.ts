import { isRole } from '../../shared/auth'
import type {
  CreateUserInput,
  Language,
  ResetPasswordInput,
  SessionUser,
  SetUserActiveInput,
  UpdateUserInput,
  UserSummary,
} from '../../shared/types'
import { isLanguage } from '../../shared/types'
import { recordAudit } from '../audit/service'
import { assertCan, assertSignedIn } from '../auth/guard'
import { hashPassword } from '../auth/passwords'
import type { CoreContext } from '../context'
import { AppError, isPositiveInt, Validator } from '../errors'
import {
  countActiveOwners,
  findUserById,
  findUserByUsername,
  loadSessionUser,
  toUserSummary,
  validateNewPassword,
  validateUsername,
  type UserRow,
} from './records'

function optionalLanguage(v: Validator, value: unknown): Language | null {
  if (value === null || value === undefined) return null
  v.check('language', isLanguage(value))
  return isLanguage(value) ? value : null
}

function requireUser(ctx: CoreContext, id: unknown): UserRow {
  const row = isPositiveInt(id) ? findUserById(ctx, id) : undefined
  if (!row) throw new AppError('not_found', `User ${String(id)} not found`)
  return row
}

export function listUsers(ctx: CoreContext, actor: SessionUser | null): UserSummary[] {
  assertCan(actor, 'users.manage')
  return ctx.db
    .all<UserRow>('SELECT * FROM users ORDER BY is_active DESC, full_name COLLATE NOCASE')
    .map(toUserSummary)
}

export function createUser(ctx: CoreContext, actor: SessionUser | null, input: CreateUserInput): UserSummary {
  assertCan(actor, 'users.manage')
  const v = new Validator()
  const username = validateUsername(v, 'username', input?.username)
  const fullName = v.requiredText('fullName', input?.fullName, 120)
  v.check('role', isRole(input?.role))
  const password = validateNewPassword(v, 'password', input?.password)
  const language = optionalLanguage(v, input?.language)
  if (username && findUserByUsername(ctx, username)) v.fail('username', 'taken')
  v.throwIfInvalid()

  const passwordHash = hashPassword(password)
  const at = ctx.now().toISOString()
  return ctx.db.transaction(() => {
    const { lastInsertRowid: id } = ctx.db.run(
      `INSERT INTO users (username, full_name, role, password_hash, language, must_change_password, created_at, updated_at)
       VALUES (@username, @fullName, @role, @passwordHash, @language, 1, @at, @at)`,
      { username, fullName, role: input.role, passwordHash, language, at },
    )
    recordAudit(ctx, {
      userId: actor.id,
      action: 'user.create',
      entity: 'user',
      entityId: id,
      details: { username, role: input.role },
    })
    return toUserSummary(requireUser(ctx, id))
  })
}

export function updateUser(ctx: CoreContext, actor: SessionUser | null, input: UpdateUserInput): UserSummary {
  assertCan(actor, 'users.manage')
  const row = requireUser(ctx, input?.id)
  const v = new Validator()
  const fullName = v.requiredText('fullName', input.fullName, 120)
  v.check('role', isRole(input.role))
  const language = optionalLanguage(v, input.language)
  v.throwIfInvalid()

  const demotingOwner = row.role === 'owner' && input.role !== 'owner'
  if (demotingOwner && row.is_active === 1 && countActiveOwners(ctx, row.id) === 0) {
    throw new AppError('last_owner', 'Cannot remove the owner role from the last active owner')
  }

  return ctx.db.transaction(() => {
    ctx.db.run(
      `UPDATE users SET full_name = @fullName, role = @role, language = @language, updated_at = @at WHERE id = @id`,
      { fullName, role: input.role, language, at: ctx.now().toISOString(), id: row.id },
    )
    recordAudit(ctx, {
      userId: actor.id,
      action: 'user.update',
      entity: 'user',
      entityId: row.id,
      details: changes(
        { fullName: row.full_name, role: row.role, language: row.language },
        { fullName, role: input.role, language },
      ),
    })
    return toUserSummary(requireUser(ctx, row.id))
  })
}

/** Users are disabled, never deleted, so their history stays readable. */
export function setUserActive(ctx: CoreContext, actor: SessionUser | null, input: SetUserActiveInput): UserSummary {
  assertCan(actor, 'users.manage')
  const row = requireUser(ctx, input?.id)
  if (typeof input.active !== 'boolean') {
    throw new AppError('validation', 'active must be a boolean', { fields: { active: 'invalid' } })
  }
  if (!input.active && row.id === actor.id) {
    throw new AppError('cannot_change_self', 'You cannot disable your own account')
  }
  if (!input.active && row.role === 'owner' && countActiveOwners(ctx, row.id) === 0) {
    throw new AppError('last_owner', 'Cannot disable the last active owner')
  }
  return ctx.db.transaction(() => {
    ctx.db.run('UPDATE users SET is_active = @active, updated_at = @at WHERE id = @id', {
      active: input.active,
      at: ctx.now().toISOString(),
      id: row.id,
    })
    recordAudit(ctx, {
      userId: actor.id,
      action: input.active ? 'user.enable' : 'user.disable',
      entity: 'user',
      entityId: row.id,
    })
    return toUserSummary(requireUser(ctx, row.id))
  })
}

/** Owner sets a temporary password; the user must change it at next login. */
export function resetUserPassword(ctx: CoreContext, actor: SessionUser | null, input: ResetPasswordInput): UserSummary {
  assertCan(actor, 'users.manage')
  const row = requireUser(ctx, input?.id)
  const v = new Validator()
  const password = validateNewPassword(v, 'newPassword', input.newPassword)
  v.throwIfInvalid()
  const passwordHash = hashPassword(password)
  return ctx.db.transaction(() => {
    ctx.db.run(
      `UPDATE users SET password_hash = @passwordHash, must_change_password = @mustChange, updated_at = @at WHERE id = @id`,
      { passwordHash, mustChange: row.id !== actor.id, at: ctx.now().toISOString(), id: row.id },
    )
    recordAudit(ctx, { userId: actor.id, action: 'user.password_reset', entity: 'user', entityId: row.id })
    return toUserSummary(requireUser(ctx, row.id))
  })
}

export function setOwnLanguage(ctx: CoreContext, actor: SessionUser | null, language: unknown): SessionUser {
  assertSignedIn(actor)
  if (!isLanguage(language)) {
    throw new AppError('validation', 'Unknown language', { fields: { language: 'invalid' } })
  }
  ctx.db.run('UPDATE users SET language = @language, updated_at = @at WHERE id = @id', {
    language,
    at: ctx.now().toISOString(),
    id: actor.id,
  })
  const user = loadSessionUser(ctx, actor.id)
  if (!user) throw new AppError('unauthenticated', `User ${actor.id} no longer active`)
  return user
}

function changes(before: Record<string, unknown>, after: Record<string, unknown>): Record<string, unknown> {
  const diff: Record<string, unknown> = {}
  for (const key of Object.keys(after)) {
    if (before[key] !== after[key]) diff[key] = { from: before[key], to: after[key] }
  }
  return diff
}
