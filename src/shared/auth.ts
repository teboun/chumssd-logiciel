/**
 * Roles and permissions. Shared by the main process (which enforces them)
 * and the screens (which only use them to hide what a user cannot do).
 * The main process is the only place a permission is actually checked.
 */

export const ROLES = ['owner', 'seller'] as const
export type Role = (typeof ROLES)[number]

export const PERMISSIONS = [
  'users.manage',
  'shop.manage',
  'legal.manage',
  'backup.run',
  'backup.manage',
  'audit.view',
  'costs.view',
] as const
export type Permission = (typeof PERMISSIONS)[number]

const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  owner: PERMISSIONS,
  seller: ['backup.run'],
}

export function permissionsFor(role: Role): Permission[] {
  return [...ROLE_PERMISSIONS[role]]
}

export function roleCan(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission)
}

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value)
}

export const PASSWORD_MIN_LENGTH = 6
