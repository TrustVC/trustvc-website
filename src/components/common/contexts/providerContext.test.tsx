import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, act, waitFor } from '@testing-library/react'
import { CHAIN_ID } from '@trustvc/trustvc'
import type { ReactNode } from 'react'
import { ChainInfo } from '../../../utils/chain-info'
import {
  ProviderContext,
  ProviderContextProvider,
  SIGNER_TYPE,
  getCurrentProvider,
  useProviderContext,
} from './providerContext'
import type { ProviderContextProps } from './providerContext'

// ─── Mocks ────────────────────────────────────────────────────────────────────

const h = vi.hoisted(() => {
  const env = { MAGIC_API_KEY: 'pk_test' }
  const w3 = {
    listAccounts: vi.fn(),
    send: vi.fn(),
    getNetwork: vi.fn(),
    getAddress: vi.fn(),
  }
  const magicState = {
    rpcProvider: {} as unknown,
    instances: [] as Array<{
      key: string
      opts: { network: { rpcUrl: string; chainId: number } }
      rpcProvider: unknown
      wallet: { connectWithUI: ReturnType<typeof vi.fn> }
      user: { logout: ReturnType<typeof vi.fn> }
    }>,
    logout: vi.fn(),
    connectWithUI: vi.fn(),
  }

  class FakeJsonRpcProvider {
    url: string
    constructor(url: string) {
      this.url = url
    }
    getNetwork() {
      return Promise.resolve({ chainId: 11155111 })
    }
  }

  class FakeWeb3Provider {
    external: unknown
    network: unknown
    constructor(external: unknown, network: unknown) {
      this.external = external
      this.network = network
    }
    listAccounts() {
      return w3.listAccounts()
    }
    send(method: string, params: unknown[]) {
      return w3.send(method, params)
    }
    getNetwork() {
      return w3.getNetwork()
    }
    getSigner() {
      return { fakeSigner: true, getAddress: () => w3.getAddress() }
    }
  }

  class FakeMagic {
    key: string
    opts: { network: { rpcUrl: string; chainId: number } }
    rpcProvider: unknown
    wallet = { connectWithUI: magicState.connectWithUI }
    user = { logout: magicState.logout }
    constructor(
      key: string,
      opts: { network: { rpcUrl: string; chainId: number } }
    ) {
      this.key = key
      this.opts = opts
      this.rpcProvider = magicState.rpcProvider
      magicState.instances.push(this)
    }
  }

  return {
    env,
    w3,
    magicState,
    FakeJsonRpcProvider,
    FakeWeb3Provider,
    FakeMagic,
    getRpcUrl: vi.fn(),
    walletSwitchChain: vi.fn(),
    getChainInfoFromNetworkName: vi.fn(),
    fetchMagicEthereumAddress: vi.fn(),
    isMagicUserLoggedIn: vi.fn(),
    preloadMagicSdk: vi.fn(),
  }
})

vi.mock('ethers', async importOriginal => {
  const actual = await importOriginal<typeof import('ethers')>()
  const providers = {
    ...actual.providers,
    JsonRpcProvider: h.FakeJsonRpcProvider,
    Web3Provider: h.FakeWeb3Provider,
  }
  return { ...actual, providers, ethers: { ...actual.ethers, providers } }
})

vi.mock('magic-sdk', () => ({ Magic: h.FakeMagic }))

vi.mock('../../../configs/env-config', () => ({
  get MAGIC_API_KEY() {
    return h.env.MAGIC_API_KEY
  },
  NETWORK_NAME: 'sepolia',
  IS_TESTNET: true,
  INFURA_API_KEY: undefined,
}))

vi.mock('../../../utils/helper', () => ({ getRpcUrl: h.getRpcUrl }))

vi.mock('../../../utils/chain-utils', async importOriginal => {
  const actual =
    await importOriginal<typeof import('../../../utils/chain-utils')>()
  return {
    ...actual,
    walletSwitchChain: h.walletSwitchChain,
    getChainInfoFromNetworkName: h.getChainInfoFromNetworkName,
  }
})

vi.mock('../../../utils/magicWallet', async importOriginal => {
  const actual =
    await importOriginal<typeof import('../../../utils/magicWallet')>()
  return {
    MAGIC_WALLET_ERRORS: actual.MAGIC_WALLET_ERRORS,
    fetchMagicEthereumAddress: h.fetchMagicEthereumAddress,
    isMagicUserLoggedIn: h.isMagicUserLoggedIn,
    preloadMagicSdk: h.preloadMagicSdk,
  }
})

// ─── Helpers ──────────────────────────────────────────────────────────────────

const SEPOLIA = CHAIN_ID.sepolia
const MAINNET = CHAIN_ID.mainnet
const NETWORKS = [ChainInfo[SEPOLIA], ChainInfo[MAINNET]]

type Handler = (...args: unknown[]) => unknown

const deferred = <T,>() => {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const makeEthereum = () => {
  const handlers: Record<string, Handler> = {}
  const eth = {
    request: vi.fn().mockResolvedValue(undefined) as
      | ReturnType<typeof vi.fn>
      | undefined,
    on: vi.fn((event: string, fn: Handler) => {
      handlers[event] = fn
      return eth
    }),
    removeListener: vi.fn(() => eth),
    handlers,
  }
  return eth
}

const win = window as unknown as Record<string, unknown>

let ctx: ProviderContextProps

const Consumer = () => {
  ctx = useProviderContext()
  return null
}

const renderProvider = (
  props: {
    defaultChainId?: CHAIN_ID
    defaultProviderType?: SIGNER_TYPE
    networks?: typeof NETWORKS
    children?: ReactNode
  } = {}
) =>
  render(
    <ProviderContextProvider
      networks={props.networks ?? NETWORKS}
      defaultChainId={props.defaultChainId ?? SEPOLIA}
      defaultProviderType={props.defaultProviderType}
    >
      {props.children ?? <Consumer />}
    </ProviderContextProvider>
  )

const flush = () => act(async () => {})

let errorSpy: ReturnType<typeof vi.spyOn>
let warnSpy: ReturnType<typeof vi.spyOn>
let logSpy: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  h.env.MAGIC_API_KEY = 'pk_test'
  h.magicState.rpcProvider = {}
  h.magicState.instances.length = 0
  h.magicState.logout.mockReset().mockResolvedValue(undefined)
  h.magicState.connectWithUI.mockReset().mockResolvedValue(undefined)
  h.w3.listAccounts.mockReset().mockResolvedValue([])
  h.w3.send.mockReset().mockResolvedValue(undefined)
  h.w3.getNetwork.mockReset().mockResolvedValue({ chainId: 11155111 })
  h.w3.getAddress.mockReset().mockResolvedValue('0xSigner')
  h.getRpcUrl.mockReset().mockReturnValue(null)
  h.walletSwitchChain.mockReset().mockResolvedValue(undefined)
  h.getChainInfoFromNetworkName
    .mockReset()
    .mockImplementation(() => ChainInfo[SEPOLIA])
  h.fetchMagicEthereumAddress.mockReset().mockResolvedValue(undefined)
  h.isMagicUserLoggedIn.mockReset().mockResolvedValue(false)
  h.preloadMagicSdk.mockReset().mockResolvedValue(undefined)
  delete win.ethereum
  delete win.web3
  errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
  logSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
})

afterEach(() => {
  delete win.ethereum
  delete win.web3
  vi.restoreAllMocks()
})

// ─── getCurrentProvider ───────────────────────────────────────────────────────

describe('getCurrentProvider', () => {
  it('lazily creates a provider for NETWORK_NAME and caches it', async () => {
    vi.resetModules()
    const mod = await import('./providerContext')
    const first = mod.getCurrentProvider()
    expect(first).toBeInstanceOf(h.FakeJsonRpcProvider)
    expect((first as unknown as { url: string }).url).toBe(
      ChainInfo[SEPOLIA].rpcUrl
    )
    expect(mod.getCurrentProvider()).toBe(first)
    expect(h.getChainInfoFromNetworkName).toHaveBeenCalledTimes(1)
    expect(h.getChainInfoFromNetworkName).toHaveBeenCalledWith('sepolia')
  })

  it('logs and returns undefined when NETWORK_NAME is not supported', async () => {
    vi.resetModules()
    h.getChainInfoFromNetworkName.mockImplementation(() => {
      throw new Error('Network not supported')
    })
    const mod = await import('./providerContext')
    expect(mod.getCurrentProvider()).toBeUndefined()
    expect(errorSpy).toHaveBeenCalledWith(
      'Invalid NETWORK_NAME; provider init failed',
      expect.any(Error)
    )
  })

  it('tracks the provider of a mounted ProviderContextProvider', async () => {
    h.env.MAGIC_API_KEY = ''
    renderProvider()
    await flush()
    expect(getCurrentProvider()).toBe(ctx.provider)
  })
})

// ─── Default context ──────────────────────────────────────────────────────────

describe('ProviderContext default value', () => {
  it('exposes inert defaults outside a provider', async () => {
    render(<Consumer />)
    expect(ctx.providerType).toBe(SIGNER_TYPE.NONE)
    expect(ctx.provider).toBeUndefined()
    expect(ctx.account).toBeUndefined()
    expect(ctx.supportedChainInfoObjects).toEqual([])
    await expect(ctx.upgradeToMetaMaskSigner()).resolves.toBeUndefined()
    await expect(ctx.upgradeToMagicSigner()).resolves.toBeUndefined()
    await expect(ctx.reloadNetwork()).resolves.toBeUndefined()
    await expect(ctx.disconnectWallet()).resolves.toBeUndefined()
    expect(ctx.changeNetwork(SEPOLIA)).toBeInstanceOf(Promise)
    expect(ctx.setNetworkChangeLoading(true)).toBeUndefined()
    expect(ProviderContext).toBeDefined()
  })
})

// ─── Mount / provider creation ────────────────────────────────────────────────

describe('ProviderContextProvider mount', () => {
  it('starts on the default chain with an RPC provider and no account', async () => {
    h.env.MAGIC_API_KEY = ''
    renderProvider()
    await flush()
    expect(ctx.providerType).toBe(SIGNER_TYPE.NONE)
    expect(ctx.currentChainId).toBe(SEPOLIA)
    expect(ctx.provider).toBeInstanceOf(h.FakeJsonRpcProvider)
    expect(ctx.providerOrSigner).toBe(ctx.provider)
    expect(ctx.account).toBeUndefined()
    expect(ctx.networkChangeLoading).toBe(false)
    expect(ctx.supportedChainInfoObjects).toBe(NETWORKS)
    expect(h.magicState.instances).toHaveLength(0)
  })

  it('prefers the env RPC URL from getRpcUrl', async () => {
    h.env.MAGIC_API_KEY = ''
    h.getRpcUrl.mockReturnValue('https://env.rpc')
    renderProvider()
    await flush()
    expect((ctx.provider as unknown as { url: string }).url).toBe(
      'https://env.rpc'
    )
  })

  it('leaves currentChainId undefined when the default chain is unsupported', async () => {
    h.env.MAGIC_API_KEY = ''
    renderProvider({ networks: [ChainInfo[MAINNET]] })
    await flush()
    expect(ctx.currentChainId).toBeUndefined()
  })

  it('throws when the default chain has no RPC URL', () => {
    expect(() =>
      renderProvider({ defaultChainId: '999999' as CHAIN_ID })
    ).toThrow('No RPC URL configured for chain 999999')
  })

  it('falls back to the default chain when the signer lookup throws off-network', async () => {
    h.env.MAGIC_API_KEY = ''
    const eth = makeEthereum()
    win.ethereum = eth
    h.w3.listAccounts.mockResolvedValue(['0xMeta'])
    h.w3.getNetwork.mockResolvedValue({ chainId: 1 })
    renderProvider({ networks: [ChainInfo[MAINNET]] })
    await waitFor(() => expect(ctx.currentChainId).toBe(MAINNET))
    expect(ctx.provider).toBeInstanceOf(h.FakeWeb3Provider)

    // Wallet moves to an unsupported chain: the chain clears, provider stays
    h.w3.getNetwork.mockResolvedValue({ chainId: 137 })
    await act(async () => {
      eth.handlers.chainChanged('0x89')
    })
    await waitFor(() => expect(ctx.currentChainId).toBeUndefined())

    h.w3.listAccounts.mockRejectedValue(new Error('wallet gone'))
    await act(() => ctx.disconnectWallet())
    await flush()
    expect(logSpy).toHaveBeenCalledWith(expect.any(Error))
  })

  it('falls back to the RPC provider when the signer lookup throws', async () => {
    h.env.MAGIC_API_KEY = ''
    win.ethereum = makeEthereum()
    h.w3.listAccounts.mockResolvedValue(['0xA'])
    h.w3.getAddress.mockRejectedValue(new Error('locked'))
    renderProvider()
    await waitFor(() => expect(ctx.providerType).toBe(SIGNER_TYPE.METAMASK))
    await waitFor(() => expect(logSpy).toHaveBeenCalledWith(expect.any(Error)))
    expect(ctx.account).toBeUndefined()
    expect(ctx.providerOrSigner).toBeInstanceOf(h.FakeJsonRpcProvider)
  })
})

// ─── Session restore ──────────────────────────────────────────────────────────

describe('session restore on load', () => {
  it('restores a logged-in Magic session', async () => {
    h.isMagicUserLoggedIn.mockResolvedValue(true)
    h.fetchMagicEthereumAddress.mockResolvedValue('0xMagic')
    renderProvider()
    await waitFor(() => expect(ctx.providerType).toBe(SIGNER_TYPE.MAGIC))
    await waitFor(() => expect(ctx.account).toBe('0xMagic'))
    expect(h.preloadMagicSdk).toHaveBeenCalled()
    const magic = h.magicState.instances[0]
    expect(magic.key).toBe('pk_test')
    expect(magic.opts.network).toEqual({
      rpcUrl: ChainInfo[SEPOLIA].rpcUrl,
      chainId: Number(SEPOLIA),
    })
    expect(ctx.provider).toBeInstanceOf(h.FakeWeb3Provider)
    expect((ctx.provider as unknown as { network: unknown }).network).toEqual({
      chainId: Number(SEPOLIA),
      name: ChainInfo[SEPOLIA].name,
    })
    // Magic exposed no accounts, so the signer is the provider itself
    expect(ctx.providerOrSigner).toBe(ctx.provider)
    expect(h.w3.send).toHaveBeenCalledWith('eth_requestAccounts', [])
  })

  it('restores Magic with no address and keeps the account empty', async () => {
    h.isMagicUserLoggedIn.mockResolvedValue(true)
    h.w3.send.mockRejectedValue(new Error('user rejected'))
    renderProvider()
    await waitFor(() => expect(ctx.providerType).toBe(SIGNER_TYPE.MAGIC))
    await flush()
    expect(ctx.account).toBeUndefined()
    expect(ctx.providerOrSigner).toBe(ctx.provider)
  })

  it('uses a Magic account surfaced by eth_requestAccounts', async () => {
    h.isMagicUserLoggedIn.mockResolvedValue(true)
    h.w3.listAccounts
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(['0xFromRequest'])
      .mockResolvedValue(['0xFromRequest'])
    h.w3.getAddress.mockResolvedValue('0xFromRequest')
    renderProvider()
    await waitFor(() => expect(ctx.account).toBe('0xFromRequest'))
    expect(ctx.providerOrSigner).toEqual(
      expect.objectContaining({ fakeSigner: true })
    )
  })

  it('falls through to MetaMask when Magic is not logged in', async () => {
    win.ethereum = makeEthereum()
    h.w3.listAccounts.mockResolvedValue(['0xMeta'])
    h.w3.getAddress.mockResolvedValue('0xMeta')
    renderProvider()
    await waitFor(() => expect(ctx.providerType).toBe(SIGNER_TYPE.METAMASK))
    await waitFor(() => expect(ctx.account).toBe('0xMeta'))
    expect(ctx.provider).toBeInstanceOf(h.FakeWeb3Provider)
    expect(ctx.currentChainId).toBe(SEPOLIA)
    expect(ctx.providerOrSigner).toEqual(
      expect.objectContaining({ fakeSigner: true })
    )
  })

  it('falls through to MetaMask when the Magic preload throws', async () => {
    h.preloadMagicSdk.mockRejectedValue(new Error('iframe'))
    win.ethereum = makeEthereum()
    h.w3.listAccounts.mockResolvedValue(['0xMeta'])
    renderProvider()
    await waitFor(() => expect(ctx.providerType).toBe(SIGNER_TYPE.METAMASK))
    expect(h.isMagicUserLoggedIn).not.toHaveBeenCalled()
  })

  it('stays disconnected when MetaMask has no authorised accounts', async () => {
    h.env.MAGIC_API_KEY = ''
    win.ethereum = makeEthereum()
    renderProvider()
    await flush()
    await flush()
    expect(ctx.providerType).toBe(SIGNER_TYPE.NONE)
    expect(h.w3.listAccounts).toHaveBeenCalled()
  })

  it('uses window.web3 when window.ethereum is absent', async () => {
    h.env.MAGIC_API_KEY = ''
    win.web3 = { currentProvider: { isLegacy: true } }
    renderProvider()
    await flush()
    await flush()
    expect(h.w3.listAccounts).toHaveBeenCalled()
  })

  it('warns and clears the chain when MetaMask is on an unsupported network', async () => {
    h.env.MAGIC_API_KEY = ''
    win.ethereum = makeEthereum()
    h.w3.listAccounts.mockResolvedValue(['0xMeta'])
    h.w3.getNetwork.mockResolvedValue({ chainId: 137 })
    renderProvider()
    await waitFor(() =>
      expect(warnSpy).toHaveBeenCalledWith(
        'User wallet is connected to an unsupported network'
      )
    )
    await waitFor(() => expect(ctx.currentChainId).toBeUndefined())
    expect(ctx.providerType).toBe(SIGNER_TYPE.METAMASK)
  })

  it.each([
    ['preload', 'preloadMagicSdk'],
    ['isLoggedIn', 'isMagicUserLoggedIn'],
    ['getInfo', 'fetchMagicEthereumAddress'],
  ] as const)(
    'stops quietly when unmounted during %s',
    async (_label, fnName) => {
      const d = deferred<unknown>()
      h.isMagicUserLoggedIn.mockResolvedValue(true)
      h[fnName].mockReturnValue(d.promise)
      win.ethereum = makeEthereum()
      const { unmount } = renderProvider()
      await flush()
      unmount()
      await act(async () => {
        d.resolve(fnName === 'isMagicUserLoggedIn' ? true : '0xLate')
      })
      expect(h.w3.listAccounts).not.toHaveBeenCalled()
    }
  )

  it('skips MetaMask when unmounted while Magic restore fails', async () => {
    const d = deferred<unknown>()
    h.preloadMagicSdk.mockReturnValue(d.promise)
    win.ethereum = makeEthereum()
    const { unmount } = renderProvider()
    await flush()
    unmount()
    await act(async () => {
      d.reject(new Error('late failure'))
    })
    expect(h.w3.listAccounts).not.toHaveBeenCalled()
  })
})

// ─── Default provider types ───────────────────────────────────────────────────

describe('defaultProviderType', () => {
  it('falls back to IDENTITY when MetaMask is requested but not installed', async () => {
    h.env.MAGIC_API_KEY = ''
    renderProvider({ defaultProviderType: SIGNER_TYPE.METAMASK })
    await waitFor(() => expect(ctx.providerType).toBe(SIGNER_TYPE.IDENTITY))
    expect(warnSpy).toHaveBeenCalledWith('MetaMask extension not found')
    expect(ctx.provider).toBeInstanceOf(h.FakeJsonRpcProvider)
  })

  it('treats an ethereum object without request() as missing', async () => {
    h.env.MAGIC_API_KEY = ''
    const eth = makeEthereum()
    eth.request = undefined
    win.ethereum = eth
    renderProvider({ defaultProviderType: SIGNER_TYPE.METAMASK })
    await waitFor(() => expect(ctx.providerType).toBe(SIGNER_TYPE.IDENTITY))
    expect(warnSpy).toHaveBeenCalledWith('MetaMask extension not found')
  })

  it('builds a Magic provider and fetches the account for MAGIC', async () => {
    h.fetchMagicEthereumAddress.mockResolvedValue('0xMagic')
    renderProvider({ defaultProviderType: SIGNER_TYPE.MAGIC })
    await waitFor(() => expect(ctx.account).toBe('0xMagic'))
    expect(ctx.providerType).toBe(SIGNER_TYPE.MAGIC)
    expect(ctx.provider).toBeInstanceOf(h.FakeWeb3Provider)
  })

  it('falls back to IDENTITY when Magic has no rpcProvider', async () => {
    h.magicState.rpcProvider = undefined
    renderProvider({ defaultProviderType: SIGNER_TYPE.MAGIC })
    await waitFor(() => expect(ctx.providerType).toBe(SIGNER_TYPE.IDENTITY))
    expect(ctx.provider).toBeInstanceOf(h.FakeJsonRpcProvider)
  })

  it('creates Magic on the default chain when it is unsupported', async () => {
    h.getRpcUrl.mockReturnValue('https://env.rpc')
    h.fetchMagicEthereumAddress.mockResolvedValue('0xMagic')
    renderProvider({
      defaultProviderType: SIGNER_TYPE.MAGIC,
      networks: [ChainInfo[MAINNET]],
    })
    await waitFor(() => expect(ctx.account).toBe('0xMagic'))
    expect(h.magicState.instances[0].opts.network).toEqual({
      rpcUrl: 'https://env.rpc',
      chainId: Number(SEPOLIA),
    })
  })

  it('skips the Magic account fetch without an API key', async () => {
    h.env.MAGIC_API_KEY = ''
    renderProvider({ defaultProviderType: SIGNER_TYPE.MAGIC })
    await waitFor(() => expect(ctx.providerType).toBe(SIGNER_TYPE.IDENTITY))
    expect(h.fetchMagicEthereumAddress).not.toHaveBeenCalled()
  })

  it('ignores a Magic address that arrives after unmount', async () => {
    const d = deferred<string | undefined>()
    h.fetchMagicEthereumAddress.mockReturnValue(d.promise)
    const { unmount } = renderProvider({
      defaultProviderType: SIGNER_TYPE.MAGIC,
    })
    await flush()
    unmount()
    await act(async () => {
      d.resolve('0xLate')
    })
    expect(ctx.account).toBeUndefined()
  })
})

// ─── changeNetwork / reloadNetwork ────────────────────────────────────────────

describe('changeNetwork', () => {
  it('switches chain without a wallet and resets loading on a same-chain switch', async () => {
    h.env.MAGIC_API_KEY = ''
    renderProvider()
    await flush()
    act(() => ctx.setNetworkChangeLoading(true))
    expect(ctx.networkChangeLoading).toBe(true)
    await act(() => ctx.changeNetwork(SEPOLIA))
    expect(ctx.networkChangeLoading).toBe(false)
    expect(h.walletSwitchChain).not.toHaveBeenCalled()

    await act(() => ctx.changeNetwork('0x1' as CHAIN_ID))
    await flush()
    expect(ctx.currentChainId).toBe(MAINNET)
    expect((ctx.provider as unknown as { url: string }).url).toBe(
      ChainInfo[MAINNET].rpcUrl
    )
  })

  it('asks MetaMask to switch chain', async () => {
    h.env.MAGIC_API_KEY = ''
    win.ethereum = makeEthereum()
    h.w3.listAccounts.mockResolvedValue(['0xMeta'])
    renderProvider()
    await waitFor(() => expect(ctx.providerType).toBe(SIGNER_TYPE.METAMASK))
    // The wallet reports the new chain once the switch succeeds
    h.walletSwitchChain.mockImplementation(async () => {
      h.w3.getNetwork.mockResolvedValue({ chainId: 1 })
    })
    await act(() => ctx.changeNetwork(MAINNET))
    await flush()
    expect(h.walletSwitchChain).toHaveBeenCalledWith(MAINNET)
    expect(ctx.currentChainId).toBe(MAINNET)
  })

  it('logs and resets loading when the MetaMask switch fails', async () => {
    h.env.MAGIC_API_KEY = ''
    win.ethereum = makeEthereum()
    h.w3.listAccounts.mockResolvedValue(['0xMeta'])
    renderProvider()
    await waitFor(() => expect(ctx.providerType).toBe(SIGNER_TYPE.METAMASK))
    h.walletSwitchChain.mockRejectedValue(new Error('rejected'))
    act(() => ctx.setNetworkChangeLoading(true))
    await act(() => ctx.changeNetwork(MAINNET))
    expect(errorSpy).toHaveBeenCalledWith(
      'Failed to change network:',
      expect.any(Error)
    )
    expect(ctx.networkChangeLoading).toBe(false)
    expect(ctx.currentChainId).toBe(SEPOLIA)
  })

  it('rebuilds the Magic instance and provider for the new chain', async () => {
    h.fetchMagicEthereumAddress.mockResolvedValue('0xMagic')
    renderProvider({ defaultProviderType: SIGNER_TYPE.MAGIC })
    await waitFor(() => expect(ctx.account).toBe('0xMagic'))
    const before = h.magicState.instances.length
    await act(() => ctx.changeNetwork(MAINNET))
    await flush()
    expect(ctx.currentChainId).toBe(MAINNET)
    const created = h.magicState.instances.slice(before)
    expect(created[0].opts.network.chainId).toBe(1)
    expect((ctx.provider as unknown as { network: unknown }).network).toEqual({
      chainId: 1,
      name: ChainInfo[MAINNET].name,
    })
  })
})

describe('reloadNetwork', () => {
  it('re-applies the chain reported by the provider', async () => {
    h.env.MAGIC_API_KEY = ''
    renderProvider()
    await flush()
    act(() => ctx.setNetworkChangeLoading(true))
    await act(() => ctx.reloadNetwork())
    expect(ctx.currentChainId).toBe(SEPOLIA)
    expect(ctx.networkChangeLoading).toBe(false)
  })
})

// ─── Upgrades ─────────────────────────────────────────────────────────────────

describe('upgradeToMetaMaskSigner', () => {
  it('connects, switches to the current chain and becomes METAMASK', async () => {
    h.env.MAGIC_API_KEY = ''
    win.ethereum = makeEthereum()
    renderProvider()
    await flush()
    h.w3.listAccounts.mockResolvedValue(['0xMeta'])
    h.w3.getAddress.mockResolvedValue('0xMeta')
    await act(() => ctx.upgradeToMetaMaskSigner())
    expect(h.w3.send).toHaveBeenCalledWith('eth_requestAccounts', [])
    expect(h.walletSwitchChain).toHaveBeenCalledWith(SEPOLIA)
    await waitFor(() => expect(ctx.account).toBe('0xMeta'))
    expect(ctx.providerType).toBe(SIGNER_TYPE.METAMASK)
  })

  it('switches to the default chain when the current one is unsupported', async () => {
    h.env.MAGIC_API_KEY = ''
    win.ethereum = makeEthereum()
    renderProvider({ networks: [ChainInfo[MAINNET]] })
    await flush()
    await act(() => ctx.upgradeToMetaMaskSigner())
    expect(h.walletSwitchChain).toHaveBeenCalledWith(SEPOLIA)
  })

  it('resets to NONE and rethrows when MetaMask is not installed', async () => {
    h.env.MAGIC_API_KEY = ''
    renderProvider()
    await flush()
    let caught: unknown
    await act(async () => {
      try {
        await ctx.upgradeToMetaMaskSigner()
      } catch (e) {
        caught = e
      }
    })
    expect((caught as Error).message).toBe(
      'Oops! Seems like MetaMask is not installed in your browser'
    )
    expect(errorSpy).toHaveBeenCalledWith(
      'initializeMetaMaskSigner',
      expect.any(Error)
    )
    expect(ctx.providerType).toBe(SIGNER_TYPE.NONE)
  })
})

describe('upgradeToMagicSigner', () => {
  it('logs in on the default chain when the current one is unsupported', async () => {
    renderProvider({ networks: [ChainInfo[MAINNET]] })
    await flush()
    expect(ctx.currentChainId).toBeUndefined()
    await act(() => ctx.upgradeToMagicSigner())
    expect(h.magicState.connectWithUI).toHaveBeenCalled()
    expect(ctx.providerType).toBe(SIGNER_TYPE.MAGIC)
    expect(ctx.currentChainId).toBe(SEPOLIA)
  })

  it('opens the Magic login UI when not logged in', async () => {
    renderProvider()
    await flush()
    h.fetchMagicEthereumAddress.mockResolvedValue('0xMagic')
    await act(() => ctx.upgradeToMagicSigner())
    expect(h.magicState.connectWithUI).toHaveBeenCalled()
    expect(ctx.providerType).toBe(SIGNER_TYPE.MAGIC)
    expect(ctx.account).toBe('0xMagic')
    expect(ctx.provider).toBeInstanceOf(h.FakeWeb3Provider)
  })

  it('skips the login UI when already logged in and tolerates no address', async () => {
    renderProvider()
    await flush()
    h.isMagicUserLoggedIn.mockResolvedValue(true)
    await act(() => ctx.upgradeToMagicSigner())
    expect(h.magicState.connectWithUI).not.toHaveBeenCalled()
    expect(ctx.providerType).toBe(SIGNER_TYPE.MAGIC)
    expect(ctx.account).toBeUndefined()
  })

  it('throws the missing-key error without MAGIC_API_KEY', async () => {
    h.env.MAGIC_API_KEY = ''
    renderProvider()
    await flush()
    await expect(ctx.upgradeToMagicSigner()).rejects.toThrow(
      'Magic is not configured'
    )
  })

  it('throws the missing-RPC error when the chain has no RPC URL', async () => {
    const local = ChainInfo[CHAIN_ID.local]
    const originalUrl = local.rpcUrl
    renderProvider({
      defaultChainId: CHAIN_ID.local,
      networks: [local],
    })
    await flush()
    try {
      ;(local as { rpcUrl?: string }).rpcUrl = undefined
      await expect(ctx.upgradeToMagicSigner()).rejects.toThrow(
        `No RPC URL for chain ${CHAIN_ID.local}`
      )
    } finally {
      local.rpcUrl = originalUrl
    }
  })

  it('creates a new Magic instance when the chain moved since the last one', async () => {
    win.ethereum = makeEthereum()
    h.w3.listAccounts.mockResolvedValue(['0xMeta'])
    h.w3.getNetwork.mockResolvedValue({ chainId: 1 })
    renderProvider()
    await waitFor(() => expect(ctx.currentChainId).toBe(MAINNET))
    // Magic was first created for the default chain during restore
    expect(h.magicState.instances[0].opts.network.chainId).toBe(Number(SEPOLIA))
    await act(() => ctx.upgradeToMagicSigner())
    const last = h.magicState.instances.at(-1)
    expect(last?.opts.network.chainId).toBe(1)
  })
})

// ─── disconnectWallet ─────────────────────────────────────────────────────────

describe('disconnectWallet', () => {
  it('revokes MetaMask permissions and returns to NONE', async () => {
    h.env.MAGIC_API_KEY = ''
    const eth = makeEthereum()
    win.ethereum = eth
    h.w3.listAccounts.mockResolvedValue(['0xMeta'])
    renderProvider()
    await waitFor(() => expect(ctx.providerType).toBe(SIGNER_TYPE.METAMASK))
    eth.request = vi.fn(async () => {
      h.w3.listAccounts.mockResolvedValue([])
    })
    await act(() => ctx.disconnectWallet())
    await flush()
    expect(eth.request).toHaveBeenCalledWith({
      method: 'wallet_revokePermissions',
      params: [{ eth_accounts: {} }],
    })
    expect(ctx.providerType).toBe(SIGNER_TYPE.NONE)
    expect(ctx.account).toBeUndefined()
  })

  it('logs a failed revoke and still disconnects', async () => {
    h.env.MAGIC_API_KEY = ''
    const eth = makeEthereum()
    win.ethereum = eth
    h.w3.listAccounts.mockResolvedValue(['0xMeta'])
    renderProvider()
    await waitFor(() => expect(ctx.providerType).toBe(SIGNER_TYPE.METAMASK))
    eth.request = vi.fn().mockRejectedValue(new Error('unsupported'))
    await act(() => ctx.disconnectWallet())
    expect(errorSpy).toHaveBeenCalledWith(
      'Error revoking wallet permissions:',
      expect.any(Error)
    )
    expect(ctx.providerType).toBe(SIGNER_TYPE.NONE)
  })

  it('skips the revoke when ethereum.request is gone', async () => {
    h.env.MAGIC_API_KEY = ''
    const eth = makeEthereum()
    win.ethereum = eth
    h.w3.listAccounts.mockResolvedValue(['0xMeta'])
    renderProvider()
    await waitFor(() => expect(ctx.providerType).toBe(SIGNER_TYPE.METAMASK))
    const request = eth.request
    eth.request = undefined
    await act(() => ctx.disconnectWallet(false))
    expect(request).not.toHaveBeenCalled()
    // disconnectOnly=false leaves the signer type alone
    expect(ctx.providerType).toBe(SIGNER_TYPE.METAMASK)
  })

  it('logs out of Magic and returns to NONE', async () => {
    h.fetchMagicEthereumAddress.mockResolvedValue('0xMagic')
    renderProvider({ defaultProviderType: SIGNER_TYPE.MAGIC })
    await waitFor(() => expect(ctx.account).toBe('0xMagic'))
    await act(() => ctx.disconnectWallet())
    expect(h.magicState.logout).toHaveBeenCalled()
    expect(ctx.providerType).toBe(SIGNER_TYPE.NONE)
    expect(ctx.account).toBeUndefined()
  })

  it('propagates a Magic logout failure without resetting state', async () => {
    h.fetchMagicEthereumAddress.mockResolvedValue('0xMagic')
    renderProvider({ defaultProviderType: SIGNER_TYPE.MAGIC })
    await waitFor(() => expect(ctx.account).toBe('0xMagic'))
    h.magicState.logout.mockRejectedValue(new Error('network'))
    let caught: unknown
    await act(async () => {
      try {
        await ctx.disconnectWallet()
      } catch (e) {
        caught = e
      }
    })
    expect((caught as Error).message).toBe('network')
    expect(ctx.providerType).toBe(SIGNER_TYPE.MAGIC)
    expect(ctx.account).toBe('0xMagic')
  })

  it('tolerates a Magic disconnect with no Magic instance', async () => {
    h.fetchMagicEthereumAddress.mockResolvedValue('0xMagic')
    renderProvider({ defaultProviderType: SIGNER_TYPE.MAGIC })
    await waitFor(() => expect(ctx.account).toBe('0xMagic'))
    // disconnectOnly=false drops the Magic instance but keeps MAGIC
    await act(() => ctx.disconnectWallet(false))
    expect(ctx.providerType).toBe(SIGNER_TYPE.MAGIC)
    expect(h.magicState.logout).toHaveBeenCalledTimes(1)
    await act(() => ctx.disconnectWallet())
    expect(h.magicState.logout).toHaveBeenCalledTimes(1)
    expect(ctx.providerType).toBe(SIGNER_TYPE.NONE)
  })
})

// ─── window.ethereum events ───────────────────────────────────────────────────

describe('window.ethereum listeners', () => {
  it('ignores wallet events unless connected through MetaMask', async () => {
    h.env.MAGIC_API_KEY = ''
    const eth = makeEthereum()
    win.ethereum = eth
    renderProvider()
    await flush()
    const providerBefore = ctx.provider
    await act(async () => {
      eth.handlers.accountsChanged()
      eth.handlers.chainChanged('0x1')
      eth.handlers.disconnect()
    })
    expect(ctx.currentChainId).toBe(SEPOLIA)
    expect(ctx.provider).toBe(providerBefore)
    expect(ctx.providerType).toBe(SIGNER_TYPE.NONE)
  })

  it('reacts to account, chain and disconnect events under MetaMask', async () => {
    h.env.MAGIC_API_KEY = ''
    const eth = makeEthereum()
    win.ethereum = eth
    h.w3.listAccounts.mockResolvedValue(['0xMeta'])
    renderProvider()
    await waitFor(() => expect(ctx.providerType).toBe(SIGNER_TYPE.METAMASK))

    const calls = h.w3.getNetwork.mock.calls.length
    await act(async () => {
      eth.handlers.accountsChanged()
    })
    expect(h.w3.getNetwork.mock.calls.length).toBeGreaterThan(calls)

    h.w3.getNetwork.mockResolvedValue({ chainId: 1 })
    await act(async () => {
      eth.handlers.chainChanged('0x1')
    })
    await flush()
    expect(ctx.currentChainId).toBe(MAINNET)

    // A revoked wallet no longer lists accounts
    h.w3.listAccounts.mockResolvedValue([])

    await act(async () => {
      eth.handlers.disconnect()
    })
    await waitFor(() => expect(ctx.providerType).toBe(SIGNER_TYPE.NONE))
    expect(eth.request).toHaveBeenCalledWith(
      expect.objectContaining({ method: 'wallet_revokePermissions' })
    )
  })

  it('removes its listeners on unmount', async () => {
    h.env.MAGIC_API_KEY = ''
    const eth = makeEthereum()
    win.ethereum = eth
    const { unmount } = renderProvider()
    await flush()
    unmount()
    expect(eth.removeListener).toHaveBeenCalledWith(
      'accountsChanged',
      expect.any(Function)
    )
    expect(eth.removeListener).toHaveBeenCalledWith(
      'chainChanged',
      expect.any(Function)
    )
    expect(eth.removeListener).toHaveBeenCalledWith(
      'disconnect',
      expect.any(Function)
    )
  })

  it('skips cleanup when window.ethereum disappeared', async () => {
    h.env.MAGIC_API_KEY = ''
    const eth = makeEthereum()
    win.ethereum = eth
    const { unmount } = renderProvider()
    await flush()
    delete win.ethereum
    unmount()
    expect(eth.removeListener).not.toHaveBeenCalled()
  })
})
