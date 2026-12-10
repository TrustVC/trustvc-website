import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { providers } from 'ethers'
import {
  TokenInformationContext,
  TokenInformationContextProvider,
  useTokenInformationContext,
} from './TokenInformationContext'

type HookState = {
  call: ReturnType<typeof vi.fn>
  send: ReturnType<typeof vi.fn>
  reset: ReturnType<typeof vi.fn>
  value?: unknown
  state: string
  errorMessage?: string
}

const makeState = (): HookState => ({
  call: vi.fn(),
  send: vi.fn(),
  reset: vi.fn(),
  value: undefined,
  state: 'UNINITIALIZED',
  errorMessage: undefined,
})

const m = vi.hoisted(() => ({
  provider: {
    providerOrSigner: undefined as unknown,
    currentChainId: undefined as unknown,
  },
  contractHooks: {} as Record<string, unknown>,
  contractHookArgs: {} as Record<string, unknown[]>,
  gasless: {} as Record<string, unknown>,
  gaslessArgs: {} as Record<string, unknown[]>,
  tokenRegistryArgs: [] as unknown[][],
  titleEscrowArgs: [] as unknown[][],
  titleEscrow: {
    titleEscrow: undefined as unknown,
    titleEscrowAddress: undefined as string | undefined,
    updateTitleEscrow: (() => {}) as (...args: unknown[]) => unknown,
    documentOwner: undefined as string | undefined,
  },
  tokenRegistry: { tokenRegistry: undefined as unknown },
  version: undefined as unknown,
  isObligation: false,
  getRpcUrl: (() => null) as (chainId: string) => string | null,
  getChainInfo: (() => undefined) as (chainId: unknown) => unknown,
}))

vi.mock('../providerContext', () => ({
  useProviderContext: () => m.provider,
}))

vi.mock('../../../../hooks/useContractFunctionHook', () => ({
  useContractFunctionHook: (...args: unknown[]) => {
    const name = args[1] as string
    m.contractHookArgs[name] = args
    return m.contractHooks[name]
  },
}))

vi.mock('../../../../hooks/useTokenRegistryContract', () => ({
  useTokenRegistryContract: (...args: unknown[]) => {
    m.tokenRegistryArgs.push(args)
    return m.tokenRegistry
  },
}))

vi.mock('../../../../hooks/useTitleEscrowContract', () => ({
  useTitleEscrowContract: (...args: unknown[]) => {
    m.titleEscrowArgs.push(args)
    return m.titleEscrow
  },
}))

vi.mock('../../../../hooks/useTokenRegistryVersion', () => ({
  useTokenRegistryVersion: () => m.version,
}))

vi.mock('../../../../hooks/useIsObligation', () => ({
  useIsObligation: () => m.isObligation,
}))

vi.mock('../../../../utils/helper', () => ({
  getRpcUrl: (chainId: string) => m.getRpcUrl(chainId),
}))

vi.mock('../../../../utils/chain-utils', async importOriginal => {
  const actual =
    await importOriginal<typeof import('../../../../utils/chain-utils')>()
  return {
    ...actual,
    getChainInfo: (chainId: unknown) => m.getChainInfo(chainId),
  }
})

vi.mock('../../../../utils/chain-info', async importOriginal => {
  const actual =
    await importOriginal<typeof import('../../../../utils/chain-info')>()
  return {
    ...actual,
    ChainInfo: {
      ...actual.ChainInfo,
      777: { rpcUrl: 'https://fallback.example/rpc' },
      888: {},
    },
  }
})

vi.mock('../../../../gasless', () => {
  const make =
    (name: string) =>
    (...args: unknown[]) => {
      m.gaslessArgs[name] = args
      return m.gasless[name]
    }
  return {
    useGaslessTransferHolder: make('transferHolder'),
    useGaslessTransferBeneficiary: make('transferBeneficiary'),
    useGaslessTransferOwners: make('transferOwners'),
    useGaslessNominate: make('nominate'),
    useGaslessRejectTransferHolder: make('rejectTransferHolder'),
    useGaslessRejectTransferBeneficiary: make('rejectTransferBeneficiary'),
    useGaslessRejectTransferOwners: make('rejectTransferOwners'),
    useGaslessReturnToIssuer: make('returnToIssuer'),
    useGaslessAcceptReturned: make('acceptReturned'),
    useGaslessRejectReturned: make('rejectReturned'),
  }
})

const READ_METHODS = [
  'holder',
  'beneficiary',
  'nominee',
  'prevBeneficiary',
  'prevHolder',
  'remark',
  'status',
]
const OBLIGATION_METHODS = ['accept', 'reject', 'discharge']
const GASLESS = [
  'transferHolder',
  'transferBeneficiary',
  'transferOwners',
  'nominate',
  'rejectTransferHolder',
  'rejectTransferBeneficiary',
  'rejectTransferOwners',
  'returnToIssuer',
  'acceptReturned',
  'rejectReturned',
]

const REGISTRY = '0xAbCdEf0000000000000000000000000000000001'
const ESCROW = '0x00000000000000000000000000000000000E5C40'

const wrapper = ({ children }: { children: ReactNode }) => (
  <TokenInformationContextProvider>{children}</TokenInformationContextProvider>
)

const renderCtx = () =>
  renderHook(() => useTokenInformationContext(), { wrapper })

const contract = (name: string) => m.contractHooks[name] as HookState
const gasless = (name: string) => m.gasless[name] as HookState

let updateTitleEscrow: ReturnType<typeof vi.fn>

beforeEach(() => {
  m.provider = { providerOrSigner: undefined, currentChainId: undefined }
  m.contractHooks = {}
  m.contractHookArgs = {}
  for (const name of [...READ_METHODS, ...OBLIGATION_METHODS]) {
    m.contractHooks[name] = makeState()
  }
  m.gasless = {}
  m.gaslessArgs = {}
  for (const name of GASLESS) m.gasless[name] = makeState()
  m.tokenRegistryArgs = []
  m.titleEscrowArgs = []
  updateTitleEscrow = vi.fn(async () => undefined)
  m.titleEscrow = {
    titleEscrow: { address: ESCROW },
    titleEscrowAddress: ESCROW,
    updateTitleEscrow,
    documentOwner: undefined,
  }
  m.tokenRegistry = { tokenRegistry: { address: REGISTRY } }
  m.version = undefined
  m.isObligation = false
  m.getRpcUrl = () => null
  m.getChainInfo = () => undefined
})

describe('TokenInformationContext default value', () => {
  it('exposes inert stubs outside the provider', () => {
    const { result } = renderHook(() => useTokenInformationContext())
    const ctx = result.current
    expect(ctx.changeHolderState).toBe('UNINITIALIZED')
    expect(ctx.isReturnedToIssuer).toBe(false)
    expect(ctx.isTokenBurnt).toBe(false)
    expect(ctx.documentOwner).toBe('')
    expect(ctx.changeHolder()).toBeUndefined()
    expect(ctx.initialize('a', 'b')).toBeUndefined()
    expect(ctx.resetStates()).toBeUndefined()
    expect(ctx.resetProviders()).toBeUndefined()
  })

  it('renders children through the provider', () => {
    const { getByText } = render(
      <TokenInformationContextProvider>
        <TokenInformationContext.Consumer>
          {v => <span>{v.changeHolderState}</span>}
        </TokenInformationContext.Consumer>
      </TokenInformationContextProvider>
    )
    expect(getByText('UNINITIALIZED')).toBeTruthy()
  })
})

describe('TokenInformationContextProvider', () => {
  it('initialize stores the token and registry, resetStates clears them', () => {
    const { result } = renderCtx()
    expect(result.current.tokenId).toBeUndefined()

    act(() => result.current.initialize(REGISTRY, '0x1', undefined))
    expect(result.current.tokenId).toBe('0x1')
    expect(result.current.tokenRegistryAddress).toBe(REGISTRY)
    expect(result.current.titleEscrowAddress).toBe(ESCROW)

    const lastRegistry = m.tokenRegistryArgs.at(-1)
    expect(lastRegistry?.[0]).toBe(REGISTRY)
    const lastEscrow = m.titleEscrowArgs.at(-1)
    expect(lastEscrow?.[1]).toEqual({ address: REGISTRY })
    expect(lastEscrow?.[2]).toBe('0x1')

    act(() => result.current.resetStates())
    expect(result.current.tokenId).toBeUndefined()
    expect(result.current.tokenRegistryAddress).toBeUndefined()
  })

  it('passes token identifiers, signer and chain to every gasless hook', () => {
    const signer = { id: 'signer' }
    m.provider.providerOrSigner = signer
    const { result } = renderCtx()
    act(() => result.current.initialize(REGISTRY, '0x2', '11155111'))

    for (const name of GASLESS) {
      expect(m.gaslessArgs[name]).toEqual([
        {
          titleEscrowAddress: ESCROW,
          tokenRegistryAddress: REGISTRY,
          tokenId: '0x2',
        },
        signer,
        '11155111',
      ])
    }
    for (const name of OBLIGATION_METHODS) {
      const args = m.contractHookArgs[name]
      expect(args[0]).toEqual({ address: ESCROW })
      expect(args[2]).toEqual({
        titleEscrowAddress: ESCROW,
        tokenRegistryAddress: REGISTRY,
        tokenId: '0x2',
      })
      expect(args[3]).toBe(signer)
      expect(typeof args[4]).toBe('function')
    }
  })

  it('exposes action functions and states from the underlying hooks', () => {
    gasless('transferHolder').state = 'PENDING_CONFIRMATION'
    const { result } = renderCtx()
    const ctx = result.current
    expect(ctx.changeHolder).toBe(gasless('transferHolder').send)
    expect(ctx.changeHolderState).toBe('PENDING_CONFIRMATION')
    expect(ctx.destroyToken).toBe(gasless('acceptReturned').send)
    expect(ctx.endorseBeneficiary).toBe(gasless('transferBeneficiary').send)
    expect(ctx.nominate).toBe(gasless('nominate').send)
    expect(ctx.rejectTransferHolder).toBe(gasless('rejectTransferHolder').send)
    expect(ctx.rejectTransferOwner).toBe(
      gasless('rejectTransferBeneficiary').send
    )
    expect(ctx.rejectTransferOwnerHolder).toBe(
      gasless('rejectTransferOwners').send
    )
    expect(ctx.restoreToken).toBe(gasless('rejectReturned').send)
    expect(ctx.returnToIssuer).toBe(gasless('returnToIssuer').send)
    expect(ctx.transferOwners).toBe(gasless('transferOwners').send)
    expect(ctx.acceptObligation).toBe(contract('accept').send)
    expect(ctx.rejectObligation).toBe(contract('reject').send)
    expect(ctx.dischargeObligation).toBe(contract('discharge').send)
  })

  describe('document owner flags', () => {
    it('flags a token returned to its issuer (case-insensitive)', () => {
      m.titleEscrow.documentOwner = REGISTRY.toLowerCase()
      const { result } = renderCtx()
      act(() => result.current.initialize(REGISTRY, '0x1'))
      expect(result.current.isReturnedToIssuer).toBe(true)
      expect(result.current.isTokenBurnt).toBe(false)
      expect(result.current.documentOwner).toBe(REGISTRY.toLowerCase())
    })

    it('flags a burnt token', () => {
      m.titleEscrow.documentOwner = '0x000000000000000000000000000000000000DEAD'
      const { result } = renderCtx()
      act(() => result.current.initialize(REGISTRY, '0x1'))
      expect(result.current.isTokenBurnt).toBe(true)
      expect(result.current.isReturnedToIssuer).toBe(false)
    })

    it('treats both as true when nothing is known yet (undefined === undefined)', () => {
      const { result } = renderCtx()
      expect(result.current.isReturnedToIssuer).toBe(true)
      expect(result.current.isTokenBurnt).toBe(false)
    })
  })

  describe('reading title escrow state', () => {
    it('does not fetch while the contract is not a title escrow', () => {
      const { result } = renderCtx()
      expect(result.current.isTitleEscrow).toBeUndefined()
      for (const name of READ_METHODS) {
        expect(contract(name).call).not.toHaveBeenCalled()
      }
    })

    it('fetches all fields except status for a classic title escrow', () => {
      m.version = 'V5'
      for (const name of READ_METHODS) contract(name).value = `${name}-value`
      contract('status').value = 2
      const { result } = renderCtx()
      for (const name of READ_METHODS.filter(n => n !== 'status')) {
        expect(contract(name).call).toHaveBeenCalledTimes(1)
      }
      expect(contract('status').call).not.toHaveBeenCalled()
      const ctx = result.current
      expect(ctx.isTitleEscrow).toBe(true)
      expect(ctx.holder).toBe('holder-value')
      expect(ctx.beneficiary).toBe('beneficiary-value')
      expect(ctx.approvedBeneficiary).toBe('nominee-value')
      expect(ctx.prevBeneficiary).toBe('prevBeneficiary-value')
      expect(ctx.prevHolder).toBe('prevHolder-value')
      expect(ctx.remark).toBe('remark-value')
      expect(ctx.obligationStatus).toBeUndefined()
    })

    it('fetches and numbers the obligation status for a BoE', () => {
      m.version = 'V5'
      m.isObligation = true
      contract('status').value = { toString: () => '3', valueOf: () => 3 }
      const { result } = renderCtx()
      expect(contract('status').call).toHaveBeenCalledTimes(1)
      expect(result.current.obligationStatus).toBe(3)
    })

    it.each([undefined, null])(
      'leaves obligation status undefined when the raw value is %s',
      raw => {
        m.version = 'V5'
        m.isObligation = true
        contract('status').value = raw
        const { result } = renderCtx()
        expect(result.current.obligationStatus).toBeUndefined()
      }
    )

    it('keeps zero as a real obligation status', () => {
      m.isObligation = true
      contract('status').value = 0
      const { result } = renderCtx()
      expect(result.current.obligationStatus).toBe(0)
    })
  })

  describe('refreshing after confirmed actions', () => {
    it.each([
      'transferHolder',
      'transferBeneficiary',
      'returnToIssuer',
      'acceptReturned',
      'rejectReturned',
      'transferOwners',
      'rejectTransferBeneficiary',
      'rejectTransferHolder',
      'rejectTransferOwners',
    ])('updates the title escrow when %s confirms', name => {
      const { rerender } = renderCtx()
      expect(updateTitleEscrow).not.toHaveBeenCalled()
      gasless(name).state = 'CONFIRMED'
      rerender()
      expect(updateTitleEscrow).toHaveBeenCalledTimes(1)
    })

    it.each(OBLIGATION_METHODS)(
      'updates the title escrow when obligation %s confirms',
      name => {
        const { rerender } = renderCtx()
        contract(name).state = 'CONFIRMED'
        rerender()
        expect(updateTitleEscrow).toHaveBeenCalledTimes(1)
      }
    )

    it('re-reads only the nominee when nominate confirms', () => {
      const { rerender } = renderCtx()
      expect(contract('nominee').call).not.toHaveBeenCalled()
      gasless('nominate').state = 'CONFIRMED'
      rerender()
      expect(contract('nominee').call).toHaveBeenCalledTimes(1)
      expect(updateTitleEscrow).not.toHaveBeenCalled()
    })
  })

  describe('resetProviders', () => {
    const allResets = () => [
      ...GASLESS.map(n => gasless(n).reset),
      ...OBLIGATION_METHODS.map(n => contract(n).reset),
    ]

    it('resets every write hook on mount and when the provider changes', () => {
      const { rerender } = renderCtx()
      for (const reset of allResets()) expect(reset).toHaveBeenCalledTimes(1)

      m.provider = { ...m.provider, providerOrSigner: { id: 'new' } }
      rerender()
      for (const reset of allResets()) expect(reset).toHaveBeenCalledTimes(2)
    })

    it('resets every write hook when called directly', () => {
      const { result } = renderCtx()
      act(() => result.current.resetProviders())
      for (const reset of allResets()) expect(reset).toHaveBeenCalledTimes(2)
    })
  })

  describe('errorMessage', () => {
    it('is undefined when no hook has failed', () => {
      const { result } = renderCtx()
      expect(result.current.errorMessage).toBeUndefined()
    })

    const order: Array<[string, 'gasless' | 'contract']> = [
      ['transferHolder', 'gasless'],
      ['acceptReturned', 'gasless'],
      ['transferBeneficiary', 'gasless'],
      ['transferOwners', 'gasless'],
      ['nominate', 'gasless'],
      ['rejectTransferBeneficiary', 'gasless'],
      ['rejectTransferHolder', 'gasless'],
      ['rejectTransferOwners', 'gasless'],
      ['rejectReturned', 'gasless'],
      ['returnToIssuer', 'gasless'],
      ['accept', 'contract'],
      ['reject', 'contract'],
      ['discharge', 'contract'],
    ]

    it.each(order.map(([name], i) => [name, i] as const))(
      'surfaces %s error ahead of later hooks',
      (name, index) => {
        for (const [n, k] of order.slice(index)) {
          const s = k === 'gasless' ? gasless(n) : contract(n)
          s.errorMessage = `${n} failed`
        }
        const { result } = renderCtx()
        expect(result.current.errorMessage).toBe(`${name} failed`)
      }
    )
  })

  describe('assertSignerOnDocumentChain', () => {
    const guard = () => m.contractHookArgs.accept[4] as unknown as () => void

    it('is a no-op before a document chain is known', () => {
      m.provider.currentChainId = 1
      renderCtx()
      expect(() => guard()()).not.toThrow()
    })

    it('passes when the wallet is on the document chain (hex or number)', () => {
      m.provider.currentChainId = '0xaa36a7'
      const { result } = renderCtx()
      act(() => result.current.initialize(REGISTRY, '0x1', '11155111'))
      expect(() => guard()()).not.toThrow()
      expect(m.contractHookArgs.reject[4]).toBe(guard())
      expect(m.contractHookArgs.discharge[4]).toBe(guard())
    })

    it('throws when the wallet is on another chain', () => {
      m.provider.currentChainId = 1
      const { result } = renderCtx()
      act(() => result.current.initialize(REGISTRY, '0x1', '0xaa36a7'))
      expect(() => guard()()).toThrow(
        'Wrong network: switch your wallet to chain 11155111 before continuing.'
      )
    })

    it('throws when the wallet chain is unknown', () => {
      const { result } = renderCtx()
      act(() => result.current.initialize(REGISTRY, '0x1', '11155111'))
      expect(() => guard()()).toThrow(/Wrong network/)
    })
  })

  describe('document read provider', () => {
    const readProvider = () => m.tokenRegistryArgs.at(-1)?.[1]

    it('falls back to the wallet provider without a document chain', () => {
      const wallet = { id: 'wallet' }
      m.provider.providerOrSigner = wallet
      renderCtx()
      expect(readProvider()).toBe(wallet)
      expect(m.titleEscrowArgs.at(-1)?.[0]).toBe(wallet)
    })

    it('builds a static provider from the configured RPC URL and chain name', async () => {
      m.getRpcUrl = () => 'https://rpc.example/11155111'
      m.getChainInfo = () => ({ name: 'sepolia' })
      const { result } = renderCtx()
      act(() => result.current.initialize(REGISTRY, '0x1', '11155111'))
      const p = readProvider() as providers.StaticJsonRpcProvider
      expect(p).toBeInstanceOf(providers.StaticJsonRpcProvider)
      expect(p.connection.url).toBe('https://rpc.example/11155111')
      const network = await p.getNetwork()
      expect(network.chainId).toBe(11155111)
      expect(network.name).toBe('sepolia')
    })

    it('falls back to ChainInfo rpcUrl and a generic name', async () => {
      m.getChainInfo = () => undefined
      const { result } = renderCtx()
      act(() => result.current.initialize(REGISTRY, '0x1', '777'))
      const p = readProvider() as providers.StaticJsonRpcProvider
      expect(p.connection.url).toBe('https://fallback.example/rpc')
      expect((await p.getNetwork()).name).toBe('chain-777')
    })

    it('keeps the generic name when chain info lookup throws', async () => {
      m.getRpcUrl = () => 'https://rpc.example/777'
      m.getChainInfo = () => {
        throw new Error('unsupported')
      }
      const { result } = renderCtx()
      act(() => result.current.initialize(REGISTRY, '0x1', '777'))
      const p = readProvider() as providers.StaticJsonRpcProvider
      expect((await p.getNetwork()).name).toBe('chain-777')
    })

    it('drops a stale provider when the new chain has no RPC URL', () => {
      const wallet = { id: 'wallet' }
      m.provider.providerOrSigner = wallet
      m.getRpcUrl = (id: string) => (id === '777' ? 'https://rpc/777' : null)
      const { result } = renderCtx()
      act(() => result.current.initialize(REGISTRY, '0x1', '777'))
      expect(readProvider()).toBeInstanceOf(providers.StaticJsonRpcProvider)

      act(() => result.current.initialize(REGISTRY, '0x1', '888'))
      expect(readProvider()).toBe(wallet)
    })

    it('drops the document provider when the chain is cleared', () => {
      const wallet = { id: 'wallet' }
      m.provider.providerOrSigner = wallet
      m.getRpcUrl = () => 'https://rpc/777'
      const { result } = renderCtx()
      act(() => result.current.initialize(REGISTRY, '0x1', '777'))
      expect(readProvider()).toBeInstanceOf(providers.StaticJsonRpcProvider)
      act(() => result.current.initialize(REGISTRY, '0x1'))
      expect(readProvider()).toBe(wallet)
    })
  })
})
