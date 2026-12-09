import { captureFetchError } from '../lib/sentry'

type FetchClientOptions = {
  baseUrl: string
  timeoutMs?: number
  service?: 'support-api' | 'app'
}

interface ApiErrorBody {
  success?: boolean
  error?: { message?: string }
  message?: string
}

export type FetchClientErrorDetails = {
  status: number
  message: string
  data?: unknown
}

export class FetchClientError extends Error {
  public readonly status: number
  public readonly data?: unknown

  constructor(details: FetchClientErrorDetails) {
    super(details.message)
    this.name = 'FetchClientError'
    this.status = details.status
    this.data = details.data
  }
}

const isAbortError = (error: unknown): boolean =>
  error instanceof DOMException
    ? error.name === 'AbortError'
    : error instanceof Error && error.name === 'AbortError'

// JSON body when the response declares one; null otherwise or when it does not parse.
const readJsonBody = async (response: Response): Promise<unknown> => {
  const contentType = response.headers.get('content-type') || ''
  if (!contentType.includes('application/json')) return null
  try {
    return await response.json()
  } catch {
    return null
  }
}

// The error message for a failed response (HTTP error or `success: false`), else null.
const getFailureMessage = (
  response: Response,
  data: unknown
): string | null => {
  const errorBody =
    typeof data === 'object' && data !== null ? (data as ApiErrorBody) : null
  if (response.ok && errorBody?.success !== false) return null
  return (
    errorBody?.error?.message ||
    errorBody?.message ||
    `Request failed with status ${response.status}`
  )
}

const shouldCaptureThrown = (error: unknown, timedOut: boolean): boolean => {
  if (error instanceof FetchClientError) return false
  const callerAborted = isAbortError(error) && !timedOut
  return !callerAborted
}

export const createFetchClient = ({
  baseUrl,
  timeoutMs,
  service = 'app',
}: FetchClientOptions) => {
  const normalizedBaseUrl = baseUrl.replace(/\/$/, '')
  const defaultTimeoutMs = timeoutMs ?? 15000

  const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
    const controller = new AbortController()
    const timeoutMs = defaultTimeoutMs
    let timedOut = false
    const timeoutId = globalThis.setTimeout(() => {
      timedOut = true
      controller.abort()
    }, timeoutMs)
    const signal = init?.signal
    const method = init?.method ?? 'GET'
    let onCallerAbort: (() => void) | undefined

    if (signal) {
      if (signal.aborted) controller.abort()
      onCallerAbort = () => controller.abort()
      signal.addEventListener('abort', onCallerAbort, { once: true })
    }

    try {
      const response = await fetch(`${normalizedBaseUrl}${path}`, {
        ...init,
        signal: controller.signal,
      })

      const data = await readJsonBody(response)
      const message = getFailureMessage(response, data)
      if (message !== null) {
        const error = new FetchClientError({
          status: response.status,
          message,
          data,
        })
        captureFetchError(error, {
          service,
          path,
          method,
          status: response.status,
        })
        throw error
      }

      return data as T
    } catch (error) {
      // FetchClientError is captured where it is thrown; a caller's own abort is not an error.
      if (shouldCaptureThrown(error, timedOut)) {
        captureFetchError(error, { service, path, method })
      }
      throw error
    } finally {
      globalThis.clearTimeout(timeoutId)
      if (signal && onCallerAbort) {
        signal.removeEventListener('abort', onCallerAbort)
      }
    }
  }

  return { request }
}

export const fetchClientSupport = createFetchClient({
  baseUrl:
    (import.meta.env?.VITE_SUPPORT_API_BASE_URL as string | undefined) || '',
  service: 'support-api',
})
