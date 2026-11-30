import React, { FunctionComponent, useCallback } from 'react'
import { AssetManagementActions } from '../AssetManagementActions'
import { ActionForm } from './FormVariants/ActionForm'
import { ActionSelectionForm } from './FormVariants/ActionSelectionForm'
import { FormState } from '../../../utils/common/FormState'
import { InitialAddress } from '../../../utils/chain-info'
import { useTokenRegistryVersion } from '../../../hooks/useTokenRegistryVersion'
import { useIsObligation } from '../../../hooks/useIsObligation'
import {
  TokenRegistryVersions,
  ObligationDocumentStatus,
} from '../../../constants'

interface RejectTransferActions {
  rejectTransferOwnerHolder: ({ remarks }: { remarks: string }) => void
  rejectTransferOwnerHolderState: string
  rejectTransferOwner: ({ remarks }: { remarks: string }) => void
  rejectTransferOwnerState: string
  rejectTransferHolder: ({ remarks }: { remarks: string }) => void
  rejectTransferHolderState: string
}

interface TransferActions {
  onTransferHolder: ({
    holderAddress,
    remarks,
  }: {
    holderAddress: string
    remarks: string
  }) => void
  holderTransferringState: string
  onEndorseBeneficiary: ({
    newBeneficiaryAddress,
    remarks,
  }: {
    newBeneficiaryAddress: string
    remarks: string
  }) => void
  endorseBeneficiaryState: string
  nominateBeneficiary: ({
    newBeneficiaryAddress,
    remarks,
  }: {
    newBeneficiaryAddress: string
    remarks: string
  }) => void
  nominateBeneficiaryState: string
  transferOwners: ({
    newBeneficiaryAddress,
    newHolderAddress,
    remarks,
  }: {
    newBeneficiaryAddress: string
    newHolderAddress: string
    remarks: string
  }) => void
  transferOwnerHoldersState: string
}

interface ReturnToIssuerActions {
  onReturnToIssuer: ({ remarks }: { remarks: string }) => void
  returnToIssuerState: string
  onDestroyToken: ({ remarks }: { remarks: string }) => void
  destroyTokenState: string
  onRestoreToken: ({ remarks }: { remarks: string }) => void
  restoreTokenState: string
}

interface ObligationLifecycleActions {
  obligationStatus?: number
  onAcceptObligation?: ({ remarks }: { remarks: string }) => void
  acceptObligationState?: string
  onRejectObligation?: ({ remarks }: { remarks: string }) => void
  rejectObligationState?: string
  onDischargeObligation?: ({ remarks }: { remarks: string }) => void
  dischargeObligationState?: string
}

interface ContractState {
  beneficiary?: string
  holder?: string
  nominee?: string
  prevBeneficiary?: string
  prevHolder?: string
}

interface AssetManagementFormProps
  extends
    ContractState,
    RejectTransferActions,
    TransferActions,
    ReturnToIssuerActions,
    ObligationLifecycleActions {
  isRestorer?: boolean
  isAcceptor?: boolean
  isTitleEscrow: boolean
  isReturnedToIssuer: boolean
  isTokenBurnt: boolean
  isExpired?: boolean
  documentOwner?: string
  tokenRegistryAddress: string
  account?: string
  formAction: AssetManagementActions
  onSetFormAction: (nextFormAction: AssetManagementActions) => void
  setShowEndorsementChain: (payload: boolean) => void
  refreshEndorsementChain?: () => void
  errorMessage?: string
}

// Actions that render the ActionForm (everything except None).
const ACTION_FORM_ACTIONS = [
  AssetManagementActions.TransferHolder,
  AssetManagementActions.TransferOwner,
  AssetManagementActions.TransferOwnerHolder,
  AssetManagementActions.EndorseBeneficiary,
  AssetManagementActions.NominateBeneficiary,
  AssetManagementActions.ReturnToIssuer,
  AssetManagementActions.AcceptReturnToIssuer,
  AssetManagementActions.RejectReturnToIssuer,
  AssetManagementActions.RejectTransferOwnerHolder,
  AssetManagementActions.RejectTransferOwner,
  AssetManagementActions.RejectTransferHolder,
  AssetManagementActions.AcceptObligation,
  AssetManagementActions.RejectObligation,
  AssetManagementActions.DischargeObligation,
] as const
type ActionFormAction = (typeof ACTION_FORM_ACTIONS)[number]
const ACTION_FORM_ACTION_SET = new Set<AssetManagementActions>(
  ACTION_FORM_ACTIONS
)
const isActionFormAction = (
  action: AssetManagementActions
): action is ActionFormAction => ACTION_FORM_ACTION_SET.has(action)

const isSameAddress = (a?: string, b?: string): boolean =>
  !!a && !!b && a.toLowerCase() === b.toLowerCase()

const isSetAddress = (address?: string): boolean =>
  !!address && address !== InitialAddress

interface Roles {
  isHolder: boolean
  isBeneficiary: boolean
  hasNominee: boolean
  hasPreviousHolder: boolean
  hasPreviousBeneficiary: boolean
}

const getRoles = ({
  isTitleEscrow,
  account,
  holder,
  beneficiary,
  nominee,
  prevHolder,
  prevBeneficiary,
}: ContractState & { isTitleEscrow: boolean; account?: string }): Roles => ({
  isHolder: isTitleEscrow && isSameAddress(account, holder),
  isBeneficiary: isTitleEscrow && isSameAddress(account, beneficiary),
  hasNominee: isSetAddress(nominee),
  hasPreviousHolder: isSetAddress(prevHolder),
  hasPreviousBeneficiary: isSetAddress(prevBeneficiary),
})

// Classic ETR Manage Assets (master BeneficiaryAndHolder / Holder / Beneficiary forms)
// also apply while BoE is Issued — obligation registry maps the same UI methods to
// *ObligationRegistry SDK helpers. Accept/reject/discharge are additive, not replacements.
const getTransferPermissions = (
  { isHolder, isBeneficiary, hasNominee }: Roles,
  isActiveTitleEscrow: boolean
) => ({
  canTransferHolder: isActiveTitleEscrow && isHolder,
  canTransferBeneficiary: isActiveTitleEscrow && isHolder && isBeneficiary,
  canTransferOwners: isActiveTitleEscrow && isHolder && isBeneficiary,
  canNominateBeneficiary: isActiveTitleEscrow && isBeneficiary && !isHolder,
  canEndorseBeneficiary: isActiveTitleEscrow && isHolder && hasNominee,
})

const getRejectTransferPermissions = (
  { isHolder, isBeneficiary, hasPreviousHolder, hasPreviousBeneficiary }: Roles,
  canReject: boolean
) => {
  // canReject: reject-transfer is supported and the title is in active escrow
  const isHolderAndBeneficiary = isHolder && isBeneficiary
  const holderCanReject = canReject && isHolder && hasPreviousHolder
  const beneficiaryCanReject =
    canReject && isBeneficiary && hasPreviousBeneficiary
  return {
    canRejectOwnerHolderTransfer: holderCanReject && beneficiaryCanReject,
    canRejectHolderTransfer:
      !isHolderAndBeneficiary &&
      holderCanReject &&
      !(isBeneficiary && hasPreviousBeneficiary),
    canRejectOwnerTransfer:
      !isHolderAndBeneficiary &&
      beneficiaryCanReject &&
      !(isHolder && hasPreviousHolder),
  }
}

// BoE lifecycle — owner and holder must differ
const getObligationPermissions = (
  { isHolder, isBeneficiary }: Roles,
  isActiveObligation: boolean,
  obligationStatus?: number
) => {
  const canActAsHolder = isActiveObligation && isHolder && !isBeneficiary
  const canAcceptOrReject =
    canActAsHolder && obligationStatus === ObligationDocumentStatus.Issued
  return {
    canAcceptObligation: canAcceptOrReject,
    canRejectObligation: canAcceptOrReject,
    canDischargeObligation:
      isActiveObligation &&
      isBeneficiary &&
      !isHolder &&
      obligationStatus === ObligationDocumentStatus.Accepted,
  }
}

export const AssetManagementForm: FunctionComponent<
  AssetManagementFormProps
> = ({
  beneficiary,
  holder,
  nominee,
  prevBeneficiary,
  prevHolder,

  account,
  formAction,
  tokenRegistryAddress,
  onSetFormAction,
  isRestorer,
  isAcceptor,
  isReturnedToIssuer,
  isTokenBurnt,
  setShowEndorsementChain,
  refreshEndorsementChain,
  isTitleEscrow,
  isExpired,

  onTransferHolder,
  holderTransferringState,
  onEndorseBeneficiary,
  endorseBeneficiaryState,
  nominateBeneficiary,
  nominateBeneficiaryState,
  transferOwners,
  transferOwnerHoldersState,
  rejectTransferOwnerHolder,
  rejectTransferOwnerHolderState,
  rejectTransferOwner,
  rejectTransferHolder,
  rejectTransferOwnerState,
  rejectTransferHolderState,
  onReturnToIssuer,
  returnToIssuerState,
  onDestroyToken,
  destroyTokenState,
  onRestoreToken,
  restoreTokenState,
  obligationStatus,
  onAcceptObligation,
  acceptObligationState,
  onRejectObligation,
  rejectObligationState,
  onDischargeObligation,
  dischargeObligationState,
  errorMessage,
}) => {
  const tokenRegistryVersion = useTokenRegistryVersion()
  const isObligation = useIsObligation()
  const isTokenRegistryV5 = tokenRegistryVersion === TokenRegistryVersions.V5
  const isActiveTitleEscrow = isTitleEscrow && !isReturnedToIssuer
  const roles = getRoles({
    isTitleEscrow,
    account,
    holder,
    beneficiary,
    nominee,
    prevHolder,
    prevBeneficiary,
  })
  const { isHolder, isBeneficiary } = roles

  // BoE return-to-issuer matches classic ETR: dual role, title still in escrow.
  const canReturnToIssuer = isBeneficiary && isHolder && !isReturnedToIssuer
  /*
    In order to shred we need to check 3 conditions
    - document is surrendered
    - documentOwner is the tokenRegistry
    - currentUser === tokenRegistryMinter
  */
  const canHandleRestore = isTitleEscrow && isRestorer && isReturnedToIssuer
  const canHandleShred = isTitleEscrow && isAcceptor && isReturnedToIssuer

  const supportsRejectTransfer = isTokenRegistryV5 || isObligation
  const {
    canTransferHolder,
    canTransferBeneficiary,
    canTransferOwners,
    canNominateBeneficiary,
    canEndorseBeneficiary,
  } = getTransferPermissions(roles, isActiveTitleEscrow)
  const {
    canRejectOwnerHolderTransfer,
    canRejectHolderTransfer,
    canRejectOwnerTransfer,
  } = getRejectTransferPermissions(
    roles,
    supportsRejectTransfer && isActiveTitleEscrow
  )
  const { canAcceptObligation, canRejectObligation, canDischargeObligation } =
    getObligationPermissions(
      roles,
      isObligation && isActiveTitleEscrow,
      obligationStatus
    )

  const setFormActionNone = useCallback(() => {
    const isPendingConfirmation = [
      holderTransferringState,
      endorseBeneficiaryState,
      nominateBeneficiaryState,
      rejectTransferOwnerHolderState,
      rejectTransferOwnerState,
      rejectTransferHolderState,
      transferOwnerHoldersState,
      destroyTokenState,
      restoreTokenState,
      returnToIssuerState,
      acceptObligationState,
      rejectObligationState,
      dischargeObligationState,
    ].includes(FormState.PENDING_CONFIRMATION)
    if (isPendingConfirmation) return
    onSetFormAction(AssetManagementActions.None)
  }, [
    holderTransferringState,
    endorseBeneficiaryState,
    nominateBeneficiaryState,
    transferOwnerHoldersState,
    rejectTransferOwnerHolderState,
    rejectTransferOwnerState,
    rejectTransferHolderState,
    destroyTokenState,
    restoreTokenState,
    returnToIssuerState,
    acceptObligationState,
    rejectObligationState,
    dischargeObligationState,
    onSetFormAction,
  ])

  return (
    <>
      {formAction === AssetManagementActions.None && (
        <ActionSelectionForm
          onSetFormAction={onSetFormAction}
          tokenRegistryAddress={tokenRegistryAddress}
          beneficiary={beneficiary}
          holder={holder}
          nominee={nominee}
          account={account}
          canReturnToIssuer={canReturnToIssuer}
          canHandleRestore={canHandleRestore}
          canHandleShred={canHandleShred}
          canRejectOwnerHolderTransfer={canRejectOwnerHolderTransfer}
          canRejectHolderTransfer={canRejectHolderTransfer}
          canRejectOwnerTransfer={canRejectOwnerTransfer}
          canTransferHolder={canTransferHolder}
          canTransferBeneficiary={canTransferBeneficiary}
          canNominateBeneficiary={canNominateBeneficiary}
          canEndorseBeneficiary={canEndorseBeneficiary}
          canTransferOwners={canTransferOwners}
          canAcceptObligation={canAcceptObligation}
          canRejectObligation={canRejectObligation}
          canDischargeObligation={canDischargeObligation}
          obligationStatus={obligationStatus}
          isReturnedToIssuer={isReturnedToIssuer}
          isTokenBurnt={isTokenBurnt}
          setShowEndorsementChain={setShowEndorsementChain}
          isTitleEscrow={isTitleEscrow}
        />
      )}
      {isActionFormAction(formAction) && (
        <ActionForm
          type={formAction}
          beneficiary={beneficiary!}
          holder={holder!}
          nominee={nominee}
          prevBeneficiary={prevBeneficiary}
          prevHolder={prevHolder}
          isExpired={isExpired}
          setFormActionNone={setFormActionNone}
          setShowEndorsementChain={setShowEndorsementChain}
          refreshEndorsementChain={refreshEndorsementChain}
          // nominate
          handleNomination={nominateBeneficiary}
          nominationState={nominateBeneficiaryState}
          // transfer beneficiary / endorse beneficiary
          handleBeneficiaryTransfer={onEndorseBeneficiary}
          endorseBeneficiaryState={endorseBeneficiaryState}
          // transfer owner
          //the transfer owner state is same as endorse beneficiary state as the function onEndorseBeneficiary is used for both
          transferOwnersState={endorseBeneficiaryState}
          // transfer holder
          handleTransfer={onTransferHolder}
          holderTransferringState={holderTransferringState}
          // reject transfer ownership and holdership
          handleRejectTransferOwnerHolder={rejectTransferOwnerHolder}
          rejectTransferOwnerHolderState={rejectTransferOwnerHolderState}
          // reject transfer ownership
          handleRejectTransferOwner={rejectTransferOwner}
          rejectTransferOwnerState={rejectTransferOwnerState}
          // reject transfer holdership
          handleRejectTransferHolder={rejectTransferHolder}
          rejectTransferHolderState={rejectTransferHolderState}
          // transfer owners
          handleTransferOwnerHolder={transferOwners}
          transferOwnerHoldersState={transferOwnerHoldersState}
          // return to issuer
          handleReturnToIssuer={onReturnToIssuer}
          returnToIssuerState={returnToIssuerState}
          // accept return to issuer
          handleDestroyToken={onDestroyToken}
          destroyTokenState={destroyTokenState}
          // reject return to issuer
          handleRestoreToken={onRestoreToken}
          restoreTokenState={restoreTokenState}
          // BoE obligation lifecycle
          handleAcceptObligation={onAcceptObligation!}
          acceptObligationState={acceptObligationState!}
          handleRejectObligation={onRejectObligation!}
          rejectObligationState={rejectObligationState!}
          handleDischargeObligation={onDischargeObligation!}
          dischargeObligationState={dischargeObligationState!}
          //error message
          errorMessage={errorMessage}
        />
      )}
    </>
  )
}
