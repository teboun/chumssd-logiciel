import type { Permission, Role } from './auth'

export type Language = 'fr' | 'ar'
export const LANGUAGES: readonly Language[] = ['fr', 'ar']

export function isLanguage(value: unknown): value is Language {
  return value === 'fr' || value === 'ar'
}

// ---------- Session & app ----------

export interface SessionUser {
  id: number
  username: string
  fullName: string
  role: Role
  /** null = use the shop's default language */
  language: Language | null
  mustChangePassword: boolean
  permissions: Permission[]
}

export interface AppStatus {
  needsSetup: boolean
  shopName: string | null
  defaultLanguage: Language
  user: SessionUser | null
  version: string
}

// ---------- Shop ----------

export interface Shop {
  name: string
  legalName: string | null
  address: string | null
  city: string | null
  phone: string | null
  email: string | null
  /** Numéro d'identification fiscale */
  nif: string | null
  /** Numéro d'identification statistique */
  nis: string | null
  /** Registre du commerce */
  rc: string | null
  /** Article d'imposition */
  ai: string | null
  defaultLanguage: Language
  currency: string
}

export type ShopInput = Omit<Shop, 'currency'>

export interface SetupInput {
  shop: { name: string; defaultLanguage: Language }
  owner: { fullName: string; username: string; password: string }
}

// ---------- Auth & users ----------

export interface LoginInput {
  username: string
  password: string
}

export interface ChangePasswordInput {
  currentPassword: string
  newPassword: string
}

export interface UserSummary {
  id: number
  username: string
  fullName: string
  role: Role
  language: Language | null
  isActive: boolean
  mustChangePassword: boolean
  lastLoginAt: string | null
  createdAt: string
}

export interface CreateUserInput {
  username: string
  fullName: string
  role: Role
  password: string
  language: Language | null
}

export interface UpdateUserInput {
  id: number
  fullName: string
  role: Role
  language: Language | null
}

export interface SetUserActiveInput {
  id: number
  active: boolean
}

export interface ResetPasswordInput {
  id: number
  newPassword: string
}

// ---------- Legal parameters ----------

export type LegalUnit = 'percent' | 'dzd'
export type LegalStatus = 'missing' | 'legal_verification_required' | 'verified'

export interface LegalParameterView {
  key: string
  unit: LegalUnit
  /** Status of the value in force today. */
  status: LegalStatus
  value: string | null
  source: string | null
  validFrom: string | null
  verifiedAt: string | null
  history: LegalParameterVersion[]
}

export interface LegalParameterVersion {
  id: number
  value: string | null
  status: Exclude<LegalStatus, 'missing'>
  source: string | null
  validFrom: string
  createdAt: string
}

export interface RecordLegalParameterInput {
  key: string
  value: string
  source: string | null
  /** YYYY-MM-DD */
  validFrom: string
  verified: boolean
}

// ---------- Backups ----------

export type BackupReason = 'auto' | 'manual' | 'quit' | 'pre-restore'
export type BackupLocation = 'local' | 'extra'

export interface BackupInfo {
  /** Opaque id, resolved by the main process. Never a path from the screen. */
  id: string
  name: string
  reason: BackupReason
  createdAt: string
  sizeBytes: number
  location: BackupLocation
}

export interface BackupStatus {
  lastBackupAt: string | null
  lastError: string | null
  localDir: string
  extraDir: string | null
  extraDirReachable: boolean
  keepCount: number
  backups: BackupInfo[]
}

export interface BackupSettingsInput {
  extraDir: string | null
  keepCount: number
}

export interface BackupRunResult {
  backup: BackupInfo
  /** Set when the copy to the extra folder (USB / cloud) failed. */
  extraCopyError: string | null
}

// ---------- Audit ----------

export interface AuditEntry {
  id: number
  at: string
  userId: number | null
  username: string | null
  action: string
  entity: string | null
  entityId: string | null
  details: Record<string, unknown> | null
}

export interface AuditQuery {
  beforeId?: number
  limit?: number
}

export interface AuditPage {
  entries: AuditEntry[]
  hasMore: boolean
}

// ---------- Home ----------

export interface HomeSummary {
  legalToVerify: number
  lastBackupAt: string | null
  backupOverdue: boolean
  lastBackupError: string | null
}
