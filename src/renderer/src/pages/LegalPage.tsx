import { Alert, Badge, Button, Checkbox, Group, Modal, Paper, Stack, Table, Text, TextInput } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { IconHistory, IconInfoCircle, IconPencil } from '@tabler/icons-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { LegalParameterView, LegalStatus } from '../../../shared/types'
import { call, useLoad } from '../api'
import { ErrorAlert, isValidationError, PageHeader, PageLoader } from '../components/common'
import { useErrorText, useFormat } from '../i18n'

const STATUS_COLOR: Record<LegalStatus, string> = {
  missing: 'red',
  legal_verification_required: 'orange',
  verified: 'teal',
}

function todayIso(): string {
  const now = new Date()
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 10)
}

export function LegalPage() {
  const { t } = useTranslation()
  const format = useFormat()
  const params = useLoad(() => call('legal.list'))
  const [editing, setEditing] = useState<LegalParameterView | null>(null)
  const [history, setHistory] = useState<LegalParameterView | null>(null)
  const label = (key: string) => t(`legal.params.${key}`)

  return (
    <>
      <PageHeader title={t('legal.title')} />
      <Alert color="blue" icon={<IconInfoCircle size={18} />} mb="lg">
        {t('legal.intro')}
      </Alert>
      <ErrorAlert error={params.error} />
      {params.loading && <PageLoader />}
      {params.data && (
        <Paper withBorder>
          <Table verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('legal.parameter')}</Table.Th>
                <Table.Th>{t('legal.value')}</Table.Th>
                <Table.Th>{t('legal.status')}</Table.Th>
                <Table.Th>{t('legal.validFrom')}</Table.Th>
                <Table.Th>{t('legal.source')}</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {params.data.map((p) => (
                <Table.Tr key={p.key}>
                  <Table.Td fw={500}>{label(p.key)}</Table.Td>
                  <Table.Td>
                    {p.value === null ? (
                      t('common.none')
                    ) : (
                      <Text span className="ltr">
                        {p.value} {t(`legal.units.${p.unit}`)}
                      </Text>
                    )}
                  </Table.Td>
                  <Table.Td>
                    <Badge color={STATUS_COLOR[p.status]} variant="light">
                      {t(`legal.statuses.${p.status}`)}
                    </Badge>
                  </Table.Td>
                  <Table.Td>{format.date(p.validFrom)}</Table.Td>
                  <Table.Td>
                    <Text size="sm" lineClamp={2}>
                      {p.source ?? t('common.none')}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Group gap="xs" justify="flex-end" wrap="nowrap">
                      {p.history.length > 0 && (
                        <Button size="xs" variant="subtle" leftSection={<IconHistory size={14} />} onClick={() => setHistory(p)}>
                          {t('legal.history')} ({p.history.length})
                        </Button>
                      )}
                      <Button size="xs" variant="light" leftSection={<IconPencil size={14} />} onClick={() => setEditing(p)}>
                        {t('legal.record')}
                      </Button>
                    </Group>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Paper>
      )}

      <Modal opened={editing !== null} onClose={() => setEditing(null)} title={editing ? t('legal.recordTitle', { name: label(editing.key) }) : ''}>
        {editing && (
          <RecordForm
            param={editing}
            onDone={() => {
              setEditing(null)
              notifications.show({ color: 'teal', message: t('legal.saved') })
              params.reload()
            }}
          />
        )}
      </Modal>

      <Modal size="lg" opened={history !== null} onClose={() => setHistory(null)} title={history ? t('legal.historyTitle', { name: label(history.key) }) : ''}>
        {history && (
          <Table>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{t('legal.validFrom')}</Table.Th>
                <Table.Th>{t('legal.value')}</Table.Th>
                <Table.Th>{t('legal.status')}</Table.Th>
                <Table.Th>{t('legal.source')}</Table.Th>
                <Table.Th>{t('legal.recordedOn')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {history.history.map((v) => (
                <Table.Tr key={v.id}>
                  <Table.Td>{format.date(v.validFrom)}</Table.Td>
                  <Table.Td className="ltr">
                    {v.value} {t(`legal.units.${history.unit}`)}
                  </Table.Td>
                  <Table.Td>
                    <Badge color={STATUS_COLOR[v.status]} variant="light">
                      {t(`legal.statuses.${v.status}`)}
                    </Badge>
                  </Table.Td>
                  <Table.Td>{v.source ?? t('common.none')}</Table.Td>
                  <Table.Td>{format.dateTime(v.createdAt)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
      </Modal>
    </>
  )
}

function RecordForm({ param, onDone }: { param: LegalParameterView; onDone: () => void }) {
  const { t } = useTranslation()
  const errorText = useErrorText()
  // Start empty: never pre-fill a legal value the owner has not typed.
  const [value, setValue] = useState(param.status === 'legal_verification_required' ? (param.value ?? '') : '')
  const [validFrom, setValidFrom] = useState(param.status === 'legal_verification_required' ? (param.validFrom ?? todayIso()) : todayIso())
  const [source, setSource] = useState(param.status === 'legal_verification_required' ? (param.source ?? '') : '')
  const [verified, setVerified] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      await call('legal.record', { key: param.key, value: value.replace(',', '.'), validFrom, source: source || null, verified })
      onDone()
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
          label={t('legal.value')}
          rightSection={<Text size="sm">{t(`legal.units.${param.unit}`)}</Text>}
          value={value}
          onChange={(e) => setValue(e.currentTarget.value)}
          error={errorText.field(error, 'value')}
          inputMode="decimal"
          classNames={{ input: 'ltr' }}
          data-autofocus
          required
        />
        <TextInput
          type="date"
          label={t('legal.validFrom')}
          value={validFrom}
          onChange={(e) => setValidFrom(e.currentTarget.value)}
          error={errorText.field(error, 'validFrom')}
          required
        />
        <TextInput
          label={t('legal.source')}
          placeholder={t('legal.sourceHint')}
          value={source}
          onChange={(e) => setSource(e.currentTarget.value)}
          error={errorText.field(error, 'source')}
        />
        <Checkbox
          label={t('legal.verifiedLabel')}
          description={t('legal.verifiedHint')}
          checked={verified}
          onChange={(e) => setVerified(e.currentTarget.checked)}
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
