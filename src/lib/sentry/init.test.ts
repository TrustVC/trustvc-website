import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  init: vi.fn(),
  scrubEvent: vi.fn((event: unknown) => event),
  scrubBreadcrumb: vi.fn((crumb: unknown) => crumb),
  triggerSentryTestError: vi.fn(),
}))

vi.mock('@sentry/react', () => ({ init: mocks.init }))

vi.mock('./scrub', () => ({
  scrubEvent: mocks.scrubEvent,
  scrubBreadcrumb: mocks.scrubBreadcrumb,
}))

vi.mock('./capture', () => ({
  triggerSentryTestError: mocks.triggerSentryTestError,
}))

const ENV_KEYS = [
  'VITE_SENTRY_DSN',
  'VITE_SENTRY_ENVIRONMENT',
  'VITE_PLATFORM',
  'VITE_SENTRY_RELEASE',
] as const

type EnvKey = (typeof ENV_KEYS)[number]
type Env = Record<string, string | undefined>
type TestWindow = Window & { __trustvcSentryTest?: () => void }

const env = import.meta.env as unknown as Env
let saved: Env = {}

const setEnv = (values: Partial<Record<EnvKey, string>>) => {
  for (const key of ENV_KEYS) {
    if (values[key] === undefined) delete env[key]
    else env[key] = values[key]
  }
}

const loadInit = async () => {
  vi.resetModules()
  return import('./init')
}

describe('sentry init', () => {
  beforeEach(() => {
    saved = Object.fromEntries(ENV_KEYS.map(key => [key, env[key]]))
    vi.clearAllMocks()
    delete (window as TestWindow).__trustvcSentryTest
  })

  afterEach(() => {
    setEnv(saved as Partial<Record<EnvKey, string>>)
    delete (window as TestWindow).__trustvcSentryTest
  })

  it('is disabled and does not initialise without a DSN', async () => {
    setEnv({})
    const { initSentry, isSentryEnabled } = await loadInit()

    expect(isSentryEnabled()).toBe(false)
    initSentry()
    expect(mocks.init).not.toHaveBeenCalled()
    expect((window as TestWindow).__trustvcSentryTest).toBeUndefined()
  })

  it('initialises once with the configured environment and release', async () => {
    setEnv({
      VITE_SENTRY_DSN: 'https://key@sentry.example/1',
      VITE_SENTRY_ENVIRONMENT: 'staging',
      VITE_PLATFORM: 'ignored',
      VITE_SENTRY_RELEASE: 'v1.2.3',
    })
    const { initSentry, isSentryEnabled, Sentry } = await loadInit()

    expect(isSentryEnabled()).toBe(true)
    initSentry()
    initSentry()

    expect(mocks.init).toHaveBeenCalledTimes(1)
    expect(Sentry.init).toBe(mocks.init)
    const options = mocks.init.mock.calls[0][0]
    expect(options).toMatchObject({
      dsn: 'https://key@sentry.example/1',
      environment: 'staging',
      release: 'v1.2.3',
      enabled: true,
      replaysSessionSampleRate: 0,
      replaysOnErrorSampleRate: 0,
      beforeBreadcrumb: mocks.scrubBreadcrumb,
      ignoreErrors: [
        'ResizeObserver loop limit exceeded',
        'ResizeObserver loop completed with undelivered notifications',
      ],
    })

    const event = { message: 'boom' }
    const hint = { originalException: new Error('boom') }
    expect(options.beforeSend(event, hint)).toBe(event)
    expect(mocks.scrubEvent).toHaveBeenCalledWith(event, hint)
  })

  it('falls back to VITE_PLATFORM when no Sentry environment is set', async () => {
    setEnv({ VITE_SENTRY_DSN: 'dsn', VITE_PLATFORM: 'dev' })
    const { initSentry } = await loadInit()

    initSentry()

    expect(mocks.init.mock.calls[0][0]).toMatchObject({
      environment: 'dev',
      release: undefined,
    })
  })

  it('falls back to "local" and exposes the test trigger outside production', async () => {
    setEnv({ VITE_SENTRY_DSN: 'dsn' })
    const { initSentry } = await loadInit()

    initSentry()

    expect(mocks.init.mock.calls[0][0].environment).toBe('local')
    const trigger = (window as TestWindow).__trustvcSentryTest
    expect(trigger).toBeTypeOf('function')

    trigger?.()
    await vi.waitFor(() => {
      expect(mocks.triggerSentryTestError).toHaveBeenCalledTimes(1)
    })
  })

  it('does not expose the test trigger in production', async () => {
    setEnv({ VITE_SENTRY_DSN: 'dsn', VITE_SENTRY_ENVIRONMENT: 'production' })
    const { initSentry } = await loadInit()

    initSentry()

    expect(mocks.init).toHaveBeenCalledTimes(1)
    expect((window as TestWindow).__trustvcSentryTest).toBeUndefined()
  })

  it('does not expose the test trigger when there is no window', async () => {
    setEnv({ VITE_SENTRY_DSN: 'dsn' })
    const { initSentry } = await loadInit()
    vi.stubGlobal('window', undefined)

    try {
      initSentry()
    } finally {
      vi.unstubAllGlobals()
    }

    expect(mocks.init).toHaveBeenCalledTimes(1)
    expect((window as TestWindow).__trustvcSentryTest).toBeUndefined()
  })
})
