/**
 * Error codes that can cross from the main process to the screens.
 * The screens translate each code; the English `message` is for logs only.
 */
export const ERROR_CODES = [
  'validation',
  'not_found',
  'forbidden',
  'unauthenticated',
  'conflict',
  'invalid_credentials',
  'too_many_attempts',
  'account_disabled',
  'setup_already_done',
  'last_owner',
  'cannot_change_self',
  'legal_verification_required',
  'backup_invalid',
  'backup_failed',
  'schema_too_new',
  'internal',
] as const
export type ErrorCode = (typeof ERROR_CODES)[number]

/** Per-field validation problems, keyed by field name. */
export type FieldErrors = Record<string, FieldErrorReason>
export type FieldErrorReason =
  | 'required'
  | 'too_short'
  | 'too_long'
  | 'invalid'
  | 'mismatch'
  | 'taken'
  | 'out_of_range'

export interface ApiErrorPayload {
  code: ErrorCode
  message: string
  fields?: FieldErrors
  /** Extra values the screen can show, e.g. seconds to wait. */
  params?: Record<string, string | number>
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiErrorPayload }
