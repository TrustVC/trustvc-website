import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { isObfuscated } = vi.hoisted(() => ({ isObfuscated: vi.fn() }))

vi.mock('@trustvc/trustvc', () => ({ isObfuscated }))

import ObfuscatedMessage, {
  ObfuscatedMessage as NamedObfuscatedMessage,
} from './ObfuscatedMessage'

const deferred = <T,>() => {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('ObfuscatedMessage', () => {
  let warn: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    isObfuscated.mockReset()
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  afterEach(() => {
    warn.mockRestore()
  })

  it('exports the same component as default and named', () => {
    expect(ObfuscatedMessage).toBe(NamedObfuscatedMessage)
  })

  it('renders nothing while the check is pending', () => {
    isObfuscated.mockReturnValue(new Promise(() => {}))
    const { container } = render(<ObfuscatedMessage document={{}} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows the note when the document is obfuscated', async () => {
    const document = { data: 'x' }
    isObfuscated.mockResolvedValue(true)
    render(<ObfuscatedMessage document={document} />)

    const note = await screen.findByTestId('obfuscation-info')
    expect(note).toHaveTextContent(
      'Note: There are fields/data obfuscated in this document.'
    )
    expect(note).toHaveAttribute('role', 'status')
    expect(note).toHaveAttribute('aria-live', 'polite')
    expect(isObfuscated).toHaveBeenCalledWith(document)
  })

  it('renders nothing when the document is not obfuscated', async () => {
    isObfuscated.mockResolvedValue(false)
    const { container } = render(<ObfuscatedMessage document={{}} />)

    await act(async () => {})
    expect(isObfuscated).toHaveBeenCalledTimes(1)
    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing and warns when the check throws', async () => {
    const error = new Error('bad document')
    isObfuscated.mockRejectedValue(error)
    const { container } = render(<ObfuscatedMessage document={{}} />)

    await act(async () => {})
    expect(warn).toHaveBeenCalledWith(
      'Error checking if document is obfuscated:',
      error
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('re-checks when the document changes', async () => {
    isObfuscated.mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    const { rerender, container } = render(
      <ObfuscatedMessage document={{ id: 1 }} />
    )
    await screen.findByTestId('obfuscation-info')

    rerender(<ObfuscatedMessage document={{ id: 2 }} />)
    await act(async () => {})

    expect(isObfuscated).toHaveBeenCalledTimes(2)
    expect(container).toBeEmptyDOMElement()
  })

  it('ignores a stale result that resolves after the document changed', async () => {
    const first = deferred<boolean>()
    isObfuscated.mockReturnValueOnce(first.promise).mockResolvedValueOnce(false)
    const { rerender, container } = render(
      <ObfuscatedMessage document={{ id: 1 }} />
    )

    rerender(<ObfuscatedMessage document={{ id: 2 }} />)
    await act(async () => {
      first.resolve(true)
      await first.promise
    })

    expect(container).toBeEmptyDOMElement()
  })

  it('ignores a stale failure that rejects after unmount', async () => {
    const pending = deferred<boolean>()
    isObfuscated.mockReturnValue(pending.promise)
    const { unmount } = render(<ObfuscatedMessage document={{}} />)

    unmount()
    await act(async () => {
      pending.reject(new Error('late'))
      await pending.promise.catch(() => {})
    })

    expect(warn).toHaveBeenCalledTimes(1)
  })
})
