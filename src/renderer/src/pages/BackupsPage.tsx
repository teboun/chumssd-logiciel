import { Alert, Badge, Button, Checkbox, Code, Group, Modal, NumberInput, Paper, SimpleGrid, Stack, Table, Text, Title } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { IconAlertTriangle, IconDatabaseExport, IconFolderOpen, IconInfoCircle, IconRestore, IconUpload } from '@tabler/icons-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { BackupInfo, BackupStatus } from '../../../shared/types'
import { call, useLoad } from '../api'
import { ErrorAlert, PageHeader, PageLoader } from '../components/common'
import { useErrorText, useFormat } from '../i18n'
import { useAppState } from '../state'

/** What the restore dialog is about to restore. */
type RestoreTarget = { kind: 'listed'; backup: BackupInfo } | { kind: 'file' } | null

export function BackupsPage() {
  const { t } = useTranslation()
  const status = useLoad(() => call('backup.status'))
  const [restoreTarget, setRestoreTarget] = useState<RestoreTarget>(null)

  return (
    <>
      <PageHeader title={t('backups.title')} />
      <Alert color="blue" icon={<IconInfoCircle size={18} />} mb="lg">
        {t('backups.intro')}
      </Alert>
      <ErrorAlert error={status.error} />
      {status.loading && <PageLoader />}
      {status.data && (
        <Stack>
          <SimpleGrid cols={{ base: 1, md: 2 }}>
            <StatusCard status={status.data} onChange={status.reload} />
            <FoldersCard status={status.data} onChange={status.reload} />
          </SimpleGrid>
          <BackupList status={status.data} onRestore={setRestoreTarget} />
        </Stack>
      )}
      <RestoreModal target={restoreTarget} onClose={() => setRestoreTarget(null)} />
    </>
  )
}

function StatusCard({ status, onChange }: { status: BackupStatus; onChange: () => void }) {
  const { t } = useTranslation()
  const format = useFormat()
  const errorText = useErrorText()
  const [busy, setBusy] = useState(false)

  async function runNow() {
    setBusy(true)
    try {
      const result = await call('backup.run')
      if (result.extraCopyError) {
        notifications.show({ color: 'orange', autoClose: false, message: t('backups.extraFailed', { error: result.extraCopyError }) })
      } else {
        notifications.show({ color: 'teal', message: t('backups.done') })
      }
      onChange()
    } catch (err) {
      notifications.show({ color: 'red', message: errorText.message(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Paper withBorder p="lg">
      <Title order={4} mb="sm">
        {t('backups.statusTitle')}
      </Title>
      <Text size="sm" c="dimmed">
        {t('backups.last')}
      </Text>
      <Text fw={600} mb="sm">
        {status.lastBackupAt ? format.dateTime(status.lastBackupAt) : t('common.never')}
      </Text>
      {status.lastError && (
        <Alert color="orange" icon={<IconAlertTriangle size={16} />} mb="sm" p="xs">
          <Text size="sm">{t('backups.lastError', { error: status.lastError })}</Text>
        </Alert>
      )}
      <Button leftSection={<IconDatabaseExport size={16} />} loading={busy} onClick={() => void runNow()}>
        {t('backups.runNow')}
      </Button>
    </Paper>
  )
}

function FoldersCard({ status, onChange }: { status: BackupStatus; onChange: () => void }) {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const [keepCount, setKeepCount] = useState<number | string>(status.keepCount)
  const [error, setError] = useState<unknown>(null)

  async function save(extraDir: string | null, keep: number) {
    try {
      await call('backup.updateSettings', { extraDir, keepCount: keep })
      setError(null)
      notifications.show({ color: 'teal', message: t('backups.settingsSaved') })
      onChange()
    } catch (err) {
      setError(err)
    }
  }

  async function chooseFolder() {
    try {
      const dir = await call('backup.chooseFolder')
      if (dir) await save(dir, status.keepCount)
    } catch (err) {
      setError(err)
    }
  }

  return (
    <Paper withBorder p="lg">
      <Title order={4} mb="sm">
        {t('backups.foldersTitle')}
      </Title>
      <Stack gap="sm">
        <ErrorAlert error={error && !errorText.field(error, 'keepCount') ? error : null} />
        <div>
          <Text size="sm" c="dimmed">
            {t('backups.localFolder')}
          </Text>
          <Code block className="ltr" style={{ overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>
            {status.localDir}
          </Code>
          <Button
            size="xs"
            variant="subtle"
            mt={4}
            px={0}
            leftSection={<IconFolderOpen size={14} />}
            onClick={() => void call('backup.openFolder')}
          >
            {t('backups.openFolder')}
          </Button>
        </div>
        <div>
          <Text size="sm" c="dimmed">
            {t('backups.extraFolder')}
          </Text>
          {status.extraDir ? (
            <>
              <Code block className="ltr" style={{ overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>
                {status.extraDir}
              </Code>
              {!status.extraDirReachable && (
                <Text size="sm" c="red">
                  {t('backups.extraUnreachable')}
                </Text>
              )}
            </>
          ) : (
            <Text size="sm" c="orange">
              {t('backups.extraNone')}
            </Text>
          )}
          <Group gap="xs" mt="xs">
            <Button size="xs" variant="light" onClick={() => void chooseFolder()}>
              {t('backups.chooseFolder')}
            </Button>
            {status.extraDir && (
              <Button size="xs" variant="subtle" color="red" onClick={() => void save(null, status.keepCount)}>
                {t('backups.removeFolder')}
              </Button>
            )}
          </Group>
        </div>
        <Group align="flex-end" gap="xs">
          <NumberInput
            label={t('backups.keepCount')}
            description={t('backups.keepCountHint')}
            min={3}
            max={365}
            value={keepCount}
            onChange={setKeepCount}
            error={errorText.field(error, 'keepCount')}
            style={{ flex: 1 }}
          />
          <Button variant="light" onClick={() => void save(status.extraDir, Number(keepCount))}>
            {t('common.save')}
          </Button>
        </Group>
      </Stack>
    </Paper>
  )
}

function BackupList({ status, onRestore }: { status: BackupStatus; onRestore: (target: RestoreTarget) => void }) {
  const { t } = useTranslation()
  const format = useFormat()
  return (
    <Paper withBorder p="lg">
      <Group justify="space-between" mb="sm">
        <Title order={4}>{t('backups.listTitle')}</Title>
        <Button size="xs" variant="subtle" color="red" leftSection={<IconUpload size={14} />} onClick={() => onRestore({ kind: 'file' })}>
          {t('backups.restoreFromFile')}
        </Button>
      </Group>
      {status.backups.length === 0 ? (
        <Text c="dimmed">{t('backups.empty')}</Text>
      ) : (
        <Table verticalSpacing="xs" highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('backups.date')}</Table.Th>
              <Table.Th>{t('backups.reason')}</Table.Th>
              <Table.Th>{t('backups.location')}</Table.Th>
              <Table.Th>{t('backups.size')}</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {status.backups.map((backup) => (
              <Table.Tr key={backup.id}>
                <Table.Td>{format.dateTime(backup.createdAt)}</Table.Td>
                <Table.Td>
                  <Badge variant="light" color={backup.reason === 'manual' ? 'blue' : backup.reason === 'pre-restore' ? 'orange' : 'gray'}>
                    {t(`backups.reasons.${backup.reason}`)}
                  </Badge>
                </Table.Td>
                <Table.Td>{t(`backups.locations.${backup.location}`)}</Table.Td>
                <Table.Td className="ltr">{format.size(backup.sizeBytes)}</Table.Td>
                <Table.Td>
                  <Group justify="flex-end">
                    <Button size="xs" variant="subtle" color="red" leftSection={<IconRestore size={14} />} onClick={() => onRestore({ kind: 'listed', backup })}>
                      {t('backups.restore')}
                    </Button>
                  </Group>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
    </Paper>
  )
}

function RestoreModal({ target, onClose }: { target: RestoreTarget; onClose: () => void }) {
  const { t } = useTranslation()
  const format = useFormat()
  const { setUser } = useAppState()
  const [understood, setUnderstood] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

  function close() {
    setUnderstood(false)
    setError(null)
    onClose()
  }

  async function restore() {
    if (!target) return
    setBusy(true)
    try {
      const result = target.kind === 'listed' ? await call('backup.restore', { id: target.backup.id }) : await call('backup.restoreFromFile')
      if (result) {
        notifications.show({ color: 'teal', autoClose: 10_000, message: t('backups.restoreDone', { file: result.safetyBackup }) })
        // The main process has signed everyone out.
        setUser(null)
      } else {
        close()
      }
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal opened={target !== null} onClose={close} title={t('backups.restoreTitle')}>
      {target && (
        <Stack>
          <ErrorAlert error={error} />
          <Alert color="red" icon={<IconAlertTriangle size={18} />}>
            {target.kind === 'listed'
              ? t('backups.restoreWarning', { date: format.dateTime(target.backup.createdAt) })
              : t('backups.restoreFileWarning')}
          </Alert>
          <Checkbox label={t('backups.restoreUnderstand')} checked={understood} onChange={(e) => setUnderstood(e.currentTarget.checked)} />
          <Group justify="flex-end">
            <Button variant="default" onClick={close}>
              {t('common.cancel')}
            </Button>
            <Button color="red" disabled={!understood} loading={busy} onClick={() => void restore()}>
              {target.kind === 'listed' ? t('backups.restore') : t('backups.restoreChooseFile')}
            </Button>
          </Group>
        </Stack>
      )}
    </Modal>
  )
}
