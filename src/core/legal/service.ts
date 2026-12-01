import type {
  LegalParameterVersion,
  LegalParameterView,
  LegalStatus,
  RecordLegalParameterInput,
  SessionUser,
} from '../../shared/types'
import { recordAudit } from '../audit/service'
import { assertCan, assertSignedIn } from '../auth/guard'
import type { CoreContext } from '../context'
import { AppError, Validator } from '../errors'
import { findDefinition, LEGAL_PARAMETERS, type LegalParameterDefinition } from './definitions'

interface LegalRow {
  id: number
  key: string
  value: string | null
  status: Exclude<LegalStatus, 'missing'>
  source: string | null
  valid_from: string
  created_at: string
  verified_at: string | null
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
const DECIMAL = /^\d{1,12}(\.\d{1,4})?$/

export function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function isRealDate(value: string): boolean {
  if (!DATE.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && isoDate(parsed) === value
}

function versionsOf(ctx: CoreContext, key: string): LegalRow[] {
  return ctx.db.all<LegalRow>(
    'SELECT * FROM legal_parameters WHERE key = @key ORDER BY valid_from DESC',
    { key },
  )
}

/** The version in force on `date` (latest valid_from on or before it), any status. */
function inForce(rows: LegalRow[], date: string): LegalRow | undefined {
  return rows.find((row) => row.valid_from <= date)
}

function toView(def: LegalParameterDefinition, rows: LegalRow[], date: string): LegalParameterView {
  const current = inForce(rows, date)
  return {
    key: def.key,
    unit: def.unit,
    status: current ? current.status : 'missing',
    value: current?.value ?? null,
    source: current?.source ?? null,
    validFrom: current?.valid_from ?? null,
    verifiedAt: current?.verified_at ?? null,
    history: rows.map(
      (row): LegalParameterVersion => ({
        id: row.id,
        value: row.value,
        status: row.status,
        source: row.source,
        validFrom: row.valid_from,
        createdAt: row.created_at,
      }),
    ),
  }
}

export function listLegalParameters(ctx: CoreContext, actor: SessionUser | null): LegalParameterView[] {
  assertSignedIn(actor)
  const today = isoDate(ctx.now())
  return LEGAL_PARAMETERS.map((def) => toView(def, versionsOf(ctx, def.key), today))
}

/** How many known legal values have no verified version in force today. */
export function countLegalToVerify(ctx: CoreContext): number {
  const today = isoDate(ctx.now())
  return LEGAL_PARAMETERS.filter((def) => inForce(versionsOf(ctx, def.key), today)?.status !== 'verified').length
}

/**
 * Records a value from a given date. A new date creates a new version;
 * history is kept. On the same date, an unverified version may be replaced
 * (typically to mark it verified); a verified version never changes.
 */
export function recordLegalParameter(
  ctx: CoreContext,
  actor: SessionUser | null,
  input: RecordLegalParameterInput,
): LegalParameterView {
  assertCan(actor, 'legal.manage')
  const def = typeof input?.key === 'string' ? findDefinition(input.key) : undefined
  if (!def) throw new AppError('not_found', `Unknown legal parameter ${String(input?.key)}`)

  const v = new Validator()
  const value = v.requiredText('value', input.value, 20)
  if (value) {
    v.check('value', DECIMAL.test(value))
    if (def.unit === 'percent' && DECIMAL.test(value)) v.check('value', Number(value) <= 100, 'out_of_range')
  }
  const validFrom = v.requiredText('validFrom', input.validFrom, 10)
  if (validFrom) v.check('validFrom', isRealDate(validFrom))
  const verified = input.verified === true
  const source = v.optionalText('source', input.source, 300)
  if (verified && !source) v.fail('source', 'required')
  v.throwIfInvalid()

  const at = ctx.now().toISOString()
  return ctx.db.transaction(() => {
    const existing = ctx.db.get<LegalRow>(
      'SELECT * FROM legal_parameters WHERE key = @key AND valid_from = @validFrom',
      { key: def.key, validFrom },
    )
    if (existing?.status === 'verified') {
      throw new AppError('conflict', `A verified ${def.key} already exists from ${validFrom}`, {
        fields: { validFrom: 'taken' },
      })
    }
    const row = {
      value,
      status: verified ? 'verified' : 'legal_verification_required',
      source,
      verifiedBy: verified ? actor.id : null,
      verifiedAt: verified ? at : null,
    }
    if (existing) {
      ctx.db.run(
        `UPDATE legal_parameters
            SET value = @value, status = @status, source = @source, verified_by = @verifiedBy, verified_at = @verifiedAt
          WHERE id = @id`,
        { ...row, id: existing.id },
      )
    } else {
      ctx.db.run(
        `INSERT INTO legal_parameters (key, value, status, source, valid_from, created_by, created_at, verified_by, verified_at)
         VALUES (@key, @value, @status, @source, @validFrom, @createdBy, @at, @verifiedBy, @verifiedAt)`,
        { ...row, key: def.key, validFrom, createdBy: actor.id, at },
      )
    }
    recordAudit(ctx, {
      userId: actor.id,
      action: existing ? 'legal.replace_unverified' : 'legal.record',
      entity: 'legal_parameter',
      entityId: def.key,
      details: {
        validFrom,
        value,
        status: row.status,
        source,
        ...(existing ? { previous: { value: existing.value, source: existing.source } } : {}),
      },
    })
    return toView(def, versionsOf(ctx, def.key), isoDate(ctx.now()))
  })
}

export interface EffectiveLegalValue {
  key: string
  value: string
  /** legal_parameters.id — stored on every document that used this value. */
  versionId: number
  validFrom: string
}

/**
 * The verified value in force on `date`. Calculations must use this and
 * nothing else; an unverified or missing value stops the calculation.
 */
export function getEffectiveLegalValue(ctx: CoreContext, key: string, date: string): EffectiveLegalValue {
  if (!findDefinition(key)) throw new Error(`Unknown legal parameter ${key}`)
  const current = inForce(versionsOf(ctx, key), date)
  if (!current || current.status !== 'verified' || current.value === null) {
    throw new AppError('legal_verification_required', `${key} has no verified value on ${date}`, {
      params: { key },
    })
  }
  return { key, value: current.value, versionId: current.id, validFrom: current.valid_from }
}
