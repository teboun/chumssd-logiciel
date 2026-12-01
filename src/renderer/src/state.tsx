import { createContext, useContext } from 'react'
import type { Permission } from '../../shared/auth'
import type { AppStatus, Language, SessionUser } from '../../shared/types'

export interface AppState {
  status: AppStatus
  /** Language shown right now (user's choice, else the shop default). */
  language: Language
  setUser(user: SessionUser | null): void
  /** Language for the login/setup screens, before anyone is signed in. */
  setGuestLanguage(language: Language): void
  refresh(): Promise<void>
}

export const AppStateContext = createContext<AppState | null>(null)

export function useAppState(): AppState {
  const state = useContext(AppStateContext)
  if (!state) throw new Error('useAppState() used outside <AppStateContext>')
  return state
}

export function useUser(): SessionUser {
  const { status } = useAppState()
  if (!status.user) throw new Error('useUser() used while signed out')
  return status.user
}

export function useCan(permission: Permission): boolean {
  const { status } = useAppState()
  return status.user?.permissions.includes(permission) ?? false
}
