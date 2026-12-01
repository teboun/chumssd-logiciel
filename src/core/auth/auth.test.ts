import { describe, expect, it } from 'vitest'
import { AppError } from '../errors'
import { addSeller, createTestCore, OWNER_PASSWORD, SELLER_PASSWORD, setupOwner } from '../testing'
import { setUserActive } from '../users/service'
import { hashPassword, verifyPassword } from './passwords'
import { changeOwnPassword, login, needsSetup, setupShop } from './service'

function codeOf(fn: () => unknown): string {
  try {
    fn()
  } catch (error) {
    if (error instanceof AppError) return error.code
    throw error
  }
  throw new Error('expected an AppError')
}

describe('passwords', () => {
  it('verifies the right password and rejects others', () => {
    const hash = hashPassword('sésame-123')
    expect(hash).not.toContain('sésame')
    expect(verifyPassword('sésame-123', hash)).toBe(true)
    expect(verifyPassword('sesame-123', hash)).toBe(false)
    expect(verifyPassword('anything', 'garbage')).toBe(false)
  })

  it('salts every hash', () => {
    expect(hashPassword('same')).not.toBe(hashPassword('same'))
  })
})

describe('first-run setup', () => {
  it('creates the shop and an owner who is signed in', () => {
    const { core } = createTestCore()
    expect(needsSetup(core)).toBe(true)
    const owner = setupOwner(core)
    expect(owner.role).toBe('owner')
    expect(owner.permissions).toContain('users.manage')
    expect(needsSetup(core)).toBe(false)
  })

  it('can only run once', () => {
    const { core } = createTestCore()
    setupOwner(core)
    expect(codeOf(() => setupOwner(core))).toBe('setup_already_done')
  })

  it('validates every field', () => {
    const { core } = createTestCore()
    try {
      setupShop(core, {
        shop: { name: ' ', defaultLanguage: 'en' as never },
        owner: { fullName: '', username: 'a b', password: '123' },
      })
      expect.fail('should throw')
    } catch (error) {
      expect((error as AppError).fields).toEqual({
        shopName: 'required',
        defaultLanguage: 'invalid',
        fullName: 'required',
        username: 'invalid',
        password: 'too_short',
      })
    }
    expect(needsSetup(core)).toBe(true)
  })
})

describe('login', () => {
  it('signs in with the right password, case-insensitive username', () => {
    const { core } = createTestCore()
    setupOwner(core)
    const user = login(core, core.throttle, { username: ' OWNER ', password: OWNER_PASSWORD })
    expect(user.username).toBe('owner')
  })

  it('gives the same error for a wrong password and an unknown user', () => {
    const { core } = createTestCore()
    setupOwner(core)
    expect(codeOf(() => login(core, core.throttle, { username: 'owner', password: 'nope' }))).toBe(
      'invalid_credentials',
    )
    expect(codeOf(() => login(core, core.throttle, { username: 'ghost', password: 'nope' }))).toBe(
      'invalid_credentials',
    )
  })

  it('locks a username for a minute after 5 wrong passwords', () => {
    const { core, clock } = createTestCore()
    setupOwner(core)
    for (let i = 0; i < 5; i++) {
      codeOf(() => login(core, core.throttle, { username: 'owner', password: 'wrong' }))
    }
    // Even the right password is refused while locked.
    expect(codeOf(() => login(core, core.throttle, { username: 'owner', password: OWNER_PASSWORD }))).toBe(
      'too_many_attempts',
    )
    clock.advance(61_000)
    expect(login(core, core.throttle, { username: 'owner', password: OWNER_PASSWORD }).username).toBe('owner')
  })

  it('refuses a disabled account', () => {
    const { core } = createTestCore()
    const owner = setupOwner(core)
    const seller = addSeller(core, owner)
    setUserActive(core, owner, { id: seller.id, active: false })
    expect(codeOf(() => login(core, core.throttle, { username: 'seller', password: SELLER_PASSWORD }))).toBe(
      'account_disabled',
    )
  })

  it('never writes the typed text of an unknown username to the audit log', () => {
    const { core } = createTestCore()
    setupOwner(core)
    codeOf(() => login(core, core.throttle, { username: 'my-secret-password', password: 'x' }))
    const details = core.db.all<{ details: string }>("SELECT details FROM audit_log WHERE action = 'auth.login_failed'")
    expect(JSON.stringify(details)).not.toContain('my-secret-password')
  })
})

describe('change own password', () => {
  it('requires the current password and clears must-change', () => {
    const { core } = createTestCore()
    const owner = setupOwner(core)
    const seller = addSeller(core, owner)
    expect(seller.mustChangePassword).toBe(true)
    expect(
      codeOf(() => changeOwnPassword(core, seller, { currentPassword: 'wrong', newPassword: 'new-pass-1' })),
    ).toBe('validation')
    const updated = changeOwnPassword(core, seller, { currentPassword: SELLER_PASSWORD, newPassword: 'new-pass-1' })
    expect(updated.mustChangePassword).toBe(false)
    expect(login(core, core.throttle, { username: 'seller', password: 'new-pass-1' }).id).toBe(seller.id)
  })

  it('requires being signed in', () => {
    const { core } = createTestCore()
    expect(codeOf(() => changeOwnPassword(core, null, { currentPassword: 'a', newPassword: 'bbbbbb' }))).toBe(
      'unauthenticated',
    )
  })
})
