import { Button, Divider, PasswordInput, SegmentedControl, Stack, Text, TextInput } from '@mantine/core'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { PASSWORD_MIN_LENGTH } from '../../../shared/auth'
import type { Language } from '../../../shared/types'
import { ApiError, call } from '../api'
import { AuthCard, ErrorAlert, isValidationError } from '../components/common'
import { useErrorText } from '../i18n'
import { useAppState } from '../state'

export function SetupPage() {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const { language, setGuestLanguage, refresh } = useAppState()
  const [shopName, setShopName] = useState('')
  const [fullName, setFullName] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (password !== confirm) {
      setError(new ApiError({ code: 'validation', message: 'mismatch', fields: { confirm: 'mismatch' } }))
      return
    }
    setBusy(true)
    try {
      await call('auth.setup', {
        shop: { name: shopName, defaultLanguage: language },
        owner: { fullName, username, password },
      })
      await refresh()
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }

  return (
    <AuthCard title={t('setup.title')} subtitle={t('setup.subtitle')} width={480}>
      <form onSubmit={(e) => void submit(e)}>
        <Stack>
          {!isValidationError(error) && <ErrorAlert error={error} />}
          <Text fw={600} size="sm">
            {t('setup.shopSection')}
          </Text>
          <TextInput
            label={t('setup.shopName')}
            value={shopName}
            onChange={(e) => setShopName(e.currentTarget.value)}
            error={errorText.field(error, 'shopName')}
            required
            autoFocus
          />
          <Stack gap={4}>
            <Text size="sm" fw={500}>
              {t('setup.defaultLanguage')}
            </Text>
            <SegmentedControl
              value={language}
              onChange={(value) => setGuestLanguage(value as Language)}
              data={[
                { value: 'fr', label: t('language.fr') },
                { value: 'ar', label: t('language.ar') },
              ]}
            />
          </Stack>
          <Divider my="xs" />
          <Text fw={600} size="sm">
            {t('setup.ownerSection')}
          </Text>
          <TextInput
            label={t('setup.fullName')}
            value={fullName}
            onChange={(e) => setFullName(e.currentTarget.value)}
            error={errorText.field(error, 'fullName')}
            required
          />
          <TextInput
            label={t('setup.username')}
            description={t('setup.usernameHint')}
            value={username}
            onChange={(e) => setUsername(e.currentTarget.value)}
            error={errorText.field(error, 'username')}
            autoComplete="username"
            classNames={{ input: 'ltr' }}
            required
          />
          <PasswordInput
            label={t('setup.password')}
            description={t('common.passwordHint', { min: PASSWORD_MIN_LENGTH })}
            value={password}
            onChange={(e) => setPassword(e.currentTarget.value)}
            error={errorText.field(error, 'password')}
            autoComplete="new-password"
            required
          />
          <PasswordInput
            label={t('setup.confirmPassword')}
            value={confirm}
            onChange={(e) => setConfirm(e.currentTarget.value)}
            error={errorText.field(error, 'confirm')}
            autoComplete="new-password"
            required
          />
          <Button type="submit" loading={busy} mt="sm">
            {t('setup.submit')}
          </Button>
        </Stack>
      </form>
    </AuthCard>
  )
}
