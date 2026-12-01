import { Alert, Anchor, Stack } from '@mantine/core'
import { useTranslation } from 'react-i18next'
import { call } from '../api'
import { ChangePasswordForm } from '../components/ChangePasswordForm'
import { AuthCard } from '../components/common'
import { useAppState } from '../state'

/** Shown after login when the owner set a temporary password for this user. */
export function ForcedPasswordPage() {
  const { t } = useTranslation()
  const { setUser } = useAppState()

  async function logout() {
    await call('auth.logout')
    setUser(null)
  }

  return (
    <AuthCard title={t('changePassword.title')}>
      <Stack>
        <Alert color="yellow">{t('changePassword.forcedNotice')}</Alert>
        <ChangePasswordForm />
        <Anchor component="button" type="button" size="sm" c="dimmed" onClick={() => void logout()}>
          {t('userMenu.logout')}
        </Anchor>
      </Stack>
    </AuthCard>
  )
}
