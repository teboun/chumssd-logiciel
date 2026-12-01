import { roleCan, type Permission } from '../../shared/auth'
import type { SessionUser } from '../../shared/types'
import { AppError } from '../errors'

export function assertSignedIn(actor: SessionUser | null): asserts actor is SessionUser {
  if (!actor) throw new AppError('unauthenticated', 'Not signed in')
}

export function assertCan(actor: SessionUser | null, permission: Permission): asserts actor is SessionUser {
  assertSignedIn(actor)
  if (!roleCan(actor.role, permission)) {
    throw new AppError('forbidden', `User ${actor.id} (${actor.role}) lacks ${permission}`)
  }
}
