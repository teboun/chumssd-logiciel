import { describe, expect, it } from 'vitest'
import { AppError } from '../errors'
import { addSeller, createTestCore, setupOwner } from '../testing'
import { countLegalToVerify, getEffectiveLegalValue, listLegalParameters, recordLegalParameter } from './service'

function codeOf(fn: () => unknown): string {
  try {
    fn()
  } catch (error) {
    if (error instanceof AppError) return error.code
    throw error
  }
  throw new Error('expected an AppError')
}

// Test values only: they are not real Algerian rates.
const SOURCE = 'Test source, art. 1'

describe('legal parameters', () => {
  it('start with no value: every known key needs verification', () => {
    const { core } = createTestCore()
    const owner = setupOwner(core)
    const params = listLegalParameters(core, owner)
    expect(params.length).toBeGreaterThan(0)
    expect(params.every((p) => p.status === 'missing' && p.value === null)).toBe(true)
    expect(countLegalToVerify(core)).toBe(params.length)
  })

  it('an unverified value is shown but can never be used in a calculation', () => {
    const { core } = createTestCore()
    const owner = setupOwner(core)
    recordLegalParameter(core, owner, {
      key: 'vat.standard_rate',
      value: '12.5',
      source: null,
      validFrom: '2026-01-01',
      verified: false,
    })
    const view = listLegalParameters(core, owner).find((p) => p.key === 'vat.standard_rate')
    expect(view?.status).toBe('legal_verification_required')
    expect(codeOf(() => getEffectiveLegalValue(core, 'vat.standard_rate', '2026-06-01'))).toBe(
      'legal_verification_required',
    )
  })

  it('verifying requires a source, then the value is usable', () => {
    const { core } = createTestCore()
    const owner = setupOwner(core)
    const input = { key: 'vat.standard_rate', value: '12.5', source: null, validFrom: '2026-01-01', verified: true }
    try {
      recordLegalParameter(core, owner, input)
      expect.fail('should throw')
    } catch (error) {
      expect((error as AppError).fields).toEqual({ source: 'required' })
    }
    recordLegalParameter(core, owner, { ...input, source: SOURCE })
    const effective = getEffectiveLegalValue(core, 'vat.standard_rate', '2026-06-01')
    expect(effective.value).toBe('12.5')
    expect(effective.versionId).toBeGreaterThan(0)
  })

  it('an unverified version on the same date can be replaced by a verified one', () => {
    const { core } = createTestCore()
    const owner = setupOwner(core)
    const base = { key: 'vat.reduced_rate', validFrom: '2026-01-01' }
    recordLegalParameter(core, owner, { ...base, value: '5', source: null, verified: false })
    const view = recordLegalParameter(core, owner, { ...base, value: '6', source: SOURCE, verified: true })
    expect(view.history).toHaveLength(1)
    expect(view.status).toBe('verified')
    expect(view.value).toBe('6')
  })

  it('a verified version is history: it cannot be replaced, updated or deleted', () => {
    const { core } = createTestCore()
    const owner = setupOwner(core)
    const input = { key: 'vat.standard_rate', value: '12.5', source: SOURCE, validFrom: '2026-01-01', verified: true }
    recordLegalParameter(core, owner, input)
    expect(codeOf(() => recordLegalParameter(core, owner, { ...input, value: '13' }))).toBe('conflict')
    expect(() => core.db.run("UPDATE legal_parameters SET value = '1'")).toThrow(/cannot be changed/)
    expect(() => core.db.run('DELETE FROM legal_parameters')).toThrow(/cannot be deleted/)
  })

  it('picks the version in force on each date, so old documents keep their old value', () => {
    const { core, clock } = createTestCore()
    const owner = setupOwner(core)
    const base = { key: 'vat.standard_rate', source: SOURCE, verified: true }
    recordLegalParameter(core, owner, { ...base, value: '10', validFrom: '2025-01-01' })
    recordLegalParameter(core, owner, { ...base, value: '11', validFrom: '2026-01-01' })
    expect(getEffectiveLegalValue(core, 'vat.standard_rate', '2025-12-31').value).toBe('10')
    expect(getEffectiveLegalValue(core, 'vat.standard_rate', '2026-01-01').value).toBe('11')
    expect(codeOf(() => getEffectiveLegalValue(core, 'vat.standard_rate', '2024-12-31'))).toBe(
      'legal_verification_required',
    )
    // A future version does not count today.
    recordLegalParameter(core, owner, { ...base, value: '12', validFrom: '2027-01-01' })
    clock.set('2026-11-04T09:00:00.000Z')
    expect(listLegalParameters(core, owner).find((p) => p.key === 'vat.standard_rate')?.value).toBe('11')
  })

  it('validates values, dates and keys', () => {
    const { core } = createTestCore()
    const owner = setupOwner(core)
    try {
      recordLegalParameter(core, owner, {
        key: 'vat.standard_rate',
        value: '150',
        source: SOURCE,
        validFrom: '2026-02-30',
        verified: true,
      })
      expect.fail('should throw')
    } catch (error) {
      expect((error as AppError).fields).toEqual({ value: 'out_of_range', validFrom: 'invalid' })
    }
    expect(
      codeOf(() =>
        recordLegalParameter(core, owner, { key: 'made.up', value: '1', source: SOURCE, validFrom: '2026-01-01', verified: true }),
      ),
    ).toBe('not_found')
  })

  it('only the owner can record values', () => {
    const { core } = createTestCore()
    const owner = setupOwner(core)
    const seller = addSeller(core, owner)
    expect(
      codeOf(() =>
        recordLegalParameter(core, seller, {
          key: 'vat.standard_rate',
          value: '1',
          source: SOURCE,
          validFrom: '2026-01-01',
          verified: true,
        }),
      ),
    ).toBe('forbidden')
  })
})
