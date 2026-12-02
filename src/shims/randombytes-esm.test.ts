import { afterEach, describe, expect, it, vi } from 'vitest'

type RandomBytes = (
  size: number,
  cb?: (err: Error | null, bytes: Buffer) => void
) => Buffer | undefined

const loadShim = async (): Promise<RandomBytes> => {
  vi.resetModules()
  // @ts-expect-error -- plain-JS shim with no type declarations
  const mod = await import('./randombytes-esm.js')
  return mod.default as RandomBytes
}

const fakeCrypto = () => ({
  getRandomValues: vi.fn(<T extends ArrayBufferView>(view: T) => {
    new Uint8Array(view.buffer, view.byteOffset, view.byteLength).fill(7)
    return view
  }),
})

describe('randombytes-esm shim', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('returns a Buffer of the requested size filled by crypto', async () => {
    const crypto = fakeCrypto()
    vi.stubGlobal('crypto', crypto)
    const randomBytes = await loadShim()

    const bytes = randomBytes(16)

    expect(Buffer.isBuffer(bytes)).toBe(true)
    expect(bytes).toHaveLength(16)
    expect([...(bytes as Buffer)]).toEqual(new Array(16).fill(7))
    expect(crypto.getRandomValues).toHaveBeenCalledTimes(1)
  })

  it('works with the real Web Crypto API', async () => {
    const randomBytes = await loadShim()
    const a = randomBytes(32) as Buffer
    const b = randomBytes(32) as Buffer
    expect(a).toHaveLength(32)
    expect(a.equals(b)).toBe(false)
  })

  it('does not call crypto for a zero-length request', async () => {
    const crypto = fakeCrypto()
    vi.stubGlobal('crypto', crypto)
    const randomBytes = await loadShim()

    expect(randomBytes(0)).toHaveLength(0)
    expect(crypto.getRandomValues).not.toHaveBeenCalled()
  })

  it('fills requests above 65536 bytes in chunks', async () => {
    const crypto = fakeCrypto()
    vi.stubGlobal('crypto', crypto)
    const randomBytes = await loadShim()

    const bytes = randomBytes(65536 * 2 + 10) as Buffer

    expect(bytes).toHaveLength(65536 * 2 + 10)
    expect(crypto.getRandomValues).toHaveBeenCalledTimes(3)
    const sizes = crypto.getRandomValues.mock.calls.map(
      ([view]) => view.byteLength
    )
    expect(sizes).toEqual([65536, 65536, 10])
    expect(bytes.every(byte => byte === 7)).toBe(true)
  })

  it('delivers the bytes asynchronously when given a callback', async () => {
    vi.stubGlobal('crypto', fakeCrypto())
    const randomBytes = await loadShim()
    const cb = vi.fn()

    expect(randomBytes(8, cb)).toBeUndefined()
    expect(cb).not.toHaveBeenCalled()

    await vi.waitFor(() => expect(cb).toHaveBeenCalledTimes(1))
    const [err, bytes] = cb.mock.calls[0]
    expect(err).toBeNull()
    expect(bytes).toHaveLength(8)
  })

  it('rejects sizes above the uint32 range', async () => {
    const crypto = fakeCrypto()
    vi.stubGlobal('crypto', crypto)
    const randomBytes = await loadShim()

    expect(() => randomBytes(4294967296)).toThrow(
      new RangeError('requested too many random bytes')
    )
    expect(crypto.getRandomValues).not.toHaveBeenCalled()
  })

  it('throws when the Buffer polyfill is missing', async () => {
    vi.stubGlobal('crypto', fakeCrypto())
    const randomBytes = await loadShim()
    const RealBuffer = Buffer
    const g = globalThis as { Buffer: unknown }

    // Restore synchronously: vitest's worker RPC needs the real Buffer.
    g.Buffer = undefined
    let call: () => unknown
    try {
      randomBytes(4)
      call = () => undefined
    } catch (error) {
      call = () => {
        throw error
      }
    } finally {
      g.Buffer = RealBuffer
    }

    expect(call).toThrow('Buffer is not available (node polyfill missing)')
  })

  it('falls back to msCrypto when crypto is absent', async () => {
    const msCrypto = fakeCrypto()
    vi.stubGlobal('crypto', undefined)
    vi.stubGlobal('msCrypto', msCrypto)
    const randomBytes = await loadShim()

    expect(randomBytes(4)).toHaveLength(4)
    expect(msCrypto.getRandomValues).toHaveBeenCalledTimes(1)
  })

  it('throws an unsupported-browser error without any crypto API', async () => {
    vi.stubGlobal('crypto', undefined)
    const randomBytes = await loadShim()

    expect(() => randomBytes(4)).toThrow(
      'Secure random number generation is not supported by this browser'
    )
  })

  it('throws an unsupported-browser error when crypto lacks getRandomValues', async () => {
    vi.stubGlobal('crypto', {})
    const randomBytes = await loadShim()

    expect(() => randomBytes(4)).toThrow(
      'Secure random number generation is not supported by this browser'
    )
  })
})
