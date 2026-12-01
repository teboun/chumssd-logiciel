import type { CoreContext } from '../context'

/** Small key/value settings that belong to this shop's database. */
export const SETTING_KEYS = {
  backupExtraDir: 'backup.extra_dir',
  backupKeepCount: 'backup.keep_count',
  backupLastAt: 'backup.last_at',
  backupLastError: 'backup.last_error',
} as const

export type SettingKey = (typeof SETTING_KEYS)[keyof typeof SETTING_KEYS]

export function getSetting(ctx: CoreContext, key: SettingKey): string | null {
  return ctx.db.get<{ value: string }>('SELECT value FROM app_settings WHERE key = @key', { key })?.value ?? null
}

export function setSetting(ctx: CoreContext, key: SettingKey, value: string | null): void {
  if (value === null) {
    ctx.db.run('DELETE FROM app_settings WHERE key = @key', { key })
  } else {
    ctx.db.run(
      `INSERT INTO app_settings (key, value) VALUES (@key, @value)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
      { key, value },
    )
  }
}
