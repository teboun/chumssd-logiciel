import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { join } from 'node:path'

const MAX_BYTES = 5 * 1024 * 1024

/**
 * Plain-text log in the app's data folder (logs/optics.log). Full error
 * details go here; the screens only ever see an error code.
 */
export class Logger {
  private readonly file: string

  constructor(dir: string) {
    mkdirSync(dir, { recursive: true })
    this.file = join(dir, 'optics.log')
  }

  info(message: string): void {
    this.write('INFO', message)
  }

  warn(message: string): void {
    this.write('WARN', message)
  }

  error(message: string, error?: unknown): void {
    const detail = error instanceof Error ? `\n${error.stack ?? error.message}` : error ? `\n${String(error)}` : ''
    this.write('ERROR', `${message}${detail}`)
  }

  private write(level: string, message: string): void {
    const line = `${new Date().toISOString()} ${level} ${message}\n`
    try {
      if (existsSync(this.file) && statSync(this.file).size > MAX_BYTES) {
        renameSync(this.file, `${this.file}.1`)
      }
      appendFileSync(this.file, line)
    } catch {
      // The log itself failed (disk full?): fall back to the console.
    }
    if (level === 'ERROR') console.error(line.trimEnd())
    else console.log(line.trimEnd())
  }
}
