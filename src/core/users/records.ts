import { PASSWORD_MIN_LENGTH, permissionsFor, type Role } from '../../shared/auth'
import type { Language, SessionUser, UserSummary } from '../../shared/types'
import type { CoreContext } from '../context'
import type { Validator } from '../errors'

export interface UserRow {
  id: number
  username: string
  full_name: string
  role: Role
  password_hash: string
  language: Language | null
  is_active: number
  must_change_password: number
  last_login_at: string | null
  created_at: string
  updated_at: string
}

export function findUserById(ctx: CoreContext, id: number): UserRow | undefined {
  return ctx.db.get<UserRow>('SELECT * FROM users WHERE id = @id', { id })
}

export function findUserByUsername(ctx: CoreContext, username: string): UserRow | undefined {
  return ctx.db.get<UserRow>('SELECT * FROM users WHERE username = @username', { username })
}

export function toSessionUser(row: UserRow): SessionUser {
  return {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    role: row.role,
    language: row.language,
    mustChangePassword: row.must_change_password === 1,
    permissions: permissionsFor(row.role),
  }
}

export function toUserSummary(row: UserRow): UserSummary {
  return {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    role: row.role,
    language: row.language,
    isActive: row.is_active === 1,
    mustChangePassword: row.must_change_password === 1,
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
  }
}

/** Active session user, or null if the account is gone or disabled. */
export function loadSessionUser(ctx: CoreContext, id: number): SessionUser | null {
  const row = findUserById(ctx, id)
  return row && row.is_active === 1 ? toSessionUser(row) : null
}

const USERNAME_PATTERN = /^[\p{L}\p{N}._-]+$/u

export function validateUsername(v: Validator, field: string, value: unknown): string {
  const username = v.requiredText(field, value, 32, 3)
  if (username && !USERNAME_PATTERN.test(username)) v.fail(field, 'invalid')
  return username
}

export function validateNewPassword(v: Validator, field: string, value: unknown): string {
  if (typeof value !== 'string' || value.length === 0) {
    v.fail(field, 'required')
    return ''
  }
  if (value.length < PASSWORD_MIN_LENGTH) v.fail(field, 'too_short')
  if (value.length > 128) v.fail(field, 'too_long')
  return value
}

export function countActiveOwners(ctx: CoreContext, excludingId?: number): number {
  return (
    ctx.db.get<{ n: number }>(
      `SELECT COUNT(*) AS n FROM users
        WHERE role = 'owner' AND is_active = 1 AND (@exclude IS NULL OR id <> @exclude)`,
      { exclude: excludingId ?? null },
    )?.n ?? 0
  )
}
