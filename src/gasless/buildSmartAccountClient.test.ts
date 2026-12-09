import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mocks = vi.hoisted(() => ({
  createPublicClient: vi.fn(),
  createWalletClient: vi.fn(),
  custom: vi.fn(),
  http: vi.fn(),
  createPimlicoClient: vi.fn(),
  createSmartAccountClient: vi.fn(),
  to7702SimpleSmartAccount: vi.fn(),
}))

vi.mock('viem', () => ({
  createPublicClient: mocks.createPublicClient,
  createWalletClient: mocks.createWalletClient,
  custom: mocks.custom,
  http: mocks.http,
}))
vi.mock('viem/chains', () => ({
  sepolia: { id: 11155111, name: 'Sepolia' },
  polygonAmoy: { id: 80002, name: 'Polygon Amoy' },
}))
vi.mock('viem/account-abstraction', () => ({
  entryPoint08Address: '0xentrypoint08',
}))
vi.mock('permissionless/clients/pimlico', () => ({
  createPimlicoClient: mocks.createPimlicoClient,
}))
vi.mock('permissionless', () => ({
  createSmartAccountClient: mocks.createSmartAccountClient,
}))
vi.mock('permissionless/accounts', () => ({
  to7702SimpleSmartAccount: mocks.to7702SimpleSmartAccount,
}))

import { buildSmartAccountClient } from './buildSmartAccountClient'

const USER = '0x1111111111111111111111111111111111111111' as const
const PAYMASTER = '0x2222222222222222222222222222222222222222' as const
const RPC = 'https://rpc.example'
const API_KEY = 'pim-key'

const publicClient = { kind: 'public' }
const walletClient = { kind: 'wallet' }
const account = { kind: 'account' }
const smartAccountClient = { kind: 'smart' }
const getUserOperationGasPrice = vi.fn()
const ethereum = { request: vi.fn() }

// The config object handed to createSmartAccountClient.
const smartAccountConfig = () => mocks.createSmartAccountClient.mock.calls[0][0]

describe('buildSmartAccountClient', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.http.mockImplementation((url: string) => ({ http: url }))
    mocks.custom.mockImplementation((provider: unknown) => ({
      custom: provider,
    }))
    mocks.createPublicClient.mockReturnValue(publicClient)
    mocks.createWalletClient.mockReturnValue(walletClient)
    mocks.createPimlicoClient.mockReturnValue({ getUserOperationGasPrice })
    mocks.to7702SimpleSmartAccount.mockResolvedValue(account)
    mocks.createSmartAccountClient.mockReturnValue(smartAccountClient)
    ;(window as unknown as { ethereum: unknown }).ethereum = ethereum
  })

  afterEach(() => {
    delete (window as unknown as { ethereum?: unknown }).ethereum
  })

  it('rejects an unsupported chain before creating any client', async () => {
    await expect(
      buildSmartAccountClient(USER, PAYMASTER, 1, RPC, API_KEY)
    ).rejects.toThrow('Unsupported chainId for gasless operations: 1')

    expect(mocks.createPublicClient).not.toHaveBeenCalled()
    expect(mocks.createSmartAccountClient).not.toHaveBeenCalled()
  })

  it.each([
    [11155111, 'Sepolia'],
    [80002, 'Polygon Amoy'],
  ])('wires the clients for chain %i (%s)', async (chainId, chainName) => {
    const result = await buildSmartAccountClient(
      USER,
      PAYMASTER,
      chainId,
      RPC,
      API_KEY
    )
    const pimlicoUrl = `https://api.pimlico.io/v2/${chainId}/rpc?apikey=${API_KEY}`

    expect(result).toEqual({ smartAccountClient, publicClient })

    const [publicArgs] = mocks.createPublicClient.mock.calls[0]
    expect(publicArgs.chain.name).toBe(chainName)
    expect(publicArgs.transport).toEqual({ http: RPC })

    expect(mocks.createWalletClient).toHaveBeenCalledWith({
      account: USER,
      chain: publicArgs.chain,
      transport: { custom: ethereum },
    })

    expect(mocks.createPimlicoClient).toHaveBeenCalledWith({
      transport: { http: pimlicoUrl },
      entryPoint: { address: '0xentrypoint08', version: '0.8' },
    })

    expect(mocks.to7702SimpleSmartAccount).toHaveBeenCalledWith({
      client: publicClient,
      owner: walletClient,
    })

    const config = smartAccountConfig()
    expect(config.account).toBe(account)
    expect(config.chain).toBe(publicArgs.chain)
    expect(config.client).toBe(publicClient)
    expect(config.bundlerTransport).toEqual({ http: pimlicoUrl })
  })

  it('returns static paymaster stub data for the given paymaster', async () => {
    await buildSmartAccountClient(USER, PAYMASTER, 11155111, RPC, API_KEY)

    await expect(
      smartAccountConfig().paymaster.getPaymasterStubData()
    ).resolves.toEqual({
      paymaster: PAYMASTER,
      paymasterData: '0x',
      paymasterVerificationGasLimit: 300_000n,
      paymasterPostOpGasLimit: 150_000n,
      isFinal: false,
    })
  })

  it('returns static paymaster data for the given paymaster', async () => {
    await buildSmartAccountClient(USER, PAYMASTER, 11155111, RPC, API_KEY)

    await expect(
      smartAccountConfig().paymaster.getPaymasterData()
    ).resolves.toEqual({
      paymaster: PAYMASTER,
      paymasterData: '0x',
      paymasterVerificationGasLimit: 300_000n,
      paymasterPostOpGasLimit: 150_000n,
    })
  })

  it("estimates fees from Pimlico's fast gas price", async () => {
    getUserOperationGasPrice.mockResolvedValue({
      slow: { maxFeePerGas: 1n, maxPriorityFeePerGas: 1n },
      fast: { maxFeePerGas: 30n, maxPriorityFeePerGas: 2n },
    })
    await buildSmartAccountClient(USER, PAYMASTER, 11155111, RPC, API_KEY)

    await expect(
      smartAccountConfig().userOperation.estimateFeesPerGas()
    ).resolves.toEqual({ maxFeePerGas: 30n, maxPriorityFeePerGas: 2n })
  })

  it('propagates a failure to build the smart account', async () => {
    mocks.to7702SimpleSmartAccount.mockRejectedValue(new Error('no 7702'))

    await expect(
      buildSmartAccountClient(USER, PAYMASTER, 11155111, RPC, API_KEY)
    ).rejects.toThrow('no 7702')
    expect(mocks.createSmartAccountClient).not.toHaveBeenCalled()
  })
})
