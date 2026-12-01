import type { Language, SessionUser, Shop, ShopInput } from '../../shared/types'
import { isLanguage } from '../../shared/types'
import { recordAudit } from '../audit/service'
import { assertCan, assertSignedIn } from '../auth/guard'
import type { CoreContext } from '../context'
import { AppError, Validator } from '../errors'

interface ShopRow {
  name: string
  legal_name: string | null
  address: string | null
  city: string | null
  phone: string | null
  email: string | null
  nif: string | null
  nis: string | null
  rc: string | null
  ai: string | null
  default_language: Language
  currency: string
}

function toShop(row: ShopRow): Shop {
  return {
    name: row.name,
    legalName: row.legal_name,
    address: row.address,
    city: row.city,
    phone: row.phone,
    email: row.email,
    nif: row.nif,
    nis: row.nis,
    rc: row.rc,
    ai: row.ai,
    defaultLanguage: row.default_language,
    currency: row.currency,
  }
}

/** Shop identity without a permission check: used for the login screen. */
export function readShop(ctx: CoreContext): Shop | null {
  const row = ctx.db.get<ShopRow>('SELECT * FROM shop WHERE id = 1')
  return row ? toShop(row) : null
}

export function getShop(ctx: CoreContext, actor: SessionUser | null): Shop {
  assertSignedIn(actor)
  const shop = readShop(ctx)
  if (!shop) throw new AppError('not_found', 'Shop is not set up')
  return shop
}

// Algerian identifiers are digits (RC may also contain letters, slashes and
// dashes, e.g. "16/00-1234567 B 22"). Only the character set is checked;
// the exact length rules are not enforced here.
const DIGITS = /^[0-9 ]+$/
const RC_CHARS = /^[0-9A-Za-z /-]+$/

export function updateShop(ctx: CoreContext, actor: SessionUser | null, input: ShopInput): Shop {
  assertCan(actor, 'shop.manage')
  const v = new Validator()
  const next = {
    name: v.requiredText('name', input?.name, 120),
    legal_name: v.optionalText('legalName', input?.legalName, 200),
    address: v.optionalText('address', input?.address, 300),
    city: v.optionalText('city', input?.city, 100),
    phone: v.optionalText('phone', input?.phone, 50),
    email: v.optionalText('email', input?.email, 120),
    nif: v.optionalText('nif', input?.nif, 30),
    nis: v.optionalText('nis', input?.nis, 30),
    rc: v.optionalText('rc', input?.rc, 40),
    ai: v.optionalText('ai', input?.ai, 30),
  }
  v.check('defaultLanguage', isLanguage(input?.defaultLanguage))
  if (next.email) v.check('email', /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next.email))
  if (next.nif) v.check('nif', DIGITS.test(next.nif))
  if (next.nis) v.check('nis', DIGITS.test(next.nis))
  if (next.ai) v.check('ai', DIGITS.test(next.ai))
  if (next.rc) v.check('rc', RC_CHARS.test(next.rc))
  v.throwIfInvalid()

  const before = getShop(ctx, actor)
  return ctx.db.transaction(() => {
    ctx.db.run(
      `UPDATE shop SET name = @name, legal_name = @legal_name, address = @address, city = @city,
              phone = @phone, email = @email, nif = @nif, nis = @nis, rc = @rc, ai = @ai,
              default_language = @default_language, updated_at = @at
        WHERE id = 1`,
      { ...next, default_language: input.defaultLanguage, at: ctx.now().toISOString() },
    )
    const after = getShop(ctx, actor)
    const changed = (Object.keys(after) as (keyof Shop)[]).filter((k) => before[k] !== after[k])
    recordAudit(ctx, { userId: actor.id, action: 'shop.update', entity: 'shop', entityId: 1, details: { changed } })
    return after
  })
}
