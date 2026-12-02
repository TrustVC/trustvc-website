import { act, render, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useRecaptcha } from './useRecaptcha'

type Options = Parameters<typeof useRecaptcha>[0]
type Hook = ReturnType<typeof useRecaptcha>
type RenderParams = {
  sitekey: string
  callback: (token: string) => void
  'expired-callback': () => void
}

const SCRIPT_ID = 'recaptcha-v2-script'

const makeGrecaptcha = () => {
  const readyCallbacks: Array<() => void> = []
  return {
    readyCallbacks,
    ready: vi.fn((cb: () => void) => {
      readyCallbacks.push(cb)
    }),
    render: vi.fn((_container: HTMLElement, _params: RenderParams) => 42),
    getResponse: vi.fn((_id?: number) => 'token-abc'),
    reset: vi.fn(),
  }
}

type FakeGrecaptcha = ReturnType<typeof makeGrecaptcha>

const setGrecaptcha = (value: unknown) => {
  ;(window as { grecaptcha?: unknown }).grecaptcha = value
}

let hook: Hook

const Harness = (props: Options) => {
  hook = useRecaptcha(props)
  return <div data-testid="captcha" ref={hook.containerRef} />
}

const getScript = () =>
  document.getElementById(SCRIPT_ID) as HTMLScriptElement | null

const flushReady = (g: FakeGrecaptcha) => {
  act(() => {
    for (const cb of g.readyCallbacks.splice(0)) cb()
  })
}

/** Run fn with `window` removed, restoring it before returning. */
const withoutWindow = <T,>(fn: () => T): T => {
  vi.stubGlobal('window', undefined)
  try {
    return fn()
  } finally {
    vi.unstubAllGlobals()
  }
}

describe('useRecaptcha', () => {
  let g: FakeGrecaptcha

  beforeEach(() => {
    g = makeGrecaptcha()
    setGrecaptcha(g)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    getScript()?.remove()
    setGrecaptcha(undefined)
  })

  it('does nothing without a site key', async () => {
    const { result } = renderHook(() => useRecaptcha({ siteKey: null }))

    expect(getScript()).toBeNull()
    expect(g.ready).not.toHaveBeenCalled()
    await expect(result.current.getToken()).resolves.toBe('')
    result.current.reset()
    expect(g.reset).not.toHaveBeenCalled()
  })

  it('injects the explicit-render script once and renders on load', async () => {
    const onChange = vi.fn()
    const onExpire = vi.fn()
    const { getByTestId } = render(
      <Harness siteKey="site-key" onChange={onChange} onExpire={onExpire} />
    )

    const script = getScript()
    expect(script).not.toBeNull()
    expect(script?.src).toBe(
      'https://www.google.com/recaptcha/api.js?render=explicit'
    )
    expect(script?.async).toBe(true)
    expect(script?.defer).toBe(true)
    expect(script?.parentElement).toBe(document.head)
    expect(g.ready).not.toHaveBeenCalled()

    act(() => {
      script?.onload?.(new Event('load'))
    })
    expect(g.ready).toHaveBeenCalledTimes(1)
    flushReady(g)

    expect(g.render).toHaveBeenCalledTimes(1)
    const [container, params] = g.render.mock.calls[0]
    expect(container).toBe(getByTestId('captcha'))
    expect(params.sitekey).toBe('site-key')

    params.callback('tok')
    expect(onChange).toHaveBeenCalledWith('tok')
    params['expired-callback']()
    expect(onExpire).toHaveBeenCalledTimes(1)

    await expect(hook.getToken()).resolves.toBe('token-abc')
    expect(g.getResponse).toHaveBeenCalledWith(42)
    hook.reset()
    expect(g.reset).toHaveBeenCalledWith(42)
  })

  it('uses the latest callbacks and tolerates missing ones', () => {
    const first = vi.fn()
    const latest = vi.fn()
    const { rerender } = render(<Harness siteKey="site-key" onChange={first} />)
    act(() => {
      getScript()?.onload?.(new Event('load'))
    })
    flushReady(g)
    const params = g.render.mock.calls[0][1]

    rerender(<Harness siteKey="site-key" onChange={latest} />)
    params.callback('tok')
    expect(first).not.toHaveBeenCalled()
    expect(latest).toHaveBeenCalledWith('tok')

    rerender(<Harness siteKey="site-key" />)
    expect(() => params.callback('tok')).not.toThrow()
    expect(() => params['expired-callback']()).not.toThrow()
  })

  it('reuses an existing script tag and waits for grecaptcha.ready', () => {
    const existing = document.createElement('script')
    existing.id = SCRIPT_ID
    document.head.appendChild(existing)
    const createElement = vi.spyOn(document, 'createElement')

    render(<Harness siteKey="site-key" />)

    expect(createElement).not.toHaveBeenCalledWith('script')
    expect(document.querySelectorAll(`#${SCRIPT_ID}`)).toHaveLength(1)
    expect(g.ready).toHaveBeenCalledTimes(1)
    flushReady(g)
    expect(g.render).toHaveBeenCalledTimes(1)
  })

  it('tolerates an existing script before grecaptcha is defined', () => {
    setGrecaptcha(undefined)
    const existing = document.createElement('script')
    existing.id = SCRIPT_ID
    document.head.appendChild(existing)

    expect(() => render(<Harness siteKey="site-key" />)).not.toThrow()
    expect(g.ready).not.toHaveBeenCalled()
  })

  it('does not render twice when ready fires again', () => {
    render(<Harness siteKey="site-key" />)
    act(() => {
      getScript()?.onload?.(new Event('load'))
      getScript()?.onload?.(new Event('load'))
    })
    flushReady(g)

    expect(g.ready).toHaveBeenCalledTimes(2)
    expect(g.render).toHaveBeenCalledTimes(1)
  })

  it('does not render without a container element', () => {
    renderHook(() => useRecaptcha({ siteKey: 'site-key' }))
    act(() => {
      getScript()?.onload?.(new Event('load'))
    })
    flushReady(g)

    expect(g.render).not.toHaveBeenCalled()
  })

  it('does not render if the site key is cleared before ready', () => {
    const { rerender } = render(<Harness siteKey="site-key" />)
    rerender(<Harness siteKey={undefined} />)
    act(() => {
      getScript()?.onload?.(new Event('load'))
    })
    flushReady(g)

    expect(g.render).not.toHaveBeenCalled()
  })

  it('does not render when grecaptcha disappears or has no render()', () => {
    render(<Harness siteKey="site-key" />)
    act(() => {
      getScript()?.onload?.(new Event('load'))
    })
    const [cb] = g.readyCallbacks

    setGrecaptcha({ ...g, render: 'not-a-function' })
    act(() => cb())
    setGrecaptcha(undefined)
    act(() => cb())
    withoutWindow(() => cb())

    expect(g.render).not.toHaveBeenCalled()
  })

  it('tolerates the script loading without grecaptcha or window', () => {
    render(<Harness siteKey="site-key" />)
    const script = getScript()
    setGrecaptcha(undefined)

    expect(() => script?.onload?.(new Event('load'))).not.toThrow()
    expect(() =>
      withoutWindow(() => script?.onload?.(new Event('load')))
    ).not.toThrow()
    expect(g.ready).not.toHaveBeenCalled()
  })

  it('skips injection when no script element can be created', () => {
    const realCreate = document.createElement.bind(document)
    vi.spyOn(document, 'createElement').mockImplementation(((
      tag: string,
      options?: ElementCreationOptions
    ) =>
      tag === 'script'
        ? null
        : realCreate(tag, options)) as typeof document.createElement)

    render(<Harness siteKey="site-key" />)

    expect(getScript()).toBeNull()
  })

  it('returns an empty token when grecaptcha has no response', async () => {
    g.getResponse.mockReturnValue('')
    render(<Harness siteKey="site-key" />)
    act(() => {
      getScript()?.onload?.(new Event('load'))
    })
    flushReady(g)

    await expect(hook.getToken()).resolves.toBe('')
  })

  it('getToken and reset are no-ops before a widget is rendered', async () => {
    render(<Harness siteKey="site-key" />)

    await expect(hook.getToken()).resolves.toBe('')
    hook.reset()

    expect(g.getResponse).not.toHaveBeenCalled()
    expect(g.reset).not.toHaveBeenCalled()
  })

  it('getToken and reset are no-ops without grecaptcha or window', async () => {
    render(<Harness siteKey="site-key" />)
    act(() => {
      getScript()?.onload?.(new Event('load'))
    })
    flushReady(g)

    setGrecaptcha(undefined)
    await expect(hook.getToken()).resolves.toBe('')
    hook.reset()
    await expect(withoutWindow(() => hook.getToken())).resolves.toBe('')
    withoutWindow(() => hook.reset())

    expect(g.getResponse).not.toHaveBeenCalled()
    expect(g.reset).not.toHaveBeenCalled()
  })

  it('forgets the widget on unmount', async () => {
    const { unmount } = render(<Harness siteKey="site-key" />)
    act(() => {
      getScript()?.onload?.(new Event('load'))
    })
    flushReady(g)
    const { getToken, reset } = hook

    unmount()

    await expect(getToken()).resolves.toBe('')
    reset()
    expect(g.reset).not.toHaveBeenCalled()
  })
})
