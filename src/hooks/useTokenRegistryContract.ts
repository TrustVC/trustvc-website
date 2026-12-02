import { v5Contracts, v4Contracts } from '@trustvc/trustvc'
import { providers, Signer } from 'ethers'
import { useEffect, useState } from 'react'
import { TradeTrustToken } from '../types'
import { useTokenRegistryVersion } from './useTokenRegistryVersion'
import { useIsObligation } from './useIsObligation'
import { TokenRegistryVersions } from '../constants'

const { TradeTrustToken__factory, TrustVCToken__factory } = v5Contracts
const { TradeTrustToken__factory: TradeTrustToken__factoryV4 } = v4Contracts

// BoE uses the obligation registry; classic ETR picks the V4 or V5 token registry.
const connectTokenRegistry = (
  address: string,
  provider: providers.Provider | Signer,
  isObligation: boolean,
  tokenRegistryVersion: unknown
) => {
  if (isObligation) {
    return TrustVCToken__factory.connect(address, provider as any)
  }
  if (tokenRegistryVersion === TokenRegistryVersions.V4) {
    return TradeTrustToken__factoryV4.connect(address, provider)
  }
  return TradeTrustToken__factory.connect(address, provider)
}

export const useTokenRegistryContract = (
  address?: string,
  provider?: providers.Provider | Signer
): {
  tokenRegistry?: TradeTrustToken
} => {
  const [tokenRegistry, setTokenRegistry] = useState<TradeTrustToken>()
  const tokenRegistryVersion = useTokenRegistryVersion()
  const isObligation = useIsObligation()

  useEffect(() => {
    if (!address || !provider || !tokenRegistryVersion) return

    const instance = connectTokenRegistry(
      address,
      provider,
      isObligation,
      tokenRegistryVersion
    )
    setTokenRegistry(instance as TradeTrustToken)
    return () => {
      setTokenRegistry(undefined)
    }
  }, [address, provider, tokenRegistryVersion, isObligation])

  return { tokenRegistry }
}
