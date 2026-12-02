/* eslint-disable react-refresh/only-export-components */
// Types are now defined inline in the interface
import React, {
  createContext,
  FunctionComponent,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import {
  ContractFunctionState,
  useContractFunctionHook,
} from '../../../../hooks/useContractFunctionHook'
import {
  useGaslessTransferHolder,
  useGaslessTransferBeneficiary,
  useGaslessTransferOwners,
  useGaslessNominate,
  useGaslessRejectTransferHolder,
  useGaslessRejectTransferBeneficiary,
  useGaslessRejectTransferOwners,
  useGaslessReturnToIssuer,
  useGaslessAcceptReturned,
  useGaslessRejectReturned,
} from '../../../../gasless'
import { useProviderContext } from '../providerContext'
import { useTokenRegistryContract } from '../../../../hooks/useTokenRegistryContract'
import { useTitleEscrowContract } from '../../../../hooks/useTitleEscrowContract'
import { BurnAddress, ChainInfo } from '../../../../utils/chain-info'
import { useTokenRegistryVersion } from '../../../../hooks/useTokenRegistryVersion'
import { useIsObligation } from '../../../../hooks/useIsObligation'
import { providers } from 'ethers'
import { CHAIN_ID } from '@trustvc/trustvc'
import { getRpcUrl } from '../../../../utils/helper'
import { getChainInfo, toChainId } from '../../../../utils/chain-utils'

interface ITokenInformationContext {
  tokenRegistryAddress?: string
  tokenId?: string
  titleEscrowAddress?: string
  beneficiary?: string
  holder?: string
  prevBeneficiary?: string
  prevHolder?: string
  remark?: string
  documentOwner?: string
  approvedBeneficiary?: string
  changeHolder: (...args: any[]) => Promise<any>
  changeHolderState: ContractFunctionState
  returnToIssuer: (...args: any[]) => Promise<any>
  returnToIssuerState: ContractFunctionState
  endorseBeneficiary: (...args: any[]) => Promise<any>
  endorseBeneficiaryState: ContractFunctionState
  nominate: (...args: any[]) => Promise<any>
  nominateState: ContractFunctionState
  transferOwners: (...args: any[]) => Promise<any>
  transferOwnerHoldersState: ContractFunctionState
  rejectTransferOwner: (...args: any[]) => Promise<any>
  rejectTransferOwnerState: ContractFunctionState
  rejectTransferHolder: (...args: any[]) => Promise<any>
  rejectTransferHolderState: ContractFunctionState
  rejectTransferOwnerHolder: (...args: any[]) => Promise<any>
  rejectTransferOwnerHolderError?: Error
  rejectTransferOwnerHolderErrorMessage?: string
  rejectTransferOwnerHolderState: ContractFunctionState
  initialize: (
    tokenRegistryAddress: string,
    tokenId: string,
    chainId?: string
  ) => void
  isReturnedToIssuer: boolean
  isTokenBurnt: boolean
  isTitleEscrow?: boolean
  resetStates: () => void
  destroyToken: (...args: any[]) => Promise<any>
  destroyTokenState: ContractFunctionState
  restoreToken: (...args: any[]) => Promise<any>
  restoreTokenState: ContractFunctionState
  resetProviders: () => void
  errorMessage?: string
  /** BoE document status (Issued/Accepted/Rejected/Discharged). Undefined for classic ETR. */
  obligationStatus?: number
  acceptObligation: (...args: any[]) => Promise<any>
  acceptObligationState: ContractFunctionState
  rejectObligation: (...args: any[]) => Promise<any>
  rejectObligationState: ContractFunctionState
  dischargeObligation: (...args: any[]) => Promise<any>
  dischargeObligationState: ContractFunctionState
}

const contractFunctionStub: any = () => {
  return undefined as any
}

export const TokenInformationContext = createContext<ITokenInformationContext>({
  initialize: () => {},
  changeHolder: contractFunctionStub,
  changeHolderState: 'UNINITIALIZED',
  returnToIssuer: contractFunctionStub,
  returnToIssuerState: 'UNINITIALIZED',
  endorseBeneficiary: contractFunctionStub,
  endorseBeneficiaryState: 'UNINITIALIZED',
  isReturnedToIssuer: false,
  isTokenBurnt: false,
  documentOwner: '',
  nominate: contractFunctionStub,
  nominateState: 'UNINITIALIZED',
  transferOwners: contractFunctionStub,
  transferOwnerHoldersState: 'UNINITIALIZED',
  rejectTransferOwner: contractFunctionStub,
  rejectTransferOwnerState: 'UNINITIALIZED',
  rejectTransferOwnerHolderError: undefined,
  rejectTransferHolder: contractFunctionStub,
  rejectTransferHolderState: 'UNINITIALIZED',
  rejectTransferOwnerHolder: contractFunctionStub,
  rejectTransferOwnerHolderState: 'UNINITIALIZED',
  resetStates: () => {},
  destroyToken: contractFunctionStub,
  destroyTokenState: 'UNINITIALIZED',
  restoreToken: contractFunctionStub,
  restoreTokenState: 'UNINITIALIZED',
  resetProviders: () => {},
  acceptObligation: contractFunctionStub,
  acceptObligationState: 'UNINITIALIZED',
  rejectObligation: contractFunctionStub,
  rejectObligationState: 'UNINITIALIZED',
  dischargeObligation: contractFunctionStub,
  dischargeObligationState: 'UNINITIALIZED',
})

interface TokenInformationContextProviderProps {
  children: React.ReactNode
}

export const TokenInformationContextProvider: FunctionComponent<
  TokenInformationContextProviderProps
> = ({ children }) => {
  const [tokenId, setTokenId] = useState<string>()
  const [tokenRegistryAddress, setTokenRegistryAddress] = useState<string>()
  const [documentChainId, setDocumentChainId] = useState<string>()
  const { providerOrSigner, currentChainId } = useProviderContext()

  // BoE obligation writes must never be broadcast on the wrong chain — the same
  // contract address can exist on multiple chains. Since browser wallets can't
  // be silently rebound to another chain's RPC, guard at send-time as a safety
  // net alongside the network-switch prompt in VerifyResult.
  const assertSignerOnDocumentChain = useCallback(() => {
    if (!documentChainId) return
    const normalizedDocumentChainId = toChainId(documentChainId)
    const normalizedCurrentChainId = currentChainId
      ? toChainId(currentChainId)
      : undefined
    if (normalizedCurrentChainId !== normalizedDocumentChainId) {
      throw new Error(
        `Wrong network: switch your wallet to chain ${normalizedDocumentChainId} before continuing.`
      )
    }
  }, [currentChainId, documentChainId])

  // Create a dedicated v5 provider for the document's chain
  const [documentProvider, setDocumentProvider] = useState<providers.Provider>()
  useEffect(() => {
    if (!documentChainId) {
      setDocumentProvider(undefined)
      return
    }
    const chainNum = Number(documentChainId)
    const rpcUrl =
      getRpcUrl(documentChainId) ??
      (ChainInfo as Record<number, { rpcUrl?: string }>)[chainNum]?.rpcUrl
    if (rpcUrl) {
      let chainName = `chain-${documentChainId}`
      try {
        chainName =
          getChainInfo(chainNum as unknown as CHAIN_ID)?.name ?? chainName
      } catch {
        /* ignore */
      }
      setDocumentProvider(
        new providers.StaticJsonRpcProvider(rpcUrl, {
          chainId: Number(documentChainId),
          name: chainName,
        })
      )
    } else {
      // Clear provider when chain has no RPC URL to prevent using stale provider from previous chain
      setDocumentProvider(undefined)
    }
  }, [documentChainId])

  const readProvider = documentProvider ?? providerOrSigner

  const { tokenRegistry } = useTokenRegistryContract(
    tokenRegistryAddress,
    readProvider
  )
  const { titleEscrow, titleEscrowAddress, updateTitleEscrow, documentOwner } =
    useTitleEscrowContract(readProvider, tokenRegistry, tokenId)
  const isReturnedToIssuer =
    documentOwner?.toLowerCase() === tokenRegistryAddress?.toLowerCase()
  const isTokenBurnt =
    documentOwner?.toLowerCase() === BurnAddress?.toLowerCase() // check if the token belongs to burn address.
  const isTitleEscrow = !!useTokenRegistryVersion() || undefined
  const isObligation = useIsObligation()

  // First check whether Contract is TitleEscrow
  // Contract Read Functions
  const { call: getHolder, value: holder } = useContractFunctionHook(
    titleEscrow,
    'holder'
  )
  const { call: getBeneficiary, value: beneficiary } = useContractFunctionHook(
    titleEscrow,
    'beneficiary'
  )
  const { call: getApprovedBeneficiary, value: approvedBeneficiary } =
    useContractFunctionHook(titleEscrow, 'nominee')
  const { call: getPrevBeneficiary, value: prevBeneficiary } =
    useContractFunctionHook(titleEscrow, 'prevBeneficiary')
  const { call: getPrevHolder, value: prevHolder } = useContractFunctionHook(
    titleEscrow,
    'prevHolder'
  )
  const { call: getRemark, value: remark } = useContractFunctionHook(
    titleEscrow,
    'remark'
  )
  const { call: getObligationStatus, value: obligationStatusRaw } =
    useContractFunctionHook(titleEscrow, 'status')
  const obligationStatus =
    obligationStatusRaw !== undefined && obligationStatusRaw !== null
      ? Number(obligationStatusRaw)
      : undefined

  const {
    send: changeHolder,
    state: changeHolderState,
    reset: resetChangeHolder,
    errorMessage: changeHolderErrorMessage,
  } = useGaslessTransferHolder(
    { titleEscrowAddress, tokenRegistryAddress, tokenId },
    providerOrSigner,
    documentChainId
  )

  const {
    send: destroyToken,
    state: destroyTokenState,
    reset: resetDestroyingTokenState,
    errorMessage: destroyTokenErrorMessage,
  } = useGaslessAcceptReturned(
    { titleEscrowAddress, tokenRegistryAddress, tokenId },
    providerOrSigner,
    documentChainId
  )

  const {
    send: endorseBeneficiary,
    state: endorseBeneficiaryState,
    reset: resetEndorseBeneficiary,
    errorMessage: endorseBeneficiaryErrorMessage,
  } = useGaslessTransferBeneficiary(
    { titleEscrowAddress, tokenRegistryAddress, tokenId },
    providerOrSigner,
    documentChainId
  )

  const {
    send: nominate,
    state: nominateState,
    reset: resetNominate,
    errorMessage: nominateErrorMessage,
  } = useGaslessNominate(
    { titleEscrowAddress, tokenRegistryAddress, tokenId },
    providerOrSigner,
    documentChainId
  )

  const {
    send: rejectTransferHolder,
    state: rejectTransferHolderState,
    reset: resetRejectTransferHolder,
    errorMessage: rejectTransferHolderErrorMessage,
  } = useGaslessRejectTransferHolder(
    { titleEscrowAddress, tokenRegistryAddress, tokenId },
    providerOrSigner,
    documentChainId
  )

  const {
    send: rejectTransferOwner,
    state: rejectTransferOwnerState,
    reset: resetRejectTransferOwner,
    errorMessage: rejectTransferOwnerErrorMessage,
  } = useGaslessRejectTransferBeneficiary(
    { titleEscrowAddress, tokenRegistryAddress, tokenId },
    providerOrSigner,
    documentChainId
  )

  const {
    send: rejectTransferOwnerHolder,
    state: rejectTransferOwnerHolderState,
    reset: resetRejectTransferOwnerHolder,
    errorMessage: rejectTransferOwnerHolderErrorMessage,
  } = useGaslessRejectTransferOwners(
    { titleEscrowAddress, tokenRegistryAddress, tokenId },
    providerOrSigner,
    documentChainId
  )

  const {
    send: restoreToken,
    state: restoreTokenState,
    reset: resetRestoreTokenState,
    errorMessage: restoreTokenErrorMessage,
  } = useGaslessRejectReturned(
    { titleEscrowAddress, tokenRegistryAddress, tokenId },
    providerOrSigner,
    documentChainId
  )

  const {
    send: returnToIssuer,
    state: returnToIssuerState,
    reset: resetReturnToIssuer,
    errorMessage: returnToIssuerErrorMessage,
  } = useGaslessReturnToIssuer(
    { titleEscrowAddress, tokenRegistryAddress, tokenId },
    providerOrSigner,
    documentChainId
  )

  const {
    send: transferOwners,
    state: transferOwnerHoldersState,
    reset: resetTransferOwners,
    errorMessage: transferOwnersErrorMessage,
  } = useGaslessTransferOwners(
    { titleEscrowAddress, tokenRegistryAddress, tokenId },
    providerOrSigner,
    documentChainId
  )

  const {
    send: acceptObligation,
    state: acceptObligationState,
    reset: resetAcceptObligation,
    errorMessage: acceptObligationErrorMessage,
  } = useContractFunctionHook(
    titleEscrow,
    'accept',
    { titleEscrowAddress, tokenRegistryAddress, tokenId },
    providerOrSigner,
    assertSignerOnDocumentChain
  )

  const {
    send: rejectObligation,
    state: rejectObligationState,
    reset: resetRejectObligation,
    errorMessage: rejectObligationErrorMessage,
  } = useContractFunctionHook(
    titleEscrow,
    'reject',
    { titleEscrowAddress, tokenRegistryAddress, tokenId },
    providerOrSigner,
    assertSignerOnDocumentChain
  )

  const {
    send: dischargeObligation,
    state: dischargeObligationState,
    reset: resetDischargeObligation,
    errorMessage: dischargeObligationErrorMessage,
  } = useContractFunctionHook(
    titleEscrow,
    'discharge',
    { titleEscrowAddress, tokenRegistryAddress, tokenId },
    providerOrSigner,
    assertSignerOnDocumentChain
  )

  const resetProviders = useCallback(() => {
    resetChangeHolder()
    resetDestroyingTokenState()
    resetEndorseBeneficiary()
    resetNominate()
    resetRejectTransferHolder()
    resetRejectTransferOwner()
    resetRejectTransferOwnerHolder()
    resetRestoreTokenState()
    resetReturnToIssuer()
    resetTransferOwners()
    resetAcceptObligation()
    resetRejectObligation()
    resetDischargeObligation()
  }, [
    resetChangeHolder,
    resetDestroyingTokenState,
    resetEndorseBeneficiary,
    resetNominate,
    resetRejectTransferHolder,
    resetRejectTransferOwner,
    resetRejectTransferOwnerHolder,
    resetRestoreTokenState,
    resetReturnToIssuer,
    resetTransferOwners,
    resetAcceptObligation,
    resetRejectObligation,
    resetDischargeObligation,
  ])

  const resetStates = useCallback(() => {
    setTokenId(undefined)
    setTokenRegistryAddress(undefined)
  }, [])

  const initialize = useCallback(
    (address: string, id: string, chainId?: string) => {
      setTokenId(id)
      setTokenRegistryAddress(address)
      setDocumentChainId(chainId)
    },
    []
  )

  // Fetch all new information when title escrow is initialized or updated (due to actions)
  useEffect(() => {
    if (isTitleEscrow) {
      // only fetch TitleEscrow info after we determine owner is a Title Escrow contract
      getHolder()
      getBeneficiary()
      getApprovedBeneficiary()
      getPrevBeneficiary()
      getPrevHolder()
      getRemark()
      if (isObligation) getObligationStatus()
    }
  }, [
    getApprovedBeneficiary,
    getBeneficiary,
    getHolder,
    getPrevBeneficiary,
    getPrevHolder,
    getRemark,
    getObligationStatus,
    isTitleEscrow,
    isObligation,
  ])

  // Refresh escrow state whenever holder transfer is successful — transferHolder also
  // mutates prevHolder (and prevBeneficiary, for a dual-role mint), not just holder.
  useEffect(() => {
    if (changeHolderState === 'CONFIRMED') void updateTitleEscrow()
  }, [changeHolderState, updateTitleEscrow])

  useEffect(() => {
    if (nominateState === 'CONFIRMED') getApprovedBeneficiary()
  }, [nominateState, getApprovedBeneficiary])

  // Update entire title escrow whenever endorse is successful
  useEffect(() => {
    if (endorseBeneficiaryState === 'CONFIRMED') void updateTitleEscrow()
  }, [endorseBeneficiaryState, updateTitleEscrow])

  // Update entire title escrow whenever transferTo is successful
  useEffect(() => {
    if (returnToIssuerState === 'CONFIRMED') void updateTitleEscrow()
  }, [returnToIssuerState, updateTitleEscrow])

  // Update entire title escrow whenever token is burnt
  useEffect(() => {
    if (destroyTokenState === 'CONFIRMED') void updateTitleEscrow()
  }, [destroyTokenState, updateTitleEscrow])

  useEffect(() => {
    if (restoreTokenState === 'CONFIRMED') void updateTitleEscrow()
  }, [restoreTokenState, updateTitleEscrow])

  // Update entire title escrow whenever endorse transfer to beneficiary and holder is successful
  useEffect(() => {
    if (transferOwnerHoldersState === 'CONFIRMED') void updateTitleEscrow()
  }, [transferOwnerHoldersState, updateTitleEscrow])

  // Update entire title escrow whenever reject transfer to holder is successful
  useEffect(() => {
    if (rejectTransferOwnerState === 'CONFIRMED') void updateTitleEscrow()
  }, [rejectTransferOwnerState, updateTitleEscrow])

  // Update entire title escrow whenever reject transfer holder is successful
  useEffect(() => {
    if (rejectTransferHolderState === 'CONFIRMED') void updateTitleEscrow()
  }, [rejectTransferHolderState, updateTitleEscrow])

  // Update entire title escrow whenever reject transfer owners is successful
  useEffect(() => {
    if (rejectTransferOwnerHolderState === 'CONFIRMED') void updateTitleEscrow()
  }, [rejectTransferOwnerHolderState, updateTitleEscrow])

  // Refresh escrow after BoE lifecycle actions
  useEffect(() => {
    if (
      acceptObligationState === 'CONFIRMED' ||
      rejectObligationState === 'CONFIRMED' ||
      dischargeObligationState === 'CONFIRMED'
    ) {
      void updateTitleEscrow()
    }
  }, [
    acceptObligationState,
    rejectObligationState,
    dischargeObligationState,
    updateTitleEscrow,
  ])

  // Reset states for all write functions when provider changes to allow methods to be called again without refreshing
  useEffect(resetProviders, [resetProviders, providerOrSigner])

  const errorMessage =
    changeHolderErrorMessage ||
    destroyTokenErrorMessage ||
    endorseBeneficiaryErrorMessage ||
    transferOwnersErrorMessage ||
    nominateErrorMessage ||
    rejectTransferOwnerErrorMessage ||
    rejectTransferHolderErrorMessage ||
    rejectTransferOwnerHolderErrorMessage ||
    restoreTokenErrorMessage ||
    returnToIssuerErrorMessage ||
    acceptObligationErrorMessage ||
    rejectObligationErrorMessage ||
    dischargeObligationErrorMessage

  const value = useMemo(
    () => ({
      tokenId,
      tokenRegistryAddress,
      titleEscrowAddress,
      initialize,
      holder: holder,
      beneficiary: beneficiary,
      approvedBeneficiary: approvedBeneficiary,
      prevBeneficiary: prevBeneficiary,
      prevHolder: prevHolder,
      remark: remark,
      changeHolder,
      endorseBeneficiary,
      returnToIssuer,
      changeHolderState,
      endorseBeneficiaryState,
      returnToIssuerState,
      destroyTokenState,
      destroyToken,
      isReturnedToIssuer,
      isTokenBurnt,
      isTitleEscrow,
      documentOwner,
      nominate,
      nominateState,
      transferOwners,
      transferOwnerHoldersState,
      rejectTransferOwner,
      rejectTransferOwnerState,
      rejectTransferHolder,
      rejectTransferHolderState,
      rejectTransferOwnerHolder,
      rejectTransferOwnerHolderState,
      resetStates,
      restoreToken,
      restoreTokenState,
      resetProviders,
      errorMessage,
      obligationStatus: isObligation ? obligationStatus : undefined,
      acceptObligation,
      acceptObligationState,
      rejectObligation,
      rejectObligationState,
      dischargeObligation,
      dischargeObligationState,
    }),
    [
      tokenId,
      tokenRegistryAddress,
      titleEscrowAddress,
      initialize,
      holder,
      beneficiary,
      approvedBeneficiary,
      prevBeneficiary,
      prevHolder,
      remark,
      changeHolder,
      endorseBeneficiary,
      returnToIssuer,
      changeHolderState,
      endorseBeneficiaryState,
      returnToIssuerState,
      destroyTokenState,
      destroyToken,
      isReturnedToIssuer,
      isTokenBurnt,
      isTitleEscrow,
      documentOwner,
      nominate,
      nominateState,
      transferOwners,
      transferOwnerHoldersState,
      rejectTransferOwner,
      rejectTransferOwnerState,
      rejectTransferHolder,
      rejectTransferHolderState,
      rejectTransferOwnerHolder,
      rejectTransferOwnerHolderState,
      resetStates,
      restoreToken,
      restoreTokenState,
      resetProviders,
      errorMessage,
      isObligation,
      obligationStatus,
      acceptObligation,
      acceptObligationState,
      rejectObligation,
      rejectObligationState,
      dischargeObligation,
      dischargeObligationState,
    ]
  )

  return (
    <TokenInformationContext.Provider value={value}>
      {children}
    </TokenInformationContext.Provider>
  )
}

export const useTokenInformationContext = (): ITokenInformationContext =>
  useContext<ITokenInformationContext>(TokenInformationContext)
