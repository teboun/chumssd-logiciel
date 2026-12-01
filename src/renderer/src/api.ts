import { useCallback, useEffect, useState } from 'react'
import type { ChannelInput, ChannelName, ChannelOutput } from '../../shared/channels'
import type { ApiErrorPayload, FieldErrorReason } from '../../shared/errors'

/** A failure reported by the main process, with a code the screens translate. */
export class ApiError extends Error {
  readonly payload: ApiErrorPayload

  constructor(payload: ApiErrorPayload) {
    super(payload.message)
    this.name = 'ApiError'
    this.payload = payload
  }
}

type Args<K extends ChannelName> = ChannelInput<K> extends void ? [] : [input: ChannelInput<K>]

const sessionLostListeners = new Set<() => void>()

/** Called when the main process says nobody is signed in (e.g. account disabled). */
export function onSessionLost(listener: () => void): () => void {
  sessionLostListeners.add(listener)
  return () => sessionLostListeners.delete(listener)
}

export async function call<K extends ChannelName>(channel: K, ...args: Args<K>): Promise<ChannelOutput<K>> {
  const input = (args[0] ?? undefined) as ChannelInput<K>
  const result = await window.optics.invoke(channel, input)
  if (!result.ok) {
    if (result.error.code === 'unauthenticated') sessionLostListeners.forEach((listener) => listener())
    throw new ApiError(result.error)
  }
  return result.data
}

export function fieldReason(error: unknown, field: string): FieldErrorReason | undefined {
  return error instanceof ApiError ? error.payload.fields?.[field] : undefined
}

export interface Loaded<T> {
  data: T | undefined
  error: unknown
  loading: boolean
  reload: () => void
}

/** Loads data from the main process; `reload()` fetches again. */
export function useLoad<T>(load: () => Promise<T>): Loaded<T> {
  const [data, setData] = useState<T | undefined>(undefined)
  const [error, setError] = useState<unknown>(null)
  const [loading, setLoading] = useState(true)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let cancelled = false
    load()
      .then((value) => {
        if (!cancelled) {
          setData(value)
          setError(null)
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
    // `load` is expected to be stable for the lifetime of the screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version])

  const reload = useCallback(() => setVersion((v) => v + 1), [])
  return { data, error, loading, reload }
}
