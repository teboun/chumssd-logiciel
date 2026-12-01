import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { SessionUser } from '../shared/types'
import { setupShop } from './auth/service'
import { AppCore } from './context'
import { createUser } from './users/service'
import { loadSessionUser } from './users/records'

/** Test-only helpers. Not imported by the app. */

export function makeClock(start = '2026-11-04T09:00:00.000Z') {
  let time = Date.parse(start)
  return {
    now: () => new Date(time),
    advance(ms: number) {
      time += ms
    },
    set(iso: string) {
      time = Date.parse(iso)
    },
  }
}

export function createTestCore(dbPath = ':memory:') {
  const clock = makeClock()
  const core = new AppCore(dbPath, clock.now)
  return { core, clock }
}

export function tempDir(): { dir: string; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'optics-test-'))
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}

export const OWNER_PASSWORD = 'owner-secret'
export const SELLER_PASSWORD = 'seller-secret'

export function setupOwner(core: AppCore): SessionUser {
  return setupShop(core, {
    shop: { name: 'Optique Test', defaultLanguage: 'fr' },
    owner: { fullName: 'Owner Person', username: 'owner', password: OWNER_PASSWORD },
  })
}

export function addSeller(core: AppCore, owner: SessionUser, username = 'seller'): SessionUser {
  const summary = createUser(core, owner, {
    username,
    fullName: 'Seller Person',
    role: 'seller',
    password: SELLER_PASSWORD,
    language: null,
  })
  const seller = loadSessionUser(core, summary.id)
  if (!seller) throw new Error('seller not created')
  return seller
}
