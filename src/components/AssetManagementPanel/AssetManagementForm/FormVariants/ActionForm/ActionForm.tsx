import React, { FunctionComponent, useEffect, useState } from 'react'
import {
  MessageTitle,
  showDocumentTransferMessage,
} from '../../../../common/Overlay/OverlayContent'
import { AssetManagementActions } from '../../../AssetManagementActions'
import { EditableAssetTitle } from './../EditableAssetTitle'
import { useOverlayContext } from '../../../../common/contexts/OverlayContext'
import { isEthereumAddress } from '../../../../../utils/helper'
import Spinner from '../../../../icons/Spinner'
import { FormState } from '../../../../../utils/common/FormState'
import { Button, ButtonIcon, ButtonSize } from '../../../../common/Button'
import type {
  TransferHolderFormProps,
  TransferOwnerFormProps,
  TransferOwnerHolderFormProps,
  NominateBeneficiaryFormProps,
  EndorseBeneficiaryProps,
  ReturnToIssuerFormProps,
  AcceptReturnToIssuerFormProps,
  RejectReturnToIssuerFormProps,
  RejectTransferOwnerHolderFormProps,
  RejectTransferOwnerFormProps,
  RejectTransferHolderFormProps,
  AcceptObligationFormProps,
  RejectObligationFormProps,
  DischargeObligationFormProps,
} from './types'

// Union type for all possible props
type ActionFormProps =
  | TransferHolderFormProps
  | TransferOwnerFormProps
  | TransferOwnerHolderFormProps
  | NominateBeneficiaryFormProps
  | EndorseBeneficiaryProps
  | ReturnToIssuerFormProps
  | AcceptReturnToIssuerFormProps
  | RejectReturnToIssuerFormProps
  | RejectTransferOwnerHolderFormProps
  | RejectTransferOwnerFormProps
  | RejectTransferHolderFormProps
  | AcceptObligationFormProps
  | RejectObligationFormProps
  | DischargeObligationFormProps

type TransferAddresses = { beneficiaryAddress?: string; holderAddress?: string }

interface TransferOutcome {
  /** The form state to watch for CONFIRMED / ERROR. */
  state: string
  successTitle: MessageTitle
  failedTitle: MessageTitle
  /** Addresses shown in the result overlay on success and on failure. */
  confirmed: TransferAddresses
  failed: TransferAddresses
  refreshOnSuccess: boolean
}

interface ActionFormContext {
  remark: string
  setRemark: (value: string) => void
  newHolder: string
  setNewHolder: (value: string) => void
  newOwner: string
  setNewOwner: (value: string) => void
  newBeneficiary: string
  setNewBeneficiary: (value: string) => void
}

const outcome = (
  state: string,
  successTitle: MessageTitle,
  failedTitle: MessageTitle,
  confirmed: TransferAddresses = {},
  failed: TransferAddresses = {},
  refreshOnSuccess = true
): TransferOutcome => ({
  state,
  successTitle,
  failedTitle,
  confirmed,
  failed,
  refreshOnSuccess,
})

/** What each action watches, and what its result overlay shows. */
const getTransferOutcome = (
  props: ActionFormProps,
  { newHolder, newOwner }: Pick<ActionFormContext, 'newHolder' | 'newOwner'>
): TransferOutcome | undefined => {
  const { beneficiary, holder, prevBeneficiary, prevHolder } = props
  switch (props.type) {
    case AssetManagementActions.TransferHolder:
      return outcome(
        props.holderTransferringState,
        MessageTitle.TRANSFER_HOLDER_SUCCESS,
        MessageTitle.TRANSFER_HOLDER_FAILED,
        { holderAddress: newHolder },
        { holderAddress: holder }
      )
    case AssetManagementActions.TransferOwnerHolder:
      return outcome(
        props.transferOwnerHoldersState,
        MessageTitle.TRANSFER_OWNER_HOLDER_SUCCESS,
        MessageTitle.TRANSFER_OWNER_HOLDER_FAILED,
        { beneficiaryAddress: newOwner, holderAddress: newHolder },
        { beneficiaryAddress: beneficiary, holderAddress: holder }
      )
    case AssetManagementActions.RejectTransferOwnerHolder:
      return outcome(
        props.rejectTransferOwnerHolderState,
        MessageTitle.REJECT_TRANSFER_OWNER_HOLDER_SUCCESS,
        MessageTitle.REJECT_TRANSFER_OWNER_HOLDER_FAILED,
        { beneficiaryAddress: prevBeneficiary, holderAddress: prevHolder },
        { beneficiaryAddress: beneficiary, holderAddress: holder }
      )
    case AssetManagementActions.RejectTransferHolder:
      return outcome(
        props.rejectTransferHolderState,
        MessageTitle.REJECT_TRANSFER_HOLDER_SUCCESS,
        MessageTitle.REJECT_TRANSFER_HOLDER_FAILED,
        { holderAddress: prevHolder },
        { holderAddress: holder }
      )
    case AssetManagementActions.RejectTransferOwner:
      return outcome(
        props.rejectTransferOwnerState,
        MessageTitle.REJECT_TRANSFER_OWNER_SUCCESS,
        MessageTitle.REJECT_TRANSFER_OWNER_FAILED,
        { beneficiaryAddress: prevBeneficiary },
        { beneficiaryAddress: beneficiary }
      )
    case AssetManagementActions.NominateBeneficiary:
      // Nomination does not change the endorsement chain, so no refresh.
      return outcome(
        props.nominationState,
        MessageTitle.NOMINATE_BENEFICIARY_SUCCESS,
        MessageTitle.NOMINATE_BENEFICIARY_FAILED,
        {},
        {},
        false
      )
    case AssetManagementActions.EndorseBeneficiary:
      return outcome(
        props.endorseBeneficiaryState,
        MessageTitle.ENDORSE_BENEFICIARY_SUCCESS,
        MessageTitle.ENDORSE_BENEFICIARY_FAILED,
        { beneficiaryAddress: props.nominee },
        { beneficiaryAddress: beneficiary }
      )
    case AssetManagementActions.TransferOwner:
      return outcome(
        props.transferOwnersState,
        MessageTitle.TRANSFER_OWNER_SUCCESS,
        MessageTitle.TRANSFER_OWNER_FAILED,
        { beneficiaryAddress: newOwner },
        { beneficiaryAddress: beneficiary }
      )
    case AssetManagementActions.ReturnToIssuer:
      return outcome(
        props.returnToIssuerState,
        MessageTitle.RETURN_TO_ISSUER_DOCUMENT_SUCCESS,
        MessageTitle.RETURN_TO_ISSUER_DOCUMENT_FAILED,
        { beneficiaryAddress: '', holderAddress: '' },
        { beneficiaryAddress: beneficiary, holderAddress: holder }
      )
    case AssetManagementActions.RejectReturnToIssuer:
      return outcome(
        props.restoreTokenState,
        MessageTitle.REJECT_RETURN_TO_ISSUER_DOCUMENT_SUCCESS,
        MessageTitle.REJECT_RETURN_TO_ISSUER_DOCUMENT_FAILED,
        { beneficiaryAddress: beneficiary, holderAddress: holder },
        { beneficiaryAddress: '', holderAddress: '' }
      )
    case AssetManagementActions.AcceptReturnToIssuer:
      return outcome(
        props.destroyTokenState,
        MessageTitle.ACCEPT_RETURN_TO_ISSUER_DOCUMENT_SUCCESS,
        MessageTitle.ACCEPT_RETURN_TO_ISSUER_DOCUMENT_FAILED
      )
    case AssetManagementActions.AcceptObligation:
      return outcome(
        props.acceptObligationState,
        MessageTitle.ACCEPT_OBLIGATION_SUCCESS,
        MessageTitle.ACCEPT_OBLIGATION_FAILED
      )
    case AssetManagementActions.RejectObligation:
      return outcome(
        props.rejectObligationState,
        MessageTitle.REJECT_OBLIGATION_SUCCESS,
        MessageTitle.REJECT_OBLIGATION_FAILED
      )
    case AssetManagementActions.DischargeObligation:
      return outcome(
        props.dischargeObligationState,
        MessageTitle.DISCHARGE_OBLIGATION_SUCCESS,
        MessageTitle.DISCHARGE_OBLIGATION_FAILED
      )
    default:
      return undefined
  }
}

// The new owner and holder must both be valid addresses, and the holder must change.
const isValidEndorseTransfer = (
  newHolder: string,
  newOwner: string,
  holder: string
): boolean => {
  if (!newHolder?.toLowerCase() || !newOwner?.toLowerCase()) return false
  if (newHolder?.toLowerCase() === holder?.toLowerCase()) return false
  if (!isEthereumAddress(newHolder) || !isEthereumAddress(newOwner))
    return false

  return true
}

const renderTransferHolder = (
  props: TransferHolderFormProps,
  { remark, setRemark, newHolder, setNewHolder }: ActionFormContext
) => {
  const { beneficiary, holder, setFormActionNone } = props
  const { handleTransfer, holderTransferringState } = props
  const isPendingConfirmation =
    holderTransferringState === FormState.PENDING_CONFIRMATION ||
    holderTransferringState === FormState.INITIALIZED
  const isEditable =
    holderTransferringState !== FormState.PENDING_CONFIRMATION &&
    holderTransferringState !== FormState.CONFIRMED

  const isValidTransfer = () => {
    if (!newHolder) return false
    if (newHolder?.toLowerCase() === holder?.toLowerCase()) return false
    if (!isEthereumAddress(newHolder)) return false
    return true
  }

  return (
    <>
      <div
        className={`action-form-frame ${isPendingConfirmation ? 'opacity-[0.33] pointer-events-none' : ''}`}
      >
        <div className="editable-asset-title">
          <EditableAssetTitle
            role="Owner"
            value={beneficiary}
            isEditable={false}
          />
        </div>
        <div className="editable-asset-title">
          <EditableAssetTitle
            role="Holder"
            value={holder}
            newValue={newHolder}
            isEditable={isEditable}
            onSetNewValue={setNewHolder}
          />
        </div>
        <div className="editable-asset-title">
          <EditableAssetTitle
            role="Remark"
            value="Remark"
            newValue={remark}
            onSetNewValue={setRemark}
            isEditable={true}
            isRemark={true}
            isSubmitted={isPendingConfirmation}
          />
        </div>
      </div>
      <div className="form-action-btn-outer-frame">
        <div className="form-action-btn-inner-frame">
          <Button
            className="!flex-1 !min-w-[188px] !max-w-[383px]"
            onClick={setFormActionNone}
            disabled={isPendingConfirmation}
            data-testid={'cancelTransferBtn'}
            btnType="transparent"
            size={ButtonSize.SM}
          >
            Cancel
          </Button>

          <ButtonIcon
            className="!flex-1 !min-w-[188px] !max-w-[383px]"
            disabled={!isValidTransfer() || isPendingConfirmation}
            onClick={() =>
              handleTransfer({
                holderAddress: newHolder,
                remarks: remark,
              })
            }
            data-testid={'transferBtn'}
            size={ButtonSize.SM}
          >
            {isPendingConfirmation ? (
              <div className="flex flex-row items-center gap-2">
                <Spinner data-testid={'loader'} fill="white" />
                Transferring..
              </div>
            ) : (
              'Transfer'
            )}
          </ButtonIcon>
        </div>
      </div>
    </>
  )
}

const renderTransferOwner = (
  props: TransferOwnerFormProps,
  { remark, setRemark, newOwner, setNewOwner }: ActionFormContext
) => {
  const { beneficiary, holder, setFormActionNone } = props
  const { handleBeneficiaryTransfer, transferOwnersState } = props
  const isPendingConfirmation =
    transferOwnersState === FormState.PENDING_CONFIRMATION ||
    transferOwnersState === FormState.INITIALIZED
  const isEditable =
    transferOwnersState !== FormState.PENDING_CONFIRMATION &&
    transferOwnersState !== FormState.CONFIRMED

  const isValidTransfer = () => {
    if (!newOwner) return false
    if (newOwner?.toLowerCase() === beneficiary?.toLowerCase()) return false
    if (!isEthereumAddress(newOwner)) return false
    return true
  }

  return (
    <>
      <div
        className={`action-form-frame ${isPendingConfirmation ? 'opacity-[0.33] pointer-events-none' : ''}`}
      >
        <div className="editable-asset-title">
          <EditableAssetTitle
            role="Owner"
            value={beneficiary}
            newValue={newOwner}
            isEditable={isEditable}
            onSetNewValue={setNewOwner}
          />
        </div>
        <div className="editable-asset-title">
          <EditableAssetTitle role="Holder" value={holder} isEditable={false} />
        </div>
        <div className="editable-asset-title">
          <EditableAssetTitle
            role="Remark"
            value="Remark"
            newValue={remark}
            onSetNewValue={setRemark}
            isEditable={true}
            isRemark={true}
            isSubmitted={isPendingConfirmation}
          />
        </div>
      </div>
      <div className="form-action-btn-outer-frame">
        <div className="form-action-btn-inner-frame">
          <Button
            className="!flex-1 !min-w-[188px] !max-w-[383px]"
            onClick={setFormActionNone}
            disabled={isPendingConfirmation}
            data-testid={'cancelTransferBtn'}
            btnType="transparent"
            size={ButtonSize.SM}
          >
            Cancel
          </Button>

          <ButtonIcon
            className="!flex-1 !min-w-[188px] !max-w-[383px]"
            disabled={!isValidTransfer() || isPendingConfirmation}
            onClick={() =>
              handleBeneficiaryTransfer({
                newBeneficiaryAddress: newOwner,
                remarks: remark,
              })
            }
            data-testid={'transferBtn'}
            size={ButtonSize.SM}
          >
            {isPendingConfirmation ? (
              <div className="flex flex-row items-center gap-2">
                <Spinner data-testid={'loader'} fill="white" />
                Transferring..
              </div>
            ) : (
              'Transfer'
            )}
          </ButtonIcon>
        </div>
      </div>
    </>
  )
}

const renderTransferOwnerHolder = (
  props: TransferOwnerHolderFormProps,
  {
    remark,
    setRemark,
    newHolder,
    setNewHolder,
    newOwner,
    setNewOwner,
  }: ActionFormContext
) => {
  const { beneficiary, holder, setFormActionNone } = props
  const { handleTransferOwnerHolder, transferOwnerHoldersState } = props
  const isPendingConfirmation =
    transferOwnerHoldersState === FormState.PENDING_CONFIRMATION ||
    transferOwnerHoldersState === FormState.INITIALIZED
  const isEditable =
    transferOwnerHoldersState !== FormState.PENDING_CONFIRMATION &&
    transferOwnerHoldersState !== FormState.CONFIRMED

  return (
    <>
      <div
        className={`action-form-frame ${isPendingConfirmation ? 'opacity-[0.33] pointer-events-none' : ''}`}
      >
        <div className="editable-asset-title">
          <EditableAssetTitle
            role="Owner"
            value={beneficiary}
            newValue={newOwner}
            isEditable={isEditable}
            onSetNewValue={setNewOwner}
          />
        </div>
        <div className="editable-asset-title">
          <EditableAssetTitle
            role="Holder"
            value={holder}
            newValue={newHolder}
            isEditable={isEditable}
            onSetNewValue={setNewHolder}
          />
        </div>
        <div className="editable-asset-title">
          <EditableAssetTitle
            role="Remark"
            value="Remark"
            newValue={remark}
            onSetNewValue={setRemark}
            isEditable={true}
            isRemark={true}
            isSubmitted={isPendingConfirmation}
          />
        </div>
      </div>
      <div className="form-action-btn-outer-frame">
        <div className="form-action-btn-inner-frame">
          <Button
            className="!flex-1 !min-w-[188px] !max-w-[383px]"
            onClick={setFormActionNone}
            disabled={isPendingConfirmation}
            btnType="transparent"
            size={ButtonSize.SM}
          >
            Cancel
          </Button>

          <ButtonIcon
            className="!flex-1 !min-w-[188px] !max-w-[383px]"
            disabled={
              !isValidEndorseTransfer(newHolder, newOwner, holder) ||
              isPendingConfirmation
            }
            onClick={() => {
              handleTransferOwnerHolder({
                newBeneficiaryAddress: newOwner || '',
                newHolderAddress: newHolder || '',
                remarks: remark,
              })
            }}
            data-testid={'endorseTransferBtn'}
            size={ButtonSize.SM}
          >
            {isPendingConfirmation ? (
              <div className="flex flex-row items-center gap-2">
                <Spinner fill="white" /> Transferring..
              </div>
            ) : (
              'Transfer'
            )}
          </ButtonIcon>
        </div>
      </div>
    </>
  )
}

const renderNominateBeneficiary = (
  props: NominateBeneficiaryFormProps,
  { remark, setRemark, newBeneficiary, setNewBeneficiary }: ActionFormContext
) => {
  const { beneficiary, holder, setFormActionNone } = props
  const { handleNomination, nominationState } = props
  const isPendingConfirmation =
    nominationState === FormState.PENDING_CONFIRMATION ||
    nominationState === FormState.INITIALIZED
  const isEditable =
    nominationState !== FormState.PENDING_CONFIRMATION &&
    nominationState !== FormState.CONFIRMED

  const isInvalidNomination =
    !newBeneficiary ||
    !holder ||
    newBeneficiary?.toLowerCase() === beneficiary?.toLowerCase() ||
    !isEthereumAddress(newBeneficiary)

  return (
    <>
      <div
        className={`action-form-frame ${isPendingConfirmation ? 'opacity-[0.33] pointer-events-none' : ''}`}
      >
        <div className="editable-asset-title">
          <EditableAssetTitle
            role="Owner"
            value={beneficiary}
            newValue={newBeneficiary}
            isEditable={isEditable}
            onSetNewValue={setNewBeneficiary}
          />
        </div>
        <div className="editable-asset-title">
          <EditableAssetTitle role="Holder" value={holder} isEditable={false} />
        </div>
        <div className="editable-asset-title">
          <EditableAssetTitle
            role="Remark"
            value="Remark"
            newValue={remark}
            onSetNewValue={setRemark}
            isEditable={true}
            isRemark={true}
            isSubmitted={isPendingConfirmation}
          />
        </div>
      </div>
      <div className="form-action-btn-outer-frame">
        <div className="form-action-btn-inner-frame">
          <Button
            className="!flex-1 !min-w-[188px] !max-w-[383px]"
            onClick={setFormActionNone}
            disabled={isPendingConfirmation}
            data-testid={'cancelNominationBtn'}
            size={ButtonSize.SM}
            btnType="transparent"
          >
            Cancel
          </Button>

          <ButtonIcon
            className="!flex-1 !min-w-[188px] !max-w-[383px]"
            disabled={isInvalidNomination || isPendingConfirmation}
            onClick={() => {
              handleNomination({
                newBeneficiaryAddress: newBeneficiary,
                remarks: remark,
              })
            }}
            data-testid={'nominationBtn'}
            size={ButtonSize.SM}
          >
            {isPendingConfirmation ? (
              <div className="flex flex-row items-center gap-2">
                <Spinner data-testid={'loader'} fill="white" />
                Nominating..
              </div>
            ) : (
              'Nominate'
            )}
          </ButtonIcon>
        </div>
      </div>
    </>
  )
}

const renderEndorseBeneficiary = (
  props: EndorseBeneficiaryProps,
  { remark, setRemark }: ActionFormContext
) => {
  const { holder, setFormActionNone } = props
  const { nominee, handleBeneficiaryTransfer, endorseBeneficiaryState } = props
  const isPendingConfirmation =
    endorseBeneficiaryState === FormState.PENDING_CONFIRMATION ||
    endorseBeneficiaryState === FormState.INITIALIZED

  const isValidEndorse = () => {
    if (!nominee) return false
    // if (nominee === beneficiary) return false;
    if (!isEthereumAddress(nominee)) return false
    return true
  }

  return (
    <>
      <div
        className={`action-form-frame ${isPendingConfirmation ? 'opacity-[0.33] pointer-events-none' : ''}`}
      >
        <div className="editable-asset-title">
          <EditableAssetTitle
            role="Nominee"
            value={nominee}
            isEditable={false}
          />
        </div>
        <div className="editable-asset-title">
          <EditableAssetTitle role="Holder" value={holder} isEditable={false} />
        </div>
        <div className="editable-asset-title">
          <EditableAssetTitle
            role="Remark"
            value="Remark"
            newValue={remark}
            onSetNewValue={setRemark}
            isEditable={true}
            isRemark={true}
            isSubmitted={isPendingConfirmation}
          />
        </div>
      </div>

      <div className="form-action-btn-outer-frame">
        <div className="form-action-btn-inner-frame">
          <Button
            className="!flex-1 !min-w-[188px] !max-w-[383px]"
            onClick={setFormActionNone}
            disabled={isPendingConfirmation}
            data-testid={'cancelEndorseBtn'}
            btnType="transparent"
            size={ButtonSize.SM}
          >
            Cancel
          </Button>

          <ButtonIcon
            className="!flex-1 !min-w-[188px] !max-w-[383px]"
            disabled={!isValidEndorse() || isPendingConfirmation}
            onClick={() =>
              handleBeneficiaryTransfer({
                newBeneficiaryAddress: nominee || '',
                remarks: remark,
              })
            }
            data-testid={'endorseBtn'}
            size={ButtonSize.SM}
          >
            {isPendingConfirmation ? (
              <div className="flex flex-row items-center gap-2">
                <Spinner data-testid={'loader'} fill="white" />
                Endorsing transfer..
              </div>
            ) : (
              'Endorse'
            )}
          </ButtonIcon>
        </div>
      </div>
    </>
  )
}

const renderRejectTransferOwnerHolder = (
  props: RejectTransferOwnerHolderFormProps,
  { remark, setRemark }: ActionFormContext
) => {
  const { prevBeneficiary, prevHolder, setFormActionNone } = props
  const { handleRejectTransferOwnerHolder, rejectTransferOwnerHolderState } =
    props
  const isPendingConfirmation =
    rejectTransferOwnerHolderState === FormState.PENDING_CONFIRMATION ||
    rejectTransferOwnerHolderState === FormState.INITIALIZED

  return (
    <>
      <div
        className={`action-form-frame ${isPendingConfirmation ? 'opacity-[0.33] pointer-events-none' : ''}`}
      >
        <div className="editable-asset-title">
          <EditableAssetTitle
            role="Previous Owner"
            value={prevBeneficiary}
            isEditable={false}
          />
        </div>
        <div className="editable-asset-title">
          <EditableAssetTitle
            role="Previous Holder"
            value={prevHolder}
            isEditable={false}
          />
        </div>
        <div className="editable-asset-title">
          <EditableAssetTitle
            role="Remark"
            value="Remark"
            newValue={remark}
            onSetNewValue={setRemark}
            isEditable={true}
            isRemark={true}
            isSubmitted={isPendingConfirmation}
          />
        </div>
      </div>
      <div className="form-action-btn-outer-frame">
        <div className="form-action-btn-inner-frame">
          <Button
            className="!flex-1 !min-w-[188px] !max-w-[383px]"
            onClick={setFormActionNone}
            disabled={isPendingConfirmation}
            btnType="transparent"
            size={ButtonSize.SM}
          >
            Cancel
          </Button>

          <ButtonIcon
            className="!flex-1 !min-w-[188px] !max-w-[383px]"
            onClick={() =>
              handleRejectTransferOwnerHolder({
                remarks: remark,
              })
            }
            disabled={isPendingConfirmation}
            data-testid={'rejectTransferOwnerHolderBtn'}
            size={ButtonSize.SM}
          >
            {isPendingConfirmation ? (
              <div className="flex flex-row items-center gap-2">
                <Spinner fill="white" /> Rejecting..
              </div>
            ) : (
              'Confirm'
            )}
          </ButtonIcon>
        </div>
      </div>
    </>
  )
}

const renderRejectTransferOwner = (
  props: RejectTransferOwnerFormProps,
  { remark, setRemark }: ActionFormContext
) => {
  const { holder, prevBeneficiary, setFormActionNone } = props
  const { handleRejectTransferOwner, rejectTransferOwnerState } = props
  const isPendingConfirmation =
    rejectTransferOwnerState === FormState.PENDING_CONFIRMATION ||
    rejectTransferOwnerState === FormState.INITIALIZED

  return (
    <>
      <div
        className={`action-form-frame ${isPendingConfirmation ? 'opacity-[0.33] pointer-events-none' : ''}`}
      >
        <div className="editable-asset-title">
          <EditableAssetTitle
            role="Previous Owner"
            value={prevBeneficiary}
            isEditable={false}
          />
        </div>
        <div className="editable-asset-title">
          <EditableAssetTitle role="Holder" value={holder} isEditable={false} />
        </div>
        <div className="editable-asset-title">
          <EditableAssetTitle
            role="Remark"
            value="Remark"
            newValue={remark}
            onSetNewValue={setRemark}
            isEditable={true}
            isRemark={true}
            isSubmitted={isPendingConfirmation}
          />
        </div>
      </div>
      <div className="form-action-btn-outer-frame">
        <div className="form-action-btn-inner-frame">
          <Button
            className="!flex-1 !min-w-[188px] !max-w-[383px]"
            onClick={setFormActionNone}
            disabled={isPendingConfirmation}
            btnType="transparent"
            size={ButtonSize.SM}
          >
            Cancel
          </Button>

          <ButtonIcon
            className="!flex-1 !min-w-[188px] !max-w-[383px]"
            onClick={() =>
              handleRejectTransferOwner({
                remarks: remark,
              })
            }
            disabled={isPendingConfirmation}
            data-testid={'rejectTransferOwnerBtn'}
            size={ButtonSize.SM}
          >
            {isPendingConfirmation ? (
              <div className="flex flex-row items-center gap-2">
                <Spinner fill="white" /> Rejecting..
              </div>
            ) : (
              'Reject'
            )}
          </ButtonIcon>
        </div>
      </div>
    </>
  )
}

const renderRejectTransferHolder = (
  props: RejectTransferHolderFormProps,
  { remark, setRemark }: ActionFormContext
) => {
  const { beneficiary, prevHolder, setFormActionNone } = props
  const { handleRejectTransferHolder, rejectTransferHolderState } = props
  const isPendingConfirmation =
    rejectTransferHolderState === FormState.PENDING_CONFIRMATION ||
    rejectTransferHolderState === FormState.INITIALIZED

  return (
    <>
      <div
        className={`action-form-frame ${isPendingConfirmation ? 'opacity-[0.33] pointer-events-none' : ''}`}
      >
        <div className="editable-asset-title">
          <EditableAssetTitle
            role="Owner"
            value={beneficiary}
            isEditable={false}
          />
        </div>
        <div className="editable-asset-title">
          <EditableAssetTitle
            role="Previous Holder"
            value={prevHolder}
            isEditable={false}
          />
        </div>
        <div className="editable-asset-title">
          <EditableAssetTitle
            role="Remark"
            value="Remark"
            newValue={remark}
            onSetNewValue={setRemark}
            isEditable={true}
            isRemark={true}
            isSubmitted={isPendingConfirmation}
          />
        </div>
      </div>
      <div className="form-action-btn-outer-frame">
        <div className="form-action-btn-inner-frame">
          <Button
            className="!flex-1 !min-w-[188px] !max-w-[383px]"
            onClick={setFormActionNone}
            disabled={isPendingConfirmation}
            btnType="transparent"
            size={ButtonSize.SM}
          >
            Cancel
          </Button>

          <ButtonIcon
            className="!flex-1 !min-w-[188px] !max-w-[383px]"
            onClick={() =>
              handleRejectTransferHolder({
                remarks: remark,
              })
            }
            disabled={isPendingConfirmation}
            data-testid={'rejectTransferHolderBtn'}
            size={ButtonSize.SM}
          >
            {isPendingConfirmation ? (
              <div className="flex flex-row items-center gap-2">
                <Spinner fill="white" /> Rejecting..
              </div>
            ) : (
              'Reject'
            )}
          </ButtonIcon>
        </div>
      </div>
    </>
  )
}

const renderReturnToIssuer = (
  props: ReturnToIssuerFormProps,
  { remark, setRemark }: ActionFormContext
) => {
  const { setFormActionNone } = props
  const { handleReturnToIssuer, returnToIssuerState } = props
  const isPendingConfirmation =
    returnToIssuerState === FormState.PENDING_CONFIRMATION ||
    returnToIssuerState === FormState.INITIALIZED

  return (
    <>
      <div
        className={`justify-end action-form-frame ${isPendingConfirmation ? 'opacity-[0.33] pointer-events-none' : ''}`}
      >
        <div className="editable-asset-title max-w-[100%] lg:max-w-[383px]">
          <EditableAssetTitle
            role="Remark"
            value="Remark"
            newValue={remark}
            onSetNewValue={setRemark}
            isEditable={true}
            isRemark={true}
            isSubmitted={isPendingConfirmation}
          />
        </div>
      </div>
      <div className="form-action-btn-outer-frame">
        <div className="form-action-btn-inner-frame">
          <Button
            className="!flex-1 !min-w-[188px] !max-w-[383px]"
            onClick={setFormActionNone}
            disabled={isPendingConfirmation}
            data-testid={'cancelReturnToIssuerBtn'}
            btnType="transparent"
            size={ButtonSize.SM}
          >
            Cancel
          </Button>

          <ButtonIcon
            className="!flex-1 !min-w-[188px] !max-w-[383px]"
            onClick={() => handleReturnToIssuer({ remarks: remark })}
            disabled={isPendingConfirmation}
            data-testid={'returnToIssuerBtn'}
            size={ButtonSize.SM}
          >
            {isPendingConfirmation ? (
              <div className="flex flex-row items-center gap-2">
                <Spinner data-testid={'loader'} fill="white" />
                Returning..
              </div>
            ) : (
              'Return To Issuer'
            )}
          </ButtonIcon>
        </div>
      </div>
    </>
  )
}

const renderRejectReturnToIssuer = (
  props: RejectReturnToIssuerFormProps,
  { remark, setRemark }: ActionFormContext
) => {
  const { beneficiary, holder, setFormActionNone } = props
  const { restoreTokenState, handleRestoreToken } = props
  const isRestoreTokenPendingConfirmation =
    restoreTokenState === FormState.PENDING_CONFIRMATION ||
    restoreTokenState === FormState.INITIALIZED

  return (
    <>
      <div
        className={`action-form-frame ${isRestoreTokenPendingConfirmation ? 'opacity-[0.33] pointer-events-none' : ''}`}
      >
        <div className="editable-asset-title">
          <EditableAssetTitle
            role="Owner"
            value={beneficiary}
            isEditable={false}
          />
        </div>
        <div className="editable-asset-title">
          <EditableAssetTitle role="Holder" value={holder} isEditable={false} />
        </div>
        <div className="editable-asset-title">
          <EditableAssetTitle
            role="Remark"
            value="Remark"
            newValue={remark}
            onSetNewValue={setRemark}
            isEditable={true}
            isRemark={true}
            isSubmitted={isRestoreTokenPendingConfirmation}
          />
        </div>
      </div>
      <div className="form-action-btn-outer-frame">
        <div className="form-action-btn-inner-frame">
          <Button
            className="!flex-1 !min-w-[188px] !max-w-[383px]"
            onClick={setFormActionNone}
            disabled={isRestoreTokenPendingConfirmation}
            data-testid={'cancelReturnToIssuerBtn'}
            btnType="transparent"
            size={ButtonSize.SM}
          >
            Cancel
          </Button>

          <ButtonIcon
            className="!flex-1 !min-w-[188px] !max-w-[383px]"
            onClick={() => handleRestoreToken({ remarks: remark })}
            disabled={isRestoreTokenPendingConfirmation}
            data-testid={'rejectReturnToIssuerBtn'}
            size={ButtonSize.SM}
          >
            {isRestoreTokenPendingConfirmation ? (
              <div className="flex flex-row items-center gap-2">
                <Spinner data-testid={'loader'} fill="white" />
                Rejecting..
              </div>
            ) : (
              'Reject ETR Return'
            )}
          </ButtonIcon>
        </div>
      </div>
    </>
  )
}

const renderAcceptReturnToIssuer = (
  props: AcceptReturnToIssuerFormProps,
  { remark, setRemark }: ActionFormContext
) => {
  const { setFormActionNone } = props
  const { handleDestroyToken, destroyTokenState } = props
  const isDestroyTokenPendingConfirmation =
    destroyTokenState === FormState.PENDING_CONFIRMATION ||
    destroyTokenState === FormState.INITIALIZED

  return (
    <>
      <div
        className={`justify-end action-form-frame ${isDestroyTokenPendingConfirmation ? 'opacity-[0.33] pointer-events-none' : ''}`}
      >
        <div className="editable-asset-title max-w-[100%] lg:max-w-[383px]">
          <EditableAssetTitle
            role="Remark"
            value="Remark"
            newValue={remark}
            onSetNewValue={setRemark}
            isEditable={true}
            isRemark={true}
            isSubmitted={isDestroyTokenPendingConfirmation}
          />
        </div>
      </div>
      <div className="form-action-btn-outer-frame">
        <div className="form-action-btn-inner-frame">
          <Button
            className="!flex-1 !min-w-[188px] !max-w-[383px]"
            onClick={setFormActionNone}
            disabled={isDestroyTokenPendingConfirmation}
            data-testid={'cancelReturnToIssuerBtn'}
            btnType="transparent"
            size={ButtonSize.SM}
          >
            Cancel
          </Button>

          <ButtonIcon
            className="!flex-1 !min-w-[188px] !max-w-[383px]"
            onClick={() => handleDestroyToken({ remarks: remark })}
            disabled={isDestroyTokenPendingConfirmation}
            data-testid={'acceptReturnToIssuerBtn'}
            size={ButtonSize.SM}
          >
            {isDestroyTokenPendingConfirmation ? (
              <div className="flex flex-row items-center gap-2">
                <Spinner data-testid={'loader'} fill="white" />
                Accepting..
              </div>
            ) : (
              'Accept ETR Return'
            )}
          </ButtonIcon>
        </div>
      </div>
    </>
  )
}

const renderAcceptObligation = (
  props: AcceptObligationFormProps,
  { remark, setRemark }: ActionFormContext
) => {
  const { setFormActionNone } = props
  const { handleAcceptObligation, acceptObligationState } = props
  const isPendingConfirmation =
    acceptObligationState === FormState.PENDING_CONFIRMATION ||
    acceptObligationState === FormState.INITIALIZED

  return (
    <>
      <div
        className={`justify-end action-form-frame ${isPendingConfirmation ? 'opacity-[0.33] pointer-events-none' : ''}`}
      >
        <div className="editable-asset-title max-w-[100%] lg:max-w-[383px]">
          <EditableAssetTitle
            role="Remark"
            value="Remark"
            newValue={remark}
            onSetNewValue={setRemark}
            isEditable={true}
            isRemark={true}
            isSubmitted={isPendingConfirmation}
          />
        </div>
      </div>
      <div className="form-action-btn-outer-frame">
        <div className="form-action-btn-inner-frame">
          <Button
            className="!flex-1 !min-w-[188px] !max-w-[383px]"
            onClick={setFormActionNone}
            disabled={isPendingConfirmation}
            data-testid={'cancelAcceptObligationBtn'}
            btnType="transparent"
            size={ButtonSize.SM}
          >
            Cancel
          </Button>

          <ButtonIcon
            className="!flex-1 !min-w-[188px] !max-w-[383px]"
            onClick={() => handleAcceptObligation({ remarks: remark })}
            disabled={isPendingConfirmation}
            data-testid={'acceptObligationBtn'}
            size={ButtonSize.SM}
          >
            {isPendingConfirmation ? (
              <div className="flex flex-row items-center gap-2">
                <Spinner data-testid={'loader'} fill="white" />
                Accepting..
              </div>
            ) : (
              'Accept the bill'
            )}
          </ButtonIcon>
        </div>
      </div>
    </>
  )
}

const renderRejectObligation = (
  props: RejectObligationFormProps,
  { remark, setRemark }: ActionFormContext
) => {
  const { setFormActionNone } = props
  const { handleRejectObligation, rejectObligationState } = props
  const isPendingConfirmation =
    rejectObligationState === FormState.PENDING_CONFIRMATION ||
    rejectObligationState === FormState.INITIALIZED

  return (
    <>
      <div
        className={`justify-end action-form-frame ${isPendingConfirmation ? 'opacity-[0.33] pointer-events-none' : ''}`}
      >
        <div className="editable-asset-title max-w-[100%] lg:max-w-[383px]">
          <EditableAssetTitle
            role="Remark"
            value="Remark"
            newValue={remark}
            onSetNewValue={setRemark}
            isEditable={true}
            isRemark={true}
            isSubmitted={isPendingConfirmation}
          />
        </div>
      </div>
      <div className="form-action-btn-outer-frame">
        <div className="form-action-btn-inner-frame">
          <Button
            className="!flex-1 !min-w-[188px] !max-w-[383px]"
            onClick={setFormActionNone}
            disabled={isPendingConfirmation}
            data-testid={'cancelRejectObligationBtn'}
            btnType="transparent"
            size={ButtonSize.SM}
          >
            Cancel
          </Button>

          <ButtonIcon
            className="!flex-1 !min-w-[188px] !max-w-[383px]"
            onClick={() => handleRejectObligation({ remarks: remark })}
            disabled={isPendingConfirmation}
            data-testid={'rejectObligationBtn'}
            size={ButtonSize.SM}
          >
            {isPendingConfirmation ? (
              <div className="flex flex-row items-center gap-2">
                <Spinner data-testid={'loader'} fill="white" />
                Rejecting..
              </div>
            ) : (
              'Reject the bill'
            )}
          </ButtonIcon>
        </div>
      </div>
    </>
  )
}

const renderDischargeObligation = (
  props: DischargeObligationFormProps,
  { remark, setRemark }: ActionFormContext
) => {
  const { setFormActionNone } = props
  const { handleDischargeObligation, dischargeObligationState } = props
  const isPendingConfirmation =
    dischargeObligationState === FormState.PENDING_CONFIRMATION ||
    dischargeObligationState === FormState.INITIALIZED

  return (
    <>
      <div
        className={`justify-end action-form-frame ${isPendingConfirmation ? 'opacity-[0.33] pointer-events-none' : ''}`}
      >
        <div className="editable-asset-title max-w-[100%] lg:max-w-[383px]">
          <EditableAssetTitle
            role="Remark"
            value="Remark"
            newValue={remark}
            onSetNewValue={setRemark}
            isEditable={true}
            isRemark={true}
            isSubmitted={isPendingConfirmation}
          />
        </div>
      </div>
      <div className="form-action-btn-outer-frame">
        <div className="form-action-btn-inner-frame">
          <Button
            className="!flex-1 !min-w-[188px] !max-w-[383px]"
            onClick={setFormActionNone}
            disabled={isPendingConfirmation}
            data-testid={'cancelDischargeObligationBtn'}
            btnType="transparent"
            size={ButtonSize.SM}
          >
            Cancel
          </Button>

          <ButtonIcon
            className="!flex-1 !min-w-[188px] !max-w-[383px]"
            onClick={() => handleDischargeObligation({ remarks: remark })}
            disabled={isPendingConfirmation}
            data-testid={'dischargeObligationBtn'}
            size={ButtonSize.SM}
          >
            {isPendingConfirmation ? (
              <div className="flex flex-row items-center gap-2">
                <Spinner data-testid={'loader'} fill="white" />
                Discharging..
              </div>
            ) : (
              'Discharge the bill'
            )}
          </ButtonIcon>
        </div>
      </div>
    </>
  )
}

export const ActionForm: FunctionComponent<ActionFormProps> = props => {
  const {
    type,
    beneficiary,
    holder,
    prevBeneficiary,
    prevHolder,
    setFormActionNone,
    setShowEndorsementChain,
    refreshEndorsementChain,
    errorMessage,
  } = props
  const [remark, setRemark] = useState('')
  const { showOverlay } = useOverlayContext()

  // Additional state variables for different form types
  const [newHolder, setNewHolder] = useState(holder || '')
  const [newOwner, setNewOwner] = useState(beneficiary || '')
  const [newBeneficiary, setNewBeneficiary] = useState('')

  // Show the result overlay once the action's transaction confirms or fails.
  useEffect(() => {
    const result = getTransferOutcome(props, { newHolder, newOwner })
    if (!result) return
    const isConfirmed = result.state === FormState.CONFIRMED
    if (!isConfirmed && result.state !== FormState.ERROR) return

    if (isConfirmed && result.refreshOnSuccess) refreshEndorsementChain?.()
    showOverlay(
      showDocumentTransferMessage(
        isConfirmed ? result.successTitle : result.failedTitle,
        {
          isSuccess: isConfirmed,
          ...(isConfirmed ? result.confirmed : result.failed),
        },
        setShowEndorsementChain,
        errorMessage
      )
    )
    setFormActionNone()

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    props,
    showOverlay,
    setFormActionNone,
    beneficiary,
    holder,
    newHolder,
    newOwner,
    remark,
    prevBeneficiary,
    prevHolder,
    type,
  ])

  const ctx: ActionFormContext = {
    remark,
    setRemark,
    newHolder,
    setNewHolder,
    newOwner,
    setNewOwner,
    newBeneficiary,
    setNewBeneficiary,
  }

  switch (props.type) {
    case AssetManagementActions.TransferHolder:
      return renderTransferHolder(props, ctx)
    case AssetManagementActions.TransferOwner:
      return renderTransferOwner(props, ctx)
    case AssetManagementActions.TransferOwnerHolder:
      return renderTransferOwnerHolder(props, ctx)
    case AssetManagementActions.NominateBeneficiary:
      return renderNominateBeneficiary(props, ctx)
    case AssetManagementActions.EndorseBeneficiary:
      return renderEndorseBeneficiary(props, ctx)
    case AssetManagementActions.RejectTransferOwnerHolder:
      return renderRejectTransferOwnerHolder(props, ctx)
    case AssetManagementActions.RejectTransferOwner:
      return renderRejectTransferOwner(props, ctx)
    case AssetManagementActions.RejectTransferHolder:
      return renderRejectTransferHolder(props, ctx)
    case AssetManagementActions.ReturnToIssuer:
      return renderReturnToIssuer(props, ctx)
    case AssetManagementActions.RejectReturnToIssuer:
      return renderRejectReturnToIssuer(props, ctx)
    case AssetManagementActions.AcceptReturnToIssuer:
      return renderAcceptReturnToIssuer(props, ctx)
    case AssetManagementActions.AcceptObligation:
      return renderAcceptObligation(props, ctx)
    case AssetManagementActions.RejectObligation:
      return renderRejectObligation(props, ctx)
    case AssetManagementActions.DischargeObligation:
      return renderDischargeObligation(props, ctx)
    default:
      return null
  }
}
