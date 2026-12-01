import { Button, Center, Code, Paper, Table, Text } from '@mantine/core'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { AuditEntry } from '../../../shared/types'
import { call, useLoad } from '../api'
import { ErrorAlert, PageHeader, PageLoader } from '../components/common'
import { useFormat } from '../i18n'

const PAGE = 50

export function AuditPage() {
  const { t } = useTranslation()
  const format = useFormat()
  const first = useLoad(() => call('audit.list', { limit: PAGE }))
  const [more, setMore] = useState<AuditEntry[]>([])
  const [hasMore, setHasMore] = useState<boolean | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const entries = [...(first.data?.entries ?? []), ...more]
  const canLoadMore = hasMore ?? first.data?.hasMore ?? false

  async function loadMore() {
    const last = entries[entries.length - 1]
    if (!last) return
    setLoadingMore(true)
    try {
      const page = await call('audit.list', { beforeId: last.id, limit: PAGE })
      setMore((m) => [...m, ...page.entries])
      setHasMore(page.hasMore)
    } catch (err) {
      setError(err)
    } finally {
      setLoadingMore(false)
    }
  }

  function actionLabel(action: string): string {
    return t(`audit.actions.${action}`, { defaultValue: action })
  }

  return (
    <>
      <PageHeader title={t('audit.title')} subtitle={t('audit.subtitle')} />
      <ErrorAlert error={first.error ?? error} />
      {first.loading && <PageLoader />}
      {first.data && (
        <Paper withBorder>
          <Table verticalSpacing="xs" striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th w={190}>{t('audit.at')}</Table.Th>
                <Table.Th w={140}>{t('audit.user')}</Table.Th>
                <Table.Th>{t('audit.action')}</Table.Th>
                <Table.Th>{t('audit.details')}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {entries.map((entry) => (
                <Table.Tr key={entry.id}>
                  <Table.Td>
                    <Text size="sm">{format.dateTime(entry.at)}</Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm" className="ltr">
                      {entry.username ?? t('audit.system')}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm" c={entry.action.includes('failed') ? 'red' : undefined}>
                      {actionLabel(entry.action)}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    {entry.details && Object.keys(entry.details).length > 0 && (
                      <Code className="ltr" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                        {JSON.stringify(entry.details)}
                      </Code>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
          {canLoadMore && (
            <Center p="sm">
              <Button variant="subtle" loading={loadingMore} onClick={() => void loadMore()}>
                {t('common.loadMore')}
              </Button>
            </Center>
          )}
        </Paper>
      )}
    </>
  )
}
