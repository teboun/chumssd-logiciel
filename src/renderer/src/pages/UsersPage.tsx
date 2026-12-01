import { ActionIcon, Badge, Button, Group, Menu, Modal, Paper, PasswordInput, Select, Stack, Table, Text, TextInput } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { IconDots, IconKey, IconPencil, IconPlus, IconUserCheck, IconUserOff } from '@tabler/icons-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { PASSWORD_MIN_LENGTH, ROLES, type Role } from '../../../shared/auth'
import type { Language, UserSummary } from '../../../shared/types'
import { call, useLoad } from '../api'
import { ErrorAlert, isValidationError, PageHeader, PageLoader } from '../components/common'
import { useErrorText, useFormat } from '../i18n'
import { useUser } from '../state'

type Dialog = { kind: 'create' } | { kind: 'edit'; user: UserSummary } | { kind: 'reset'; user: UserSummary } | null

export function UsersPage() {
  const { t } = useTranslation()
  const format = useFormat()
  const errorText = useErrorText()
  const me = useUser()
  const users = useLoad(() => call('users.list'))
  const [dialog, setDialog] = useState<Dialog>(null)

  async function toggleActive(user: UserSummary) {
    try {
      await call('users.setActive', { id: user.id, active: !user.isActive })
      notifications.show({ color: 'teal', message: user.isActive ? t('users.disabledDone') : t('users.enabledDone') })
      users.reload()
    } catch (err) {
      notifications.show({ color: 'red', message: errorText.message(err) })
    }
  }

  function done(message: string) {
    setDialog(null)
    notifications.show({ color: 'teal', message })
    users.reload()
  }

  return (
    <>
      <PageHeader
        title={t('users.title')}
        subtitle={t('users.subtitle')}
        actions={
          <Button leftSection={<IconPlus size={16} />} onClick={() => setDialog({ kind: 'create' })}>
            {t('users.add')}
          </Button>
        }
      />
      <ErrorAlert error={users.error} />
      {users.loading && <PageLoader />}
      {users.data && (
        <Paper withBorder>
          <Table verticalSpacing="sm" highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('users.fullName')}</Table.Th>
                <Table.Th>{t('users.username')}</Table.Th>
                <Table.Th>{t('users.role')}</Table.Th>
                <Table.Th>{t('users.language')}</Table.Th>
                <Table.Th>{t('users.status')}</Table.Th>
                <Table.Th>{t('users.lastLogin')}</Table.Th>
                <Table.Th w={60} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {users.data.map((user) => (
                <Table.Tr key={user.id} opacity={user.isActive ? 1 : 0.55}>
                  <Table.Td>
                    <Text fw={500}>
                      {user.fullName}
                      {user.id === me.id && (
                        <Text span c="dimmed" size="sm">
                          {' '}
                          ({t('users.you')})
                        </Text>
                      )}
                    </Text>
                    {user.mustChangePassword && (
                      <Text size="xs" c="orange">
                        {t('users.mustChange')}
                      </Text>
                    )}
                  </Table.Td>
                  <Table.Td>
                    <Text span className="ltr">
                      {user.username}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Badge variant="light" color={user.role === 'owner' ? 'grape' : 'blue'}>
                      {t(`roles.${user.role}`)}
                    </Badge>
                  </Table.Td>
                  <Table.Td>{user.language ? t(`language.${user.language}`) : t('language.shopDefault')}</Table.Td>
                  <Table.Td>
                    <Badge variant="dot" color={user.isActive ? 'teal' : 'gray'}>
                      {user.isActive ? t('users.active') : t('users.disabled')}
                    </Badge>
                  </Table.Td>
                  <Table.Td>{user.lastLoginAt ? format.dateTime(user.lastLoginAt) : t('common.never')}</Table.Td>
                  <Table.Td>
                    <Menu position="bottom-end">
                      <Menu.Target>
                        <ActionIcon variant="subtle" color="gray" aria-label={t('common.actions')}>
                          <IconDots size={18} />
                        </ActionIcon>
                      </Menu.Target>
                      <Menu.Dropdown>
                        <Menu.Item leftSection={<IconPencil size={16} />} onClick={() => setDialog({ kind: 'edit', user })}>
                          {t('common.edit')}
                        </Menu.Item>
                        <Menu.Item leftSection={<IconKey size={16} />} onClick={() => setDialog({ kind: 'reset', user })}>
                          {t('users.resetPassword')}
                        </Menu.Item>
                        {user.id !== me.id && (
                          <Menu.Item
                            color={user.isActive ? 'red' : 'teal'}
                            leftSection={user.isActive ? <IconUserOff size={16} /> : <IconUserCheck size={16} />}
                            onClick={() => void toggleActive(user)}
                          >
                            {user.isActive ? t('users.disable') : t('users.enable')}
                          </Menu.Item>
                        )}
                      </Menu.Dropdown>
                    </Menu>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Paper>
      )}

      <Modal opened={dialog?.kind === 'create' || dialog?.kind === 'edit'} onClose={() => setDialog(null)} title={dialog?.kind === 'edit' ? t('users.editTitle') : t('users.add')}>
        {(dialog?.kind === 'create' || dialog?.kind === 'edit') && (
          <UserForm user={dialog.kind === 'edit' ? dialog.user : null} onDone={done} />
        )}
      </Modal>
      <Modal opened={dialog?.kind === 'reset'} onClose={() => setDialog(null)} title={dialog?.kind === 'reset' ? t('users.resetTitle', { name: dialog.user.fullName }) : ''}>
        {dialog?.kind === 'reset' && <ResetPasswordForm user={dialog.user} onDone={done} />}
      </Modal>
    </>
  )
}

function UserForm({ user, onDone }: { user: UserSummary | null; onDone: (message: string) => void }) {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const [fullName, setFullName] = useState(user?.fullName ?? '')
  const [username, setUsername] = useState(user?.username ?? '')
  const [role, setRole] = useState<Role>(user?.role ?? 'seller')
  const [language, setLanguage] = useState<string>(user?.language ?? '')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    const lang = (language || null) as Language | null
    try {
      if (user) {
        await call('users.update', { id: user.id, fullName, role, language: lang })
        onDone(t('common.saved'))
      } else {
        await call('users.create', { username, fullName, role, password, language: lang })
        onDone(t('users.created'))
      }
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)}>
      <Stack>
        {!isValidationError(error) && <ErrorAlert error={error} />}
        <TextInput
          label={t('users.fullName')}
          value={fullName}
          onChange={(e) => setFullName(e.currentTarget.value)}
          error={errorText.field(error, 'fullName')}
          data-autofocus
          required
        />
        {!user && (
          <TextInput
            label={t('users.username')}
            description={t('setup.usernameHint')}
            value={username}
            onChange={(e) => setUsername(e.currentTarget.value)}
            error={errorText.field(error, 'username')}
            classNames={{ input: 'ltr' }}
            required
          />
        )}
        <Select
          label={t('users.role')}
          value={role}
          onChange={(value) => value && setRole(value as Role)}
          data={ROLES.map((r) => ({ value: r, label: t(`roles.${r}`) }))}
          allowDeselect={false}
        />
        <Select
          label={t('users.language')}
          value={language}
          onChange={(value) => setLanguage(value ?? '')}
          data={[
            { value: '', label: t('language.shopDefault') },
            { value: 'fr', label: t('language.fr') },
            { value: 'ar', label: t('language.ar') },
          ]}
          allowDeselect={false}
        />
        {!user && (
          <PasswordInput
            label={t('users.password')}
            description={`${t('users.passwordHint')} ${t('common.passwordHint', { min: PASSWORD_MIN_LENGTH })}`}
            value={password}
            onChange={(e) => setPassword(e.currentTarget.value)}
            error={errorText.field(error, 'password')}
            autoComplete="new-password"
            required
          />
        )}
        <Group justify="flex-end">
          <Button type="submit" loading={busy}>
            {t('common.save')}
          </Button>
        </Group>
      </Stack>
    </form>
  )
}

function ResetPasswordForm({ user, onDone }: { user: UserSummary; onDone: (message: string) => void }) {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const [password, setPassword] = useState('')
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      await call('users.resetPassword', { id: user.id, newPassword: password })
      onDone(t('users.resetDone'))
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)}>
      <Stack>
        {!isValidationError(error) && <ErrorAlert error={error} />}
        <PasswordInput
          label={t('users.password')}
          description={`${t('users.passwordHint')} ${t('common.passwordHint', { min: PASSWORD_MIN_LENGTH })}`}
          value={password}
          onChange={(e) => setPassword(e.currentTarget.value)}
          error={errorText.field(error, 'newPassword')}
          autoComplete="new-password"
          data-autofocus
          required
        />
        <Group justify="flex-end">
          <Button type="submit" loading={busy}>
            {t('common.save')}
          </Button>
        </Group>
      </Stack>
    </form>
  )
}
