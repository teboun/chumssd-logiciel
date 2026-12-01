import { describe, expect, it } from 'vitest'
import { listAudit } from '../audit/service'
import { AppError } from '../errors'
import { addSeller, createTestCore, setupOwner } from '../testing'
import { createUser, listUsers, resetUserPassword, setOwnLanguage, setUserActive, updateUser } from './service'

function codeOf(fn: () => unknown): string {
  try {
    fn()
  } catch (error) {
    if (error instanceof AppError) return error.code
    throw error
  }
  throw new Error('expected an AppError')
}

describe('users', () => {
  it('only the owner can manage users', () => {
    const { core } = createTestCore()
    const owner = setupOwner(core)
    const seller = addSeller(core, owner)
    expect(codeOf(() => listUsers(core, seller))).toBe('forbidden')
    expect(codeOf(() => listUsers(core, null))).toBe('unauthenticated')
    expect(listUsers(core, owner).map((u) => u.username)).toEqual(['owner', 'seller'])
  })

  it('rejects a username that is already taken, whatever the case', () => {
    const { core } = createTestCore()
    const owner = setupOwner(core)
    try {
      createUser(core, owner, { username: 'OWNER', fullName: 'X', role: 'seller', password: 'abcdef', language: null })
      expect.fail('should throw')
    } catch (error) {
      expect((error as AppError).fields).toEqual({ username: 'taken' })
    }
  })

  it('new users must change their password at first login', () => {
    const { core } = createTestCore()
    const owner = setupOwner(core)
    expect(addSeller(core, owner).mustChangePassword).toBe(true)
  })

  it('never leaves the shop without an active owner', () => {
    const { core } = createTestCore()
    const owner = setupOwner(core)
    expect(codeOf(() => updateUser(core, owner, { id: owner.id, fullName: 'Me', role: 'seller', language: null }))).toBe(
      'last_owner',
    )
    expect(codeOf(() => setUserActive(core, owner, { id: owner.id, active: false }))).toBe('cannot_change_self')
  })

  it('allows demoting an owner when another active owner exists', () => {
    const { core } = createTestCore()
    const owner = setupOwner(core)
    const second = createUser(core, owner, {
      username: 'partner',
      fullName: 'Partner',
      role: 'owner',
      password: 'abcdef',
      language: 'ar',
    })
    const updated = updateUser(core, owner, { id: second.id, fullName: 'Partner', role: 'seller', language: 'ar' })
    expect(updated.role).toBe('seller')
  })

  it('disables instead of deleting, and logs who did it', () => {
    const { core } = createTestCore()
    const owner = setupOwner(core)
    const seller = addSeller(core, owner)
    expect(setUserActive(core, owner, { id: seller.id, active: false }).isActive).toBe(false)
    expect(listUsers(core, owner)).toHaveLength(2)
    const actions = listAudit(core, owner).entries.map((e) => e.action)
    expect(actions[0]).toBe('user.disable')
  })

  it('password reset by the owner forces a change at next login', () => {
    const { core } = createTestCore()
    const owner = setupOwner(core)
    const seller = addSeller(core, owner)
    expect(resetUserPassword(core, owner, { id: seller.id, newPassword: 'temp-123' }).mustChangePassword).toBe(true)
  })

  it('returns not_found for an unknown user id', () => {
    const { core } = createTestCore()
    const owner = setupOwner(core)
    expect(codeOf(() => setUserActive(core, owner, { id: 999, active: true }))).toBe('not_found')
    expect(codeOf(() => setUserActive(core, owner, { id: -1, active: true }))).toBe('not_found')
  })

  it('lets any user pick their own language', () => {
    const { core } = createTestCore()
    const owner = setupOwner(core)
    const seller = addSeller(core, owner)
    expect(setOwnLanguage(core, seller, 'ar').language).toBe('ar')
    expect(codeOf(() => setOwnLanguage(core, seller, 'en'))).toBe('validation')
  })
})

describe('audit log', () => {
  it('cannot be changed or deleted, even with direct SQL', () => {
    const { core } = createTestCore()
    setupOwner(core)
    expect(() => core.db.run("UPDATE audit_log SET action = 'x'")).toThrow(/append-only/)
    expect(() => core.db.run('DELETE FROM audit_log')).toThrow(/append-only/)
  })

  it('is visible to the owner only, newest first, paged', () => {
    const { core } = createTestCore()
    const owner = setupOwner(core)
    const seller = addSeller(core, owner)
    expect(codeOf(() => listAudit(core, seller))).toBe('forbidden')
    const first = listAudit(core, owner, { limit: 2 })
    expect(first.entries).toHaveLength(2)
    expect(first.hasMore).toBe(true)
    const next = listAudit(core, owner, { beforeId: first.entries[1]!.id, limit: 50 })
    expect(next.entries.every((e) => e.id < first.entries[1]!.id)).toBe(true)
    expect(next.hasMore).toBe(false)
  })
})
