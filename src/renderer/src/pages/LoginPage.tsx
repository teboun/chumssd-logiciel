import { Button, PasswordInput, Stack, TextInput } from '@mantine/core'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { call } from '../api'
import { AuthCard, ErrorAlert } from '../components/common'
import { useAppState } from '../state'

export function LoginPage() {
  const { t } = useTranslation()
  const { status, setUser } = useAppState()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      setUser(await call('auth.login', { username, password }))
    } catch (err) {
      setError(err)
      setPassword('')
      setBusy(false)
    }
  }

  return (
    <AuthCard title={status.shopName ?? t('login.title')} subtitle={t('login.title')}>
      <form onSubmit={(e) => void submit(e)}>
        <Stack>
          <ErrorAlert error={error} />
          <TextInput
            label={t('login.username')}
            value={username}
            onChange={(e) => setUsername(e.currentTarget.value)}
            autoComplete="username"
            classNames={{ input: 'ltr' }}
            autoFocus
            required
          />
          <PasswordInput
            label={t('login.password')}
            value={password}
            onChange={(e) => setPassword(e.currentTarget.value)}
            autoComplete="current-password"
            required
          />
          <Button type="submit" loading={busy} mt="sm">
            {t('login.submit')}
          </Button>
        </Stack>
      </form>
    </AuthCard>
  )
}
