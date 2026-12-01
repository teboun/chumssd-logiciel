import { Alert, Box, Center, Group, Loader, Paper, SegmentedControl, Stack, Text, Title } from '@mantine/core'
import { IconAlertTriangle, IconEyeglass2 } from '@tabler/icons-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { Language } from '../../../shared/types'
import { ApiError, call } from '../api'
import { useErrorText } from '../i18n'
import { useAppState } from '../state'

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <Group justify="space-between" align="flex-start" mb="lg" wrap="nowrap">
      <Box>
        <Title order={2}>{title}</Title>
        {subtitle && (
          <Text c="dimmed" mt={4}>
            {subtitle}
          </Text>
        )}
      </Box>
      {actions}
    </Group>
  )
}

/** Shows what went wrong, in the user's language. Field problems appear next to each field. */
export function ErrorAlert({ error }: { error: unknown }) {
  const { t } = useTranslation()
  const errorText = useErrorText()
  if (!error) return null
  return (
    <Alert color="red" icon={<IconAlertTriangle size={18} />} title={t('errors.title')}>
      {errorText.message(error)}
    </Alert>
  )
}

export function isValidationError(error: unknown): boolean {
  return error instanceof ApiError && error.payload.code === 'validation'
}

export function PageLoader() {
  return (
    <Center py="xl">
      <Loader />
    </Center>
  )
}

export function LanguageSwitch() {
  const { status, language, setUser, setGuestLanguage } = useAppState()

  async function change(value: string) {
    const next = value as Language
    if (status.user) setUser(await call('auth.setLanguage', next))
    else setGuestLanguage(next)
  }

  return (
    <SegmentedControl
      size="xs"
      value={language}
      onChange={(value) => void change(value)}
      data={[
        { value: 'fr', label: 'FR' },
        { value: 'ar', label: 'ع' },
      ]}
    />
  )
}

/** Centered card used by the setup, login and forced-password screens. */
export function AuthCard({ title, subtitle, children, width = 420 }: { title: string; subtitle?: string; children: ReactNode; width?: number }) {
  const { t } = useTranslation()
  return (
    <Center mih="100%" p="md">
      <Stack w={width} maw="100%" gap="lg">
        <Group justify="space-between">
          <Group gap="xs">
            <IconEyeglass2 size={28} color="var(--mantine-color-teal-7)" />
            <Box>
              <Text fw={600} lh={1.1}>
                {t('app.name')}
              </Text>
              <Text size="xs" c="dimmed">
                {t('app.tagline')}
              </Text>
            </Box>
          </Group>
          <LanguageSwitch />
        </Group>
        <Paper withBorder shadow="sm" p="xl">
          <Title order={3}>{title}</Title>
          {subtitle && (
            <Text c="dimmed" size="sm" mt={4}>
              {subtitle}
            </Text>
          )}
          <Box mt="lg">{children}</Box>
        </Paper>
      </Stack>
    </Center>
  )
}
