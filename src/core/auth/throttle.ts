const MAX_FAILURES = 5
const LOCK_SECONDS = 60

interface Entry {
  failures: number
  lockedUntil: number
}

/**
 * Slows down password guessing at the shop computer: after 5 wrong
 * passwords for a username, that username is locked for one minute.
 * Kept in memory only; restarting the app clears it.
 */
export class LoginThrottle {
  private readonly entries = new Map<string, Entry>()
  private readonly clock: () => Date

  constructor(clock: () => Date) {
    this.clock = clock
  }

  /** Seconds left before this username may try again; 0 if allowed. */
  secondsLocked(username: string): number {
    const entry = this.entries.get(username.toLowerCase())
    if (!entry) return 0
    const left = entry.lockedUntil - this.clock().getTime()
    return left > 0 ? Math.ceil(left / 1000) : 0
  }

  recordFailure(username: string): void {
    const key = username.toLowerCase()
    const entry = this.entries.get(key) ?? { failures: 0, lockedUntil: 0 }
    entry.failures++
    if (entry.failures >= MAX_FAILURES) {
      entry.lockedUntil = this.clock().getTime() + LOCK_SECONDS * 1000
      entry.failures = 0
    }
    this.entries.set(key, entry)
  }

  recordSuccess(username: string): void {
    this.entries.delete(username.toLowerCase())
  }
}
