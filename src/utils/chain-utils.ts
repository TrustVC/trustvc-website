// import { UnsupportedNetworkError } from '../errors'
import { ChainInfo } from './chain-info'
import {
  MAIN_NETWORKS,
  TEST_NETWORKS,
  IS_TESTNET,
} from '../configs/chain-config'
import { CHAIN_ID, chainInfo, encrypt } from '@trustvc/trustvc'

/**
 * Gets the ChainInfoObject of a supported chain ID.
 * Throws UnsupportedNetworkError if chain ID is not supported.
 * @param chainId Chain ID of network
 */
/** Anything a chain id arrives as: the enum, a number, or a numeric/hex string. */
export type ChainIdInput = CHAIN_ID | number | string

/** Normalize ethers/MetaMask chain ids (number | hex | string) to SDK CHAIN_ID strings. */
export const toChainId = (chainId: ChainIdInput): CHAIN_ID => {
  if (typeof chainId === 'string' && chainId.startsWith('0x')) {
    return String(Number.parseInt(chainId, 16)) as CHAIN_ID
  }
  return String(chainId) as CHAIN_ID
}

export const getChainInfo = (chainId: ChainIdInput): chainInfo => {
  const res = ChainInfo[toChainId(chainId)]
  // if (!res) throw new UnsupportedNetworkError(chainId)
  return res
}

/**
 * Helper function to get chain info from network name.
 * @param networkName Network name used by ethers standard providers and in OA
 */
export const getChainInfoFromNetworkName = (networkName: string): chainInfo => {
  const res = Object.keys(ChainInfo)
    .map(chainId => ChainInfo[chainId as CHAIN_ID])
    .find(chainInfo => chainInfo.name === networkName)
  // if (!res) throw new UnsupportedNetworkError(networkName)
  if (!res) {
    throw new Error('Network not supported')
  }
  return res
}

export const getSupportedChainIds = (): CHAIN_ID[] => {
  const networks = IS_TESTNET ? [...TEST_NETWORKS] : [...MAIN_NETWORKS]
  return networks
}

export const getUnsupportedChainIds = (): CHAIN_ID[] => {
  const allNetworks = new Set([
    ...MAIN_NETWORKS,
    ...TEST_NETWORKS,
    CHAIN_ID.local,
  ])
  const supported = new Set(getSupportedChainIds())
  return Array.from(allNetworks).filter(id => !supported.has(id))
}

/**
 * Returns an array of supported chain info based on the environment type.
 * Will include local chain if site is running under test or localhost environment.
 */
export const getSupportedChainInfo = (): chainInfo[] => {
  const networks = getSupportedChainIds()
  return networks.map(chainId => getChainInfo(chainId))
}

/**
 * Switches the network in user's wallet if installed.
 * @param chainId Chain ID of target network
 */
export const walletSwitchChain = async (
  chainId: ChainIdInput
): Promise<void> => {
  const normalized = toChainId(chainId)
  const { ethereum } = window
  if (!ethereum?.request) return
  try {
    await ethereum.request({ method: 'eth_requestAccounts' })
    await ethereum.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: `0x${(+normalized).toString(16)}` }],
    })
  } catch (e: any) {
    if (e.code === -32601) {
      // Possibly on localhost which doesn't support the call
      return console.error(e)
    }
    if (e.code === 4902) {
      return await walletAddChain(normalized)
    }
    throw e
  }
}

/**
 * Adds network to user's wallet.
 * Networks with no RPC URL provided will not be added, particularly the default chains that already comes with Metamask.
 * @param chainId Chain ID of target network
 */
export const walletAddChain = async (chainId: ChainIdInput): Promise<void> => {
  const normalized = toChainId(chainId)
  const { ethereum } = window
  if (!ethereum?.request) return

  const chainInfo = ChainInfo[normalized]
  if (!chainInfo) return

  const rpcUrl = chainInfo.rpcUrl
  if (!rpcUrl) return

  try {
    await ethereum.request({
      method: 'wallet_addEthereumChain',
      params: [
        {
          chainId: `0x${(+normalized).toString(16)}`,
          chainName: chainInfo.label,
          nativeCurrency: chainInfo.nativeCurrency,
          blockExplorerUrls: [chainInfo.explorerUrl],
          rpcUrls: [rpcUrl],
        },
      ],
    })
  } catch (e) {
    console.error(`Network ${normalized} could not be added.`, e)
    throw e
  }
}

/**
 * encrypts the given remark with id using trustvc encryption
 * @param remark Rejection Remark
 * @param keyId Key ID
 * @returns Encrypted remark in hex format
 */
export const encryptRemark = (remark: string, keyId?: string): string => {
  return encrypt(remark, keyId ?? '')
}

export const isSupportedNetwork = (
  chainId: ChainIdInput,
  networks?: chainInfo[]
) => {
  return (networks ?? getSupportedChainInfo()).some(
    chainInfoObj => chainInfoObj.id.toString() === chainId.toString()
  )
}
