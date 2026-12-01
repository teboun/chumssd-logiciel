import { Button, Group, Paper, SegmentedControl, SimpleGrid, Stack, Text, TextInput, Title } from '@mantine/core'
import { notifications } from '@mantine/notifications'
import { useState, type ChangeEvent, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { Language, Shop, ShopInput } from '../../../shared/types'
import { call, useLoad } from '../api'
import { ErrorAlert, isValidationError, PageHeader, PageLoader } from '../components/common'
import { useErrorText } from '../i18n'
import { useAppState } from '../state'

export function ShopPage() {
  const { t } = useTranslation()
  const shop = useLoad(() => call('shop.get'))
  return (
    <>
      <PageHeader title={t('shop.title')} subtitle={t('shop.subtitle')} />
      <ErrorAlert error={shop.error} />
      {shop.loading && <PageLoader />}
      {shop.data && <ShopForm shop={shop.data} />}
    </>
  )
}

type TextField = Exclude<keyof ShopInput, 'defaultLanguage'>

function ShopForm({ shop }: { shop: Shop }) {
  const { t } = useTranslation()
  const errorText = useErrorText()
  const { refresh } = useAppState()
  const [form, setForm] = useState<ShopInput>({
    name: shop.name,
    legalName: shop.legalName,
    address: shop.address,
    city: shop.city,
    phone: shop.phone,
    email: shop.email,
    nif: shop.nif,
    nis: shop.nis,
    rc: shop.rc,
    ai: shop.ai,
    defaultLanguage: shop.defaultLanguage,
  })
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)

  function field(name: TextField, options: { required?: boolean; ltr?: boolean } = {}) {
    return {
      label: t(`shop.${name}`),
      value: form[name] ?? '',
      onChange: (e: ChangeEvent<HTMLInputElement>) => {
        const value = e.currentTarget.value
        setForm((f) => ({ ...f, [name]: value }))
      },
      error: errorText.field(error, name),
      required: options.required,
      classNames: options.ltr ? { input: 'ltr' } : undefined,
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      await call('shop.update', form)
      setError(null)
      notifications.show({ color: 'teal', message: t('common.saved') })
      await refresh()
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
        <Paper withBorder p="lg">
          <Title order={4} mb="md">
            {t('shop.identity')}
          </Title>
          <SimpleGrid cols={2}>
            <TextInput {...field('name', { required: true })} />
            <TextInput {...field('legalName')} />
            <TextInput {...field('address')} />
            <TextInput {...field('city')} />
            <TextInput {...field('phone', { ltr: true })} />
            <TextInput {...field('email', { ltr: true })} />
          </SimpleGrid>
          <Stack gap={4} mt="md">
            <Text size="sm" fw={500}>
              {t('shop.defaultLanguage')}
            </Text>
            <SegmentedControl
              w="fit-content"
              value={form.defaultLanguage}
              onChange={(value) => setForm((f) => ({ ...f, defaultLanguage: value as Language }))}
              data={[
                { value: 'fr', label: t('language.fr') },
                { value: 'ar', label: t('language.ar') },
              ]}
            />
          </Stack>
        </Paper>
        <Paper withBorder p="lg">
          <Title order={4}>{t('shop.legalIds')}</Title>
          <Text size="sm" c="dimmed" mb="md">
            {t('shop.legalIdsHint')}
          </Text>
          <SimpleGrid cols={2}>
            <TextInput {...field('nif', { ltr: true })} />
            <TextInput {...field('nis', { ltr: true })} />
            <TextInput {...field('rc', { ltr: true })} />
            <TextInput {...field('ai', { ltr: true })} />
          </SimpleGrid>
        </Paper>
        <Group justify="flex-end">
          <Button type="submit" loading={busy}>
            {t('common.save')}
          </Button>
        </Group>
      </Stack>
    </form>
  )
}
