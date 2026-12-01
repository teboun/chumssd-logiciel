import { Alert, Button, Center, Loader, Stack, useDirection } from '@mantine/core'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, Route, Routes } from 'react-router'
import type { Permission } from '../../shared/auth'
import type { AppStatus, Language, SessionUser } from '../../shared/types'
import { call, onSessionLost } from './api'
import { Layout } from './components/Layout'
import i18n, { directionOf, useErrorText } from './i18n'
import { AuditPage } from './pages/AuditPage'
import { BackupsPage } from './pages/BackupsPage'
import { ForcedPasswordPage } from './pages/ForcedPasswordPage'
import { HomePage } from './pages/HomePage'
import { LegalPage } from './pages/LegalPage'
import { LoginPage } from './pages/LoginPage'
import { SetupPage } from './pages/SetupPage'
import { ShopPage } from './pages/ShopPage'
import { UsersPage } from './pages/UsersPage'
import { AppStateContext, useCan, type AppState } from './state'

function RequirePermission({ permission, children }: { permission: Permission; children: ReactNode }) {
  return useCan(permission) ? children : <Navigate to="/" replace />
}

export function App() {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const { setDirection } = useDirection()
  const [status, setStatus] = useState<AppStatus | null>(null)
  const [loadError, setLoadError] = useState<unknown>(null)
  const [guestLanguage, setGuestLanguage] = useState<Language | null>(null)

  const refresh = useCallback(async () => {
    try {
      setStatus(await call('app.status'))
      setLoadError(null)
    } catch (error) {
      setLoadError(error)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    call('app.status').then(
      (value) => !cancelled && setStatus(value),
      (error: unknown) => !cancelled && setLoadError(error),
    )
    const stopListening = onSessionLost(() => void refresh())
    return () => {
      cancelled = true
      stopListening()
    }
  }, [refresh])

  const language: Language = status?.user?.language ?? guestLanguage ?? status?.defaultLanguage ?? 'fr'

  useEffect(() => {
    const dir = directionOf(language)
    void i18n.changeLanguage(language)
    document.documentElement.lang = language
    document.documentElement.dir = dir
    setDirection(dir)
  }, [language, setDirection])

  const state = useMemo<AppState | null>(
    () =>
      status && {
        status,
        language,
        setUser: (user: SessionUser | null) => setStatus((s) => (s ? { ...s, user } : s)),
        setGuestLanguage,
        refresh,
      },
    [status, language, refresh],
  )

  if (loadError) {
    return (
      <Center h="100%">
        <Stack align="center">
          <Alert color="red" title={t('errors.title')}>
            {errorText.message(loadError)}
          </Alert>
          <Button onClick={() => void refresh()}>{t('common.retry')}</Button>
        </Stack>
      </Center>
    )
  }
  if (!state || !status) {
    return (
      <Center h="100%">
        <Loader />
      </Center>
    )
  }

  let content: ReactNode
  if (status.needsSetup) content = <SetupPage />
  else if (!status.user) content = <LoginPage />
  else if (status.user.mustChangePassword) content = <ForcedPasswordPage />
  else {
    content = (
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<HomePage />} />
          <Route
            path="users"
            element={
              <RequirePermission permission="users.manage">
                <UsersPage />
              </RequirePermission>
            }
          />
          <Route
            path="settings/shop"
            element={
              <RequirePermission permission="shop.manage">
                <ShopPage />
              </RequirePermission>
            }
          />
          <Route
            path="settings/legal"
            element={
              <RequirePermission permission="legal.manage">
                <LegalPage />
              </RequirePermission>
            }
          />
          <Route
            path="backups"
            element={
              <RequirePermission permission="backup.manage">
                <BackupsPage />
              </RequirePermission>
            }
          />
          <Route
            path="audit"
            element={
              <RequirePermission permission="audit.view">
                <AuditPage />
              </RequirePermission>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    )
  }

  return <AppStateContext.Provider value={state}>{content}</AppStateContext.Provider>
}
