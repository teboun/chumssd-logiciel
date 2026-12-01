import { Alert, Badge, Button, Card, Group, SimpleGrid, Stack, Text, ThemeIcon, Title } from '@mantine/core'
import { IconAlertTriangle, IconCircleCheck, IconPackage, IconReceipt, IconScale, IconTool, IconUsers } from '@tabler/icons-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { call, useLoad } from '../api'
import { ErrorAlert, PageLoader } from '../components/common'
import { useFormat } from '../i18n'
import { useCan, useUser } from '../state'

function ModuleCard({ icon, title, text, phase }: { icon: ReactNode; title: string; text: string; phase: number }) {
  const { t } = useTranslation()
  return (
    <Card withBorder padding="md">
      <Group justify="space-between" mb="xs">
        <Group gap="sm">
          <ThemeIcon variant="light" size="lg">
            {icon}
          </ThemeIcon>
          <Text fw={600}>{title}</Text>
        </Group>
        <Badge variant="light" color="gray">
          {t('nav.phase', { n: phase })}
        </Badge>
      </Group>
      <Text size="sm" c="dimmed">
        {text}
      </Text>
    </Card>
  )
}

export function HomePage() {
  const { t } = useTranslation()
  const format = useFormat()
  const user = useUser()
  const canLegal = useCan('legal.manage')
  const canBackups = useCan('backup.manage')
  const home = useLoad(() => call('app.home'))

  return (
    <Stack gap="lg">
      <Title order={2}>{t('home.welcome', { name: user.fullName })}</Title>

      {home.loading && <PageLoader />}
      <ErrorAlert error={home.error} />
      {home.data && (
        <Stack gap="sm">
          {home.data.legalToVerify > 0 && (
            <Alert color="orange" icon={<IconScale size={18} />} title={t('home.legalTitle')}>
              <Stack gap="xs" align="flex-start">
                <Text size="sm">{t('home.legalText', { n: home.data.legalToVerify })}</Text>
                {canLegal && (
                  <Button component={Link} to="/settings/legal" size="xs" variant="light" color="orange">
                    {t('home.legalAction')}
                  </Button>
                )}
              </Stack>
            </Alert>
          )}
          {(() => {
            const { lastBackupAt, backupOverdue, lastBackupError } = home.data
            const bad = !lastBackupAt || backupOverdue || lastBackupError
            const text = !lastBackupAt
              ? t('home.backupNever')
              : lastBackupError
                ? t('home.backupError', { error: lastBackupError })
                : backupOverdue
                  ? t('home.backupOverdue', { date: format.dateTime(lastBackupAt) })
                  : t('home.backupOk', { date: format.dateTime(lastBackupAt) })
            return (
              <Alert
                color={bad ? 'red' : 'teal'}
                variant={bad ? 'light' : 'outline'}
                icon={bad ? <IconAlertTriangle size={18} /> : <IconCircleCheck size={18} />}
                title={t('home.backupTitle')}
              >
                <Stack gap="xs" align="flex-start">
                  <Text size="sm">{text}</Text>
                  {bad && canBackups && (
                    <Button component={Link} to="/backups" size="xs" variant="light" color="red">
                      {t('home.backupAction')}
                    </Button>
                  )}
                </Stack>
              </Alert>
            )
          })()}
        </Stack>
      )}

      <div>
        <Title order={4}>{t('home.nextTitle')}</Title>
        <Text c="dimmed" size="sm" mb="sm">
          {t('home.nextText')}
        </Text>
        <SimpleGrid cols={{ base: 1, md: 2 }}>
          <ModuleCard icon={<IconUsers size={20} />} title={t('nav.clients')} text={t('home.modules.clients')} phase={2} />
          <ModuleCard icon={<IconPackage size={20} />} title={t('nav.stock')} text={t('home.modules.stock')} phase={3} />
          <ModuleCard icon={<IconReceipt size={20} />} title={t('nav.sales')} text={t('home.modules.sales')} phase={4} />
          <ModuleCard icon={<IconTool size={20} />} title={t('nav.workshop')} text={t('home.modules.workshop')} phase={5} />
        </SimpleGrid>
      </div>
    </Stack>
  )
}
