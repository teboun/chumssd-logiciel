import type { ApiErrorPayload, ErrorCode, FieldErrorReason, FieldErrors } from '../shared/errors'

/**
 * An expected, user-facing failure. Anything that is not an AppError is
 * treated as an internal bug: logged in full, shown to the user as a
 * generic "something went wrong" without any internal detail.
 */
export class AppError extends Error {
  readonly code: ErrorCode
  readonly fields?: FieldErrors
  readonly params?: Record<string, string | number>

  constructor(
    code: ErrorCode,
    message: string,
    extra: { fields?: FieldErrors; params?: Record<string, string | number> } = {},
  ) {
    super(message)
    this.name = 'AppError'
    this.code = code
    if (extra.fields) this.fields = extra.fields
    if (extra.params) this.params = extra.params
  }

  toPayload(): ApiErrorPayload {
    const payload: ApiErrorPayload = { code: this.code, message: this.message }
    if (this.fields) payload.fields = this.fields
    if (this.params) payload.params = this.params
    return payload
  }
}

/** Collects per-field problems, then throws one validation error. */
export class Validator {
  private readonly errors: FieldErrors = {}

  fail(field: string, reason: FieldErrorReason): void {
    if (!(field in this.errors)) this.errors[field] = reason
  }

  /** Trimmed required text. Returns '' when invalid (an error is recorded). */
  requiredText(field: string, value: unknown, max = 200, min = 1): string {
    if (typeof value !== 'string' || value.trim() === '') {
      this.fail(field, 'required')
      return ''
    }
    const text = value.trim()
    if (text.length < min) this.fail(field, 'too_short')
    if (text.length > max) this.fail(field, 'too_long')
    return text
  }

  /** Trimmed optional text; empty becomes null. */
  optionalText(field: string, value: unknown, max = 200): string | null {
    if (value === null || value === undefined) return null
    if (typeof value !== 'string') {
      this.fail(field, 'invalid')
      return null
    }
    const text = value.trim()
    if (text === '') return null
    if (text.length > max) this.fail(field, 'too_long')
    return text
  }

  check(field: string, ok: boolean, reason: FieldErrorReason = 'invalid'): void {
    if (!ok) this.fail(field, reason)
  }

  get valid(): boolean {
    return Object.keys(this.errors).length === 0
  }

  throwIfInvalid(): void {
    if (!this.valid) {
      throw new AppError('validation', `Invalid input: ${JSON.stringify(this.errors)}`, {
        fields: { ...this.errors },
      })
    }
  }
}

export function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
}
