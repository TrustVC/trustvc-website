import { CHAIN_ID, chainInfo } from '@trustvc/trustvc'
import { ethers, providers } from 'ethers'
import { Magic } from 'magic-sdk'
import React, {
  createContext,
  FunctionComponent,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react'
import { NETWORK_NAME } from '../../../configs/chain-config'
import { ChainInfo } from '../../../utils/chain-info'
// import { UnsupportedNetworkError } from '../errors'
import {
  getChainInfo,
  getChainInfoFromNetworkName,
  isSupportedNetwork,
  toChainId,
  walletSwitchChain,
} from '../../../utils/chain-utils'
import { getRpcUrl } from '../../../utils/helper'
import {
  MAGIC_WALLET_ERRORS,
  fetchMagicEthereumAddress,
  isMagicUserLoggedIn,
  preloadMagicSdk,
} from '../../../utils/magicWallet'
import { MAGIC_API_KEY } from '../../../configs/env-config'
export enum SIGNER_TYPE {
  IDENTITY = 'Identity', // Internal RPC to query only.
  METAMASK = 'Metamask',
  MAGIC = 'Magic',
  NONE = 'None',
}

const createProvider = (chainId: CHAIN_ID) => {
  // First try to get RPC URL from env (VITE_RPC_URL_*), then fall back to chain defaults
  const url = getRpcUrl(String(chainId)) ?? ChainInfo[chainId]?.rpcUrl

  if (!url) {
    throw new Error(`No RPC URL configured for chain ${chainId}`)
  }

  return new providers.JsonRpcProvider(url)
}

// Utility function for use in non-react components that cannot get through hooks
let currentProvider: providers.Provider | undefined

export const getCurrentProvider = (): providers.Provider | undefined => {
  if (!currentProvider) {
    try {
      currentProvider = createProvider(
        getChainInfoFromNetworkName(NETWORK_NAME).id
      )
    } catch (e) {
      console.error('Invalid NETWORK_NAME; provider init failed', e)
      currentProvider = undefined
    }
  }
  return currentProvider
}

// A Magic session may expose no accounts until eth_requestAccounts is sent.
const listWalletAccounts = async (
  provider: providers.Web3Provider,
  isMagic: boolean
): Promise<string[]> => {
  const accounts = await provider.listAccounts()
  if (accounts.length > 0 || !isMagic) return accounts
  try {
    await provider.send('eth_requestAccounts', [])
    return await provider.listAccounts()
  } catch {
    /* Magic may still resolve address via getInfo in initializeMagicSigner */
    return accounts
  }
}

// The connected address and what to use as providerOrSigner, or undefined when
// the wallet has no account. magicRef is read only after the account lookup.
const resolveWalletAccount = async (
  provider: providers.Web3Provider,
  isMagic: boolean,
  magicRef: React.MutableRefObject<Magic | null>
): Promise<
  { address: string; signer: providers.Provider | ethers.Signer } | undefined
> => {
  const accounts = await listWalletAccounts(provider, isMagic)
  if (accounts.length > 0) {
    await provider.send('eth_requestAccounts', [])
    const signer = provider.getSigner()
    return { address: await signer.getAddress(), signer }
  }
  if (!isMagic || !magicRef.current) return undefined
  const magicAddr = await fetchMagicEthereumAddress(magicRef.current)
  return magicAddr ? { address: magicAddr, signer: provider } : undefined
}

export interface ProviderContextProps {
  providerType: SIGNER_TYPE
  upgradeToMetaMaskSigner: () => Promise<void>
  upgradeToMagicSigner: () => Promise<void>
  changeNetwork: (chainId: CHAIN_ID) => void
  reloadNetwork: () => Promise<void>
  supportedChainInfoObjects: chainInfo[]
  currentChainId: CHAIN_ID | undefined
  provider: providers.Provider | undefined
  providerOrSigner: providers.Provider | ethers.Signer | undefined
  account: string | undefined
  networkChangeLoading: boolean
  setNetworkChangeLoading: (loading: boolean) => void
  disconnectWallet: (disconnectOnly?: boolean) => Promise<void>
}

export const ProviderContext = createContext<ProviderContextProps>({
  providerType: SIGNER_TYPE.NONE,
  upgradeToMetaMaskSigner: async () => {},
  changeNetwork: async (_chainId: CHAIN_ID) => {},
  upgradeToMagicSigner: async () => {},
  reloadNetwork: async () => {},
  supportedChainInfoObjects: [],
  currentChainId: undefined,
  provider: undefined,
  providerOrSigner: undefined,
  account: undefined,
  networkChangeLoading: false,
  setNetworkChangeLoading: () => {},
  disconnectWallet: () => Promise.resolve(),
})

interface Ethereum extends providers.ExternalProvider, providers.BaseProvider {
  enable: () => void
}

declare global {
  interface Window {
    ethereum: Ethereum
    web3: {
      currentProvider: providers.ExternalProvider
    }
  }
}

interface ProviderContextProviderProps {
  children: React.ReactNode
  networks: chainInfo[]
  defaultChainId: CHAIN_ID
  defaultProviderType?: SIGNER_TYPE
}

export const ProviderContextProvider: FunctionComponent<
  ProviderContextProviderProps
> = ({
  children,
  networks: supportedChainInfoObjects,
  defaultChainId,
  defaultProviderType = SIGNER_TYPE.NONE,
}) => {
  const defaultProvider = useRef(createProvider(defaultChainId))
  const magicRef = useRef<Magic | null>(null)
  const magicChainIdRef = useRef<CHAIN_ID | null>(null)

  const [providerType, setProviderType] =
    useState<SIGNER_TYPE>(defaultProviderType)
  const [currentChainId, setCurrentChainId] = useState<CHAIN_ID | undefined>(
    isSupportedNetwork(defaultChainId, supportedChainInfoObjects)
      ? defaultChainId
      : undefined
  )
  const [account, setAccount] = useState<string | undefined>()
  const [providerOrSigner, setProviderOrSigner] = useState<
    providers.Provider | ethers.Signer | undefined
  >(defaultProvider.current)
  const [provider, setProvider] = useState<providers.Provider | undefined>(
    defaultProvider.current
  )

  const [networkChangeLoading, setNetworkChangeLoading] =
    useState<boolean>(false)

  const getOrCreateMagic = useCallback((chainId: CHAIN_ID): Magic | null => {
    if (!MAGIC_API_KEY) return null
    const rpcUrl =
      getRpcUrl(String(chainId)) ?? ChainInfo[chainId]?.rpcUrl ?? null
    if (!rpcUrl) return null
    if (magicRef.current && magicChainIdRef.current !== chainId) {
      magicRef.current = null
      magicChainIdRef.current = null
    }
    if (!magicRef.current) {
      magicRef.current = new Magic(MAGIC_API_KEY, {
        network: { rpcUrl, chainId: Number(chainId) },
      })
      magicChainIdRef.current = chainId
    }
    return magicRef.current
  }, [])
  const changeNetwork = async (chainId: CHAIN_ID) => {
    const normalized = toChainId(chainId)
    try {
      if (providerType === SIGNER_TYPE.METAMASK) {
        await walletSwitchChain(normalized)
      }
      if (providerType === SIGNER_TYPE.MAGIC) {
        magicRef.current = null
        magicChainIdRef.current = null
        // Refresh Web3Provider immediately — effects still see stale `currentChainId` until setState flushes.
        await updateProvider(SIGNER_TYPE.MAGIC, normalized)
      }
      setCurrentChainId(normalized)

      // Escape same network switch, loading error
      if (String(currentChainId) === String(normalized)) {
        setNetworkChangeLoading(false)
      }
    } catch (error) {
      console.error('Failed to change network:', error)
      setNetworkChangeLoading(false)
    }
  }

  const getMetaMaskWallet = async (
    throwError: boolean = true
  ): Promise<providers.Web3Provider | undefined> => {
    const { ethereum, web3 } = window
    const injectedWeb3 = ethereum || (web3 && web3.currentProvider)
    if (!injectedWeb3) {
      if (!throwError) return
      throw new Error(
        'Oops! Seems like MetaMask is not installed in your browser'
      )
    }
    return new ethers.providers.Web3Provider(injectedWeb3, 'any')
  }

  const updateProvider = useCallback(
    async (
      _providerType: SIGNER_TYPE = providerType,
      chainIdOverride?: CHAIN_ID
    ) => {
      let newProvider: providers.Provider | undefined = undefined

      if (_providerType === SIGNER_TYPE.METAMASK) {
        const { ethereum, web3 } = window
        const metamaskExtensionNotFound =
          typeof ethereum === 'undefined' && typeof web3 === 'undefined'
        if (metamaskExtensionNotFound || !ethereum?.request) {
          console.warn('MetaMask extension not found')
        } else {
          const injectedWeb3 = ethereum || (web3 && web3.currentProvider)

          newProvider = new ethers.providers.Web3Provider(injectedWeb3, 'any')
          const network = await newProvider.getNetwork()
          const walletChainId = toChainId(network.chainId)
          if (!isSupportedNetwork(walletChainId, supportedChainInfoObjects)) {
            console.warn('User wallet is connected to an unsupported network')
            setCurrentChainId(undefined)
            return
          } else {
            setProvider(newProvider)
            setCurrentChainId(walletChainId)
            return newProvider
          }
        }
      }
      const magicChainId = (chainIdOverride ??
        currentChainId ??
        defaultChainId) as CHAIN_ID
      const magic = getOrCreateMagic(magicChainId)
      if (_providerType === SIGNER_TYPE.MAGIC && magic?.rpcProvider) {
        const chainMeta = getChainInfo(magicChainId)
        // Tell ethers the chain so it does not rely on eth_chainId from a flaky RPC (avoids NETWORK_ERROR / noNetwork).
        newProvider = new ethers.providers.Web3Provider(
          magic.rpcProvider as unknown as providers.ExternalProvider,
          { chainId: Number(magicChainId), name: chainMeta.name }
        )
        setProvider(newProvider)
        setCurrentChainId(magicChainId)
        return newProvider
      }
      // fallback to internal default rpcUrl
      const fallbackChainId = (chainIdOverride ??
        currentChainId ??
        defaultChainId) as CHAIN_ID
      newProvider = createProvider(fallbackChainId)
      setProvider(newProvider)
      // Do not force IDENTITY / clear account while still NONE — that blocked Magic
      // session restore on load. Identity is only for explicit disconnect or failed
      // wallet paths where _providerType !== NONE.
      if (_providerType !== SIGNER_TYPE.NONE) {
        setProviderType(SIGNER_TYPE.IDENTITY)
        setAccount(undefined)
      }
      return newProvider
    },

    [
      currentChainId,
      defaultChainId,
      providerType,
      supportedChainInfoObjects,
      getOrCreateMagic,
    ]
  )

  const updateProviderRef = useRef(updateProvider)
  updateProviderRef.current = updateProvider

  const updateSigner = useCallback(async () => {
    if (!provider) return

    try {
      const wallet =
        provider instanceof ethers.providers.Web3Provider
          ? await resolveWalletAccount(
              provider,
              providerType === SIGNER_TYPE.MAGIC,
              magicRef
            )
          : undefined
      if (wallet) {
        setAccount(wallet.address)
        setProviderOrSigner(wallet.signer)
        setNetworkChangeLoading(false)
        return
      }
      setAccount(undefined)
      setProviderOrSigner(provider)
    } catch (e) {
      setAccount(undefined)
      console.log(e)
      setProviderOrSigner(createProvider(currentChainId ?? defaultChainId))
    }
    setNetworkChangeLoading(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider, providerType])

  const initializeMetaMaskSigner = async () => {
    try {
      const newProvider: ethers.providers.Web3Provider =
        (await getMetaMaskWallet())!
      // Request to connect to MetaMask
      await newProvider.send('eth_requestAccounts', [])
      const chainInfo = getChainInfo(currentChainId ?? defaultChainId)
      await walletSwitchChain(chainInfo.id)

      setProviderType(SIGNER_TYPE.METAMASK)
    } catch (error: any) {
      console.error('initializeMetaMaskSigner', error)
      setProviderType(SIGNER_TYPE.NONE)
      throw error // Re-throw the error to be handled by the caller
    }
  }

  const initializeMagicSigner = async () => {
    const chainId = (currentChainId || defaultChainId) as CHAIN_ID
    const magic = getOrCreateMagic(chainId)
    if (!magic) {
      if (!MAGIC_API_KEY) {
        throw new Error(MAGIC_WALLET_ERRORS.missingApiKey)
      }
      throw new Error(MAGIC_WALLET_ERRORS.missingRpc(chainId))
    }
    const alreadyLoggedIn = await isMagicUserLoggedIn(magic)
    if (!alreadyLoggedIn) {
      await magic.wallet.connectWithUI()
    }
    const magicAddress = await fetchMagicEthereumAddress(magic)
    if (magicAddress) {
      setAccount(magicAddress)
    }
    setProviderType(SIGNER_TYPE.MAGIC)
  }

  const upgradeToMagicSigner = async () => {
    await disconnectWallet(false)
    await initializeMagicSigner()
    await updateProvider(SIGNER_TYPE.MAGIC)
  }

  const upgradeToMetaMaskSigner = async () => {
    // if (providerType === SIGNER_TYPE.METAMASK) return;
    await disconnectWallet(false)
    return initializeMetaMaskSigner()
  }

  const reloadNetwork = async () => {
    // if (!provider) throw new UnsupportedNetworkError()
    if (!provider) return

    const chainId = toChainId((await provider.getNetwork()).chainId)
    await changeNetwork(chainId)
  }

  const disconnectWallet = async (disconnectOnly: boolean = true) => {
    if (providerType === SIGNER_TYPE.METAMASK) {
      if (window?.ethereum?.request) {
        try {
          // Experimental functions: https://github.com/MetaMask/metamask-improvement-proposals/blob/main/MIPs/mip-2.md
          await window.ethereum.request({
            method: 'wallet_revokePermissions',
            params: [{ eth_accounts: {} }],
          })
        } catch (error) {
          console.error('Error revoking wallet permissions:', error)
        }
      }
    }
    if (providerType === SIGNER_TYPE.MAGIC) {
      try {
        await magicRef.current?.user.logout()
      } finally {
        magicRef.current = null
        magicChainIdRef.current = null
      }
    }

    if (disconnectOnly) {
      // After wallet disconnected, provider will become internal default provider
      setProviderType(SIGNER_TYPE.NONE)
      setAccount(undefined)
    }
  }

  useEffect(() => {
    updateProvider()
  }, [updateProvider])

  useEffect(() => {
    updateSigner()
  }, [updateSigner])

  useEffect(() => {
    currentProvider = provider
  }, [provider])

  useEffect(() => {
    if (!window.ethereum) return

    const handleAccountsChanged = () => {
      if (providerType !== SIGNER_TYPE.METAMASK) return
      updateProvider(SIGNER_TYPE.METAMASK)
    }

    const handleChainChanged = (chainIdHex: string) => {
      if (providerType !== SIGNER_TYPE.METAMASK) return
      setCurrentChainId(toChainId(chainIdHex))
    }

    const handleDisconnect = () => {
      if (providerType !== SIGNER_TYPE.METAMASK) return
      void disconnectWallet(true)
    }

    window.ethereum
      .on('accountsChanged', handleAccountsChanged)
      .on('chainChanged', handleChainChanged)
      .on('disconnect', handleDisconnect)

    return () => {
      if (!window.ethereum) return
      window.ethereum
        .removeListener('accountsChanged', handleAccountsChanged)
        .removeListener('chainChanged', handleChainChanged)
        .removeListener('disconnect', handleDisconnect)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [providerType, updateProvider, currentChainId])

  /**
   * Restore Magic (iframe session) or MetaMask (authorized accounts) on load.
   * Uses the same RPC as the rest of the app (`getRpcUrl`) so the Magic instance
   * matches env-based RPCs. Preloads Magic before isLoggedIn so session restores reliably.
   * Do not use a "ran once" ref set before async work — that breaks React Strict Mode
   * and skips restore on the real mount.
   */
  useEffect(() => {
    let cancelled = false
    // true when run should stop: cancelled, or the Magic session was restored.
    // false falls through to MetaMask (not logged in, or any Magic error).
    const restoreMagic = async (magic: Magic): Promise<boolean> => {
      try {
        await preloadMagicSdk(magic)
        if (cancelled) return true
        const loggedIn = await isMagicUserLoggedIn(magic)
        if (cancelled) return true
        if (!loggedIn) return false
        const addr = await fetchMagicEthereumAddress(magic)
        if (cancelled) return true
        setProviderType(SIGNER_TYPE.MAGIC)
        if (addr) setAccount(addr)
        await updateProviderRef.current(SIGNER_TYPE.MAGIC)
        return true
      } catch {
        /* ignore */
        return false
      }
    }

    const run = async () => {
      const magic = getOrCreateMagic(defaultChainId as CHAIN_ID)
      if (magic && (await restoreMagic(magic))) return

      const metamask = await getMetaMaskWallet(false)
      if (cancelled || !metamask) return
      const accounts = await metamask.listAccounts()
      if (accounts.length > 0) {
        setProviderType(SIGNER_TYPE.METAMASK)
        await updateProviderRef.current(SIGNER_TYPE.METAMASK)
      }
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [defaultChainId, getOrCreateMagic])

  useEffect(() => {
    if (providerType !== SIGNER_TYPE.MAGIC || account) return
    let cancelled = false
    const fetchAccount = async () => {
      const magic = getOrCreateMagic(
        (currentChainId || defaultChainId) as CHAIN_ID
      )
      if (!magic) return
      const magicAddress = await fetchMagicEthereumAddress(magic)
      if (!cancelled && magicAddress) {
        setAccount(magicAddress)
      }
    }
    void fetchAccount()
    return () => {
      cancelled = true
    }
  }, [providerType, account, currentChainId, defaultChainId, getOrCreateMagic])

  return (
    <ProviderContext.Provider
      value={{
        providerType,
        upgradeToMetaMaskSigner,
        upgradeToMagicSigner,
        changeNetwork,
        reloadNetwork,
        supportedChainInfoObjects,
        currentChainId,
        provider,
        providerOrSigner,
        account,
        networkChangeLoading,
        setNetworkChangeLoading,
        disconnectWallet,
      }}
    >
      {children}
    </ProviderContext.Provider>
  )
}

export const useProviderContext = (): ProviderContextProps =>
  useContext<ProviderContextProps>(ProviderContext)
