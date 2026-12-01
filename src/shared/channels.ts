import type {
  AppStatus,
  AuditPage,
  AuditQuery,
  BackupRunResult,
  BackupSettingsInput,
  BackupStatus,
  ChangePasswordInput,
  CreateUserInput,
  HomeSummary,
  Language,
  LegalParameterView,
  LoginInput,
  RecordLegalParameterInput,
  ResetPasswordInput,
  SessionUser,
  SetupInput,
  SetUserActiveInput,
  Shop,
  ShopInput,
  UpdateUserInput,
  UserSummary,
} from './types'
import type { ApiResult } from './errors'

/**
 * The complete contract between the screens and the main process.
 * Every channel is checked in the main process (session + permission);
 * the screens can only call channels listed here.
 */
export interface Channels {
  'app.status': { input: void; output: AppStatus }
  'app.home': { input: void; output: HomeSummary }

  'auth.setup': { input: SetupInput; output: SessionUser }
  'auth.login': { input: LoginInput; output: SessionUser }
  'auth.logout': { input: void; output: null }
  'auth.changePassword': { input: ChangePasswordInput; output: SessionUser }
  'auth.setLanguage': { input: Language; output: SessionUser }

  'users.list': { input: void; output: UserSummary[] }
  'users.create': { input: CreateUserInput; output: UserSummary }
  'users.update': { input: UpdateUserInput; output: UserSummary }
  'users.setActive': { input: SetUserActiveInput; output: UserSummary }
  'users.resetPassword': { input: ResetPasswordInput; output: UserSummary }

  'shop.get': { input: void; output: Shop }
  'shop.update': { input: ShopInput; output: Shop }

  'legal.list': { input: void; output: LegalParameterView[] }
  'legal.record': { input: RecordLegalParameterInput; output: LegalParameterView }

  'backup.status': { input: void; output: BackupStatus }
  'backup.run': { input: void; output: BackupRunResult }
  'backup.updateSettings': { input: BackupSettingsInput; output: BackupStatus }
  /** Opens a folder picker in the main process. null = cancelled. */
  'backup.chooseFolder': { input: void; output: string | null }
  /** Restores a listed backup. The user is signed out afterwards. */
  'backup.restore': { input: { id: string }; output: { safetyBackup: string } }
  /** Opens a file picker, then restores the chosen file. null = cancelled. */
  'backup.restoreFromFile': { input: void; output: { safetyBackup: string } | null }
  'backup.openFolder': { input: void; output: null }

  'audit.list': { input: AuditQuery; output: AuditPage }
}

export type ChannelName = keyof Channels
export type ChannelInput<K extends ChannelName> = Channels[K]['input']
export type ChannelOutput<K extends ChannelName> = Channels[K]['output']

export const CHANNEL_NAMES = [
  'app.status',
  'app.home',
  'auth.setup',
  'auth.login',
  'auth.logout',
  'auth.changePassword',
  'auth.setLanguage',
  'users.list',
  'users.create',
  'users.update',
  'users.setActive',
  'users.resetPassword',
  'shop.get',
  'shop.update',
  'legal.list',
  'legal.record',
  'backup.status',
  'backup.run',
  'backup.updateSettings',
  'backup.chooseFolder',
  'backup.restore',
  'backup.restoreFromFile',
  'backup.openFolder',
  'audit.list',
] as const satisfies readonly ChannelName[]

// Compile-time check that CHANNEL_NAMES lists every channel.
type MissingChannels = Exclude<ChannelName, (typeof CHANNEL_NAMES)[number]>
const allChannelsListed: MissingChannels extends never ? true : MissingChannels = true
void allChannelsListed

/** What the preload script exposes on `window.optics`. */
export interface OpticsBridge {
  invoke<K extends ChannelName>(channel: K, input: ChannelInput<K>): Promise<ApiResult<ChannelOutput<K>>>
}
