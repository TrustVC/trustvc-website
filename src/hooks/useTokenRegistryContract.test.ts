import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'
import type { providers } from 'ethers'

const mocks = vi.hoisted(() => ({
  v5Connect: vi.fn(),
  trustVcConnect: vi.fn(),
  v4Connect: vi.fn(),
  version: vi.fn(),
  isObligation: vi.fn(),
}))

vi.mock('@trustvc/trustvc', () => ({
  v5Contracts: {
    TradeTrustToken__factory: { connect: mocks.v5Connect },
    TrustVCToken__factory: { connect: mocks.trustVcConnect },
  },
  v4Contracts: {
    TradeTrustToken__factory: { connect: mocks.v4Connect },
  },
}))
// The real constants module pulls more from @trustvc/trustvc than this mock has.
vi.mock('../constants', () => ({
  TokenRegistryVersions: { V4: 'V4', V5: 'V5' },
}))
vi.mock('./useTokenRegistryVersion', () => ({
  useTokenRegistryVersion: () => mocks.version(),
}))
vi.mock('./useIsObligation', () => ({
  useIsObligation: () => mocks.isObligation(),
}))

import { useTokenRegistryContract } from './useTokenRegistryContract'

const ADDRESS = '0x1111111111111111111111111111111111111111'
const provider = { kind: 'provider' } as unknown as providers.Provider
const v5 = { kind: 'v5' }
const v4 = { kind: 'v4' }
const obligation = { kind: 'obligation' }

describe('useTokenRegistryContract', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.v5Connect.mockReturnValue(v5)
    mocks.v4Connect.mockReturnValue(v4)
    mocks.trustVcConnect.mockReturnValue(obligation)
    mocks.version.mockReturnValue('V5')
    mocks.isObligation.mockReturnValue(false)
  })

  it.each([
    ['address', undefined, provider, 'V5'],
    ['provider', ADDRESS, undefined, 'V5'],
    ['registry version', ADDRESS, provider, undefined],
  ])(
    'returns no registry without a %s',
    (_missing, address, providerArg, version) => {
      mocks.version.mockReturnValue(version)

      const { result } = renderHook(() =>
        useTokenRegistryContract(address, providerArg)
      )

      expect(result.current.tokenRegistry).toBeUndefined()
      expect(mocks.v5Connect).not.toHaveBeenCalled()
      expect(mocks.v4Connect).not.toHaveBeenCalled()
      expect(mocks.trustVcConnect).not.toHaveBeenCalled()
    }
  )

  it('connects the V5 registry by default', () => {
    const { result } = renderHook(() =>
      useTokenRegistryContract(ADDRESS, provider)
    )

    expect(mocks.v5Connect).toHaveBeenCalledWith(ADDRESS, provider)
    expect(result.current.tokenRegistry).toBe(v5)
  })

  it('connects the V4 registry for a V4 document', () => {
    mocks.version.mockReturnValue('V4')

    const { result } = renderHook(() =>
      useTokenRegistryContract(ADDRESS, provider)
    )

    expect(mocks.v4Connect).toHaveBeenCalledWith(ADDRESS, provider)
    expect(result.current.tokenRegistry).toBe(v4)
  })

  it.each(['V4', 'V5'])(
    'connects the obligation registry for a BoE, whatever the version (%s)',
    version => {
      mocks.version.mockReturnValue(version)
      mocks.isObligation.mockReturnValue(true)

      const { result } = renderHook(() =>
        useTokenRegistryContract(ADDRESS, provider)
      )

      expect(mocks.trustVcConnect).toHaveBeenCalledWith(ADDRESS, provider)
      expect(mocks.v4Connect).not.toHaveBeenCalled()
      expect(mocks.v5Connect).not.toHaveBeenCalled()
      expect(result.current.tokenRegistry).toBe(obligation)
    }
  )

  it('clears the registry when the address goes away', () => {
    const { result, rerender } = renderHook(
      ({ address }: { address?: string }) =>
        useTokenRegistryContract(address, provider),
      { initialProps: { address: ADDRESS } as { address?: string } }
    )
    expect(result.current.tokenRegistry).toBe(v5)

    rerender({ address: undefined })

    expect(result.current.tokenRegistry).toBeUndefined()
  })

  it('reconnects when the address changes', () => {
    const other = '0x2222222222222222222222222222222222222222'
    const { rerender } = renderHook(
      ({ address }) => useTokenRegistryContract(address, provider),
      { initialProps: { address: ADDRESS } }
    )

    rerender({ address: other })

    expect(mocks.v5Connect).toHaveBeenLastCalledWith(other, provider)
  })
})
