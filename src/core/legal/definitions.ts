import type { LegalUnit } from '../../shared/types'

export interface LegalParameterDefinition {
  key: string
  unit: LegalUnit
}

/**
 * The legal values the app knows how to use. Only the *keys* live in code:
 * every value is entered by the owner from an official source (Loi de
 * finances, CNAS convention...) and is versioned by date. No value is ever
 * guessed or defaulted here.
 *
 * Later phases add their own keys (stamp duty on cash payments, CNAS and
 * CASNOS tariffs for optical products) next to the code that uses them.
 */
export const LEGAL_PARAMETERS: readonly LegalParameterDefinition[] = [
  { key: 'vat.standard_rate', unit: 'percent' },
  { key: 'vat.reduced_rate', unit: 'percent' },
]

export function findDefinition(key: string): LegalParameterDefinition | undefined {
  return LEGAL_PARAMETERS.find((d) => d.key === key)
}
