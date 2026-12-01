import { Button, Modal, PasswordInput, Stack } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { PASSWORD_MIN_LENGTH } from '../../../shared/auth'
import { ApiError, call } from '../api'
import { useErrorText } from '../i18n'
import { useAppState } from '../state'
import { ErrorAlert, isValidationError } from './common'

export function ChangePasswordForm({ onDone }: { onDone?: () => void }) {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const { setUser } = useAppState()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (next !== confirm) {
      setError(new ApiError({ code: 'validation', message: 'mismatch', fields: { confirm: 'mismatch' } }))
      return
    }
    setBusy(true)
    try {
      const user = await call('auth.changePassword', { currentPassword: current, newPassword: next })
      notifications.show({ color: 'teal', message: t('changePassword.done') })
      setUser(user)
      onDone?.()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)}>
      <Stack>
        {!isValidationError(error) && <ErrorAlert error={error} />}
        <PasswordInput
          label={t('changePassword.current')}
          value={current}
          onChange={(e) => setCurrent(e.currentTarget.value)}
          error={errorText.field(error, 'currentPassword')}
          autoComplete="current-password"
          data-autofocus
          required
        />
        <PasswordInput
          label={t('changePassword.next')}
          description={t('common.passwordHint', { min: PASSWORD_MIN_LENGTH })}
          value={next}
          onChange={(e) => setNext(e.currentTarget.value)}
          error={errorText.field(error, 'newPassword')}
          autoComplete="new-password"
          required
        />
        <PasswordInput
          label={t('changePassword.confirm')}
          value={confirm}
          onChange={(e) => setConfirm(e.currentTarget.value)}
          error={errorText.field(error, 'confirm')}
          autoComplete="new-password"
          required
        />
        <Button type="submit" loading={busy}>
          {t('changePassword.submit')}
        </Button>
      </Stack>
    </form>
  )
}

export function ChangePasswordModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <Modal opened={opened} onClose={onClose} title={t('changePassword.title')}>
      {opened && <ChangePasswordForm onDone={onClose} />}
    </Modal>
  )
}
