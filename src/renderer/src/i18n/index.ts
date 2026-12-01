import i18n from 'i18next'
import { initReactI18next, useTranslation } from 'react-i18next'
import type { Language } from '../../../shared/types'
import { ApiError } from '../api'
import { ar } from './ar'
import { fr } from './fr'

void i18n.use(initReactI18next).init({
  resources: { fr: { translation: fr }, ar: { translation: ar } },
  lng: 'fr',
  fallbackLng: 'fr',
  interpolation: { escapeValue: false }, // React already escapes
  returnNull: false,
})

export default i18n

export function directionOf(language: Language): 'rtl' | 'ltr' {
  return language === 'ar' ? 'rtl' : 'ltr'
}

/** Latin digits in both languages, as on Algerian invoices. */
function locale(language: string): string {
  return language === 'ar' ? 'ar-DZ-u-nu-latn' : 'fr-DZ'
}

export function useFormat() {
  const { i18n: instance } = useTranslation()
  const lang = instance.language
  return {
    dateTime(iso: string | null | undefined): string {
      if (!iso) return '—'
      return new Intl.DateTimeFormat(locale(lang), {
        dateStyle: 'medium',
        timeStyle: 'short',
        hourCycle: 'h23',
      }).format(new Date(iso))
    },
    date(isoDate: string | null | undefined): string {
      if (!isoDate) return '—'
      // A plain YYYY-MM-DD date: format it in UTC so it never shifts a day.
      return new Intl.DateTimeFormat(locale(lang), { dateStyle: 'medium', timeZone: 'UTC' }).format(
        new Date(`${isoDate.slice(0, 10)}T00:00:00Z`),
      )
    },
    size(bytes: number): string {
      if (bytes < 1024) return `${bytes} B`
      if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
      return `${(bytes / 1024 / 1024).toFixed(1)} MB`
    },
  }
}

/** Translates any error into a message for the user (never a stack trace). */
export function useErrorText() {
  const { t } = useTranslation()
  return {
    message(error: unknown): string {
      if (error instanceof ApiError) {
        return t(`errors.codes.${error.payload.code}`, { ...error.payload.params })
      }
      return t('errors.codes.internal')
    },
    field(error: unknown, field: string): string | undefined {
      const reason = error instanceof ApiError ? error.payload.fields?.[field] : undefined
      return reason ? t(`errors.fields.${reason}`) : undefined
    },
  }
}
