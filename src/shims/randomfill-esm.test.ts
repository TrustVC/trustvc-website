import { afterEach, describe, expect, it, vi } from 'vitest'

type Callback = (err: Error | null, buf?: Uint8Array) => void
type RandomFillSync = (
  buf: unknown,
  offset?: unknown,
  size?: unknown
) => Uint8Array
type RandomFill = (
  buf: unknown,
  offset?: unknown,
  size?: unknown,
  cb?: unknown
) => void

const loadShim = async () => {
  vi.resetModules()
  // @ts-expect-error -- plain-JS shim with no type declarations
  const mod = await import('./randomfill-esm.js')
  return {
    randomFill: mod.randomFill as RandomFill,
    randomFillSync: mod.randomFillSync as RandomFillSync,
    defaultExport: mod.default as {
      randomFill: RandomFill
      randomFillSync: RandomFillSync
    },
  }
}

const fakeCrypto = () => ({
  getRandomValues: vi.fn(<T extends ArrayBufferView>(view: T) => {
    new Uint8Array(view.buffer, view.byteOffset, view.byteLength).fill(9)
    return view
  }),
})

const withCrypto = async () => {
  const crypto = fakeCrypto()
  vi.stubGlobal('crypto', crypto)
  return { crypto, ...(await loadShim()) }
}

const callFill = (
  randomFill: RandomFill,
  ...args: unknown[]
): Promise<Parameters<Callback>> =>
  new Promise(resolve => {
    const cb: Callback = (err, buf) => resolve([err, buf])
    const filled = [...args]
    // Put the callback in the first function slot the caller asked for.
    const slot = filled.indexOf('CB')
    if (slot === -1) filled.push(cb)
    else filled[slot] = cb
    randomFill(...(filled as [unknown, unknown, unknown, unknown]))
  })

const RealBuffer = Buffer

// Swapping the global Buffer for longer than a synchronous call breaks
// vitest's own worker RPC, so restore it before yielding.
const withBuffer = <T>(value: unknown, fn: () => T): T => {
  ;(globalThis as { Buffer: unknown }).Buffer = value
  try {
    return fn()
  } finally {
    ;(globalThis as { Buffer: unknown }).Buffer = RealBuffer
  }
}

describe('randomfill-esm shim', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe('module shape', () => {
    it('default export exposes both functions', async () => {
      const { defaultExport, randomFill, randomFillSync } = await withCrypto()
      expect(defaultExport.randomFill).toBe(randomFill)
      expect(defaultExport.randomFillSync).toBe(randomFillSync)
    })

    it('falls back to msCrypto when crypto is absent', async () => {
      const msCrypto = fakeCrypto()
      vi.stubGlobal('crypto', undefined)
      vi.stubGlobal('msCrypto', msCrypto)
      const { randomFillSync } = await loadShim()

      randomFillSync(new Uint8Array(4))
      expect(msCrypto.getRandomValues).toHaveBeenCalledTimes(1)
    })

    it.each([
      ['no crypto API', undefined],
      ['crypto without getRandomValues', {}],
    ])('throws an unsupported-browser error with %s', async (_, value) => {
      vi.stubGlobal('crypto', value)
      const { randomFill, randomFillSync } = await loadShim()
      const message =
        'secure random number generation not supported by this browser'

      expect(() => randomFillSync(new Uint8Array(4))).toThrow(message)
      expect(() => randomFill(new Uint8Array(4), vi.fn())).toThrow(message)
    })

    it('works with the real Web Crypto API', async () => {
      const { randomFillSync } = await loadShim()
      const a = randomFillSync(new Uint8Array(32))
      const b = randomFillSync(new Uint8Array(32))
      expect(Buffer.from(a).equals(Buffer.from(b))).toBe(false)
    })
  })

  describe('randomFillSync', () => {
    it('fills the whole buffer by default and returns it', async () => {
      const { randomFillSync } = await withCrypto()
      const buf = Buffer.alloc(6)

      expect(randomFillSync(buf)).toBe(buf)
      expect([...buf]).toEqual([9, 9, 9, 9, 9, 9])
    })

    it('fills from an offset to the end', async () => {
      const { randomFillSync } = await withCrypto()
      const buf = new Uint8Array(6)

      randomFillSync(buf, 2)
      expect([...buf]).toEqual([0, 0, 9, 9, 9, 9])
    })

    it('fills only the requested window', async () => {
      const { randomFillSync } = await withCrypto()
      const buf = new Uint8Array(6)

      randomFillSync(buf, 1, 3)
      expect([...buf]).toEqual([0, 9, 9, 9, 0, 0])
    })

    it('fills non-Uint8Array buffers through their underlying ArrayBuffer', async () => {
      const { crypto } = await withCrypto()
      const backing = new ArrayBuffer(8)
      const fakeBuf = { buffer: backing, byteOffset: 2, length: 4 }
      const { randomFillSync } = await loadShim()
      const fake = {
        kMaxLength: 2 ** 32,
        isBuffer: (value: unknown) => value === fakeBuf,
      }

      expect(withBuffer(fake, () => randomFillSync(fakeBuf, 1, 2))).toBe(
        fakeBuf
      )
      expect([...new Uint8Array(backing)]).toEqual([0, 0, 0, 9, 9, 0, 0, 0])
      expect(crypto.getRandomValues).toHaveBeenCalledTimes(1)
    })

    it('rejects values that are not buffers', async () => {
      const { randomFillSync } = await withCrypto()
      expect(() => randomFillSync([1, 2, 3])).toThrow(
        new TypeError('"buf" argument must be a Buffer or Uint8Array')
      )
    })

    it('throws when the Buffer polyfill is missing', async () => {
      const { randomFillSync } = await withCrypto()
      expect(() =>
        withBuffer(undefined, () => randomFillSync(new Uint8Array(2)))
      ).toThrow('Buffer is not available (node polyfill missing)')
    })

    it.each([
      ['a non-number', '1', TypeError, 'offset must be a number'],
      ['NaN', Number.NaN, TypeError, 'offset must be a number'],
      ['negative', -1, TypeError, 'offset must be a uint32'],
      ['above uint32', 2 ** 32, TypeError, 'offset must be a uint32'],
      ['past the buffer', 5, RangeError, 'offset out of range'],
    ])('rejects an offset that is %s', async (_, offset, Err, message) => {
      const { randomFillSync } = await withCrypto()
      expect(() => randomFillSync(new Uint8Array(4), offset)).toThrow(
        new Err(message)
      )
    })

    it.each([
      ['a non-number', '1', TypeError, 'size must be a number'],
      ['NaN', Number.NaN, TypeError, 'size must be a number'],
      ['negative', -1, TypeError, 'size must be a uint32'],
      ['above uint32', 2 ** 32, TypeError, 'size must be a uint32'],
      ['past the buffer', 4, RangeError, 'buffer too small'],
    ])('rejects a size that is %s', async (_, size, Err, message) => {
      const { randomFillSync } = await withCrypto()
      expect(() => randomFillSync(new Uint8Array(4), 1, size)).toThrow(
        new Err(message)
      )
    })

    it('enforces Buffer.kMaxLength for offset and size', async () => {
      const { randomFillSync } = await withCrypto()
      const small = { kMaxLength: 2, isBuffer: RealBuffer.isBuffer }

      expect(() =>
        withBuffer(small, () => randomFillSync(new Uint8Array(8), 3, 1))
      ).toThrow(new RangeError('offset out of range'))
      expect(() =>
        withBuffer(small, () => randomFillSync(new Uint8Array(8), 0, 3))
      ).toThrow(new RangeError('buffer too small'))
    })
  })

  describe('randomFill', () => {
    it('accepts (buf, cb) and fills the whole buffer asynchronously', async () => {
      const { randomFill } = await withCrypto()
      const buf = new Uint8Array(4)

      const [err, result] = await callFill(randomFill, buf, 'CB')
      expect(err).toBeNull()
      expect(result).toBe(buf)
      expect([...buf]).toEqual([9, 9, 9, 9])
    })

    it('accepts (buf, offset, cb)', async () => {
      const { randomFill } = await withCrypto()
      const buf = new Uint8Array(4)

      const [err] = await callFill(randomFill, buf, 1, 'CB')
      expect(err).toBeNull()
      expect([...buf]).toEqual([0, 9, 9, 9])
    })

    it('accepts (buf, offset, size, cb)', async () => {
      const { randomFill } = await withCrypto()
      const buf = new Uint8Array(4)

      const [err] = await callFill(randomFill, buf, 1, 2)
      expect(err).toBeNull()
      expect([...buf]).toEqual([0, 9, 9, 0])
    })

    it('invokes the callback on a later microtask', async () => {
      const { randomFill } = await withCrypto()
      const cb = vi.fn()

      randomFill(new Uint8Array(2), cb)
      expect(cb).not.toHaveBeenCalled()
      await vi.waitFor(() => expect(cb).toHaveBeenCalledTimes(1))
    })

    it('passes a crypto failure to the callback instead of throwing', async () => {
      const failure = new Error('entropy exhausted')
      vi.stubGlobal('crypto', {
        getRandomValues: () => {
          throw failure
        },
      })
      const { randomFill } = await loadShim()

      const [err, result] = await callFill(randomFill, new Uint8Array(2), 'CB')
      expect(err).toBe(failure)
      expect(result).toBeUndefined()
    })

    it('requires a callback', async () => {
      const { randomFill } = await withCrypto()
      expect(() => randomFill(new Uint8Array(4), 0, 2)).toThrow(
        new TypeError('"cb" argument must be a function')
      )
    })

    it('rejects values that are not buffers', async () => {
      const { randomFill } = await withCrypto()
      expect(() => randomFill('nope', vi.fn())).toThrow(
        new TypeError('"buf" argument must be a Buffer or Uint8Array')
      )
    })

    it('validates offset and size synchronously', async () => {
      const { randomFill } = await withCrypto()
      expect(() => randomFill(new Uint8Array(4), 9, vi.fn())).toThrow(
        new RangeError('offset out of range')
      )
      expect(() => randomFill(new Uint8Array(4), 1, 9, vi.fn())).toThrow(
        new RangeError('buffer too small')
      )
    })

    it('throws when the Buffer polyfill is missing', async () => {
      const { randomFill } = await withCrypto()
      expect(() =>
        withBuffer(undefined, () => randomFill(new Uint8Array(2), vi.fn()))
      ).toThrow('Buffer is not available (node polyfill missing)')
    })
  })
})
