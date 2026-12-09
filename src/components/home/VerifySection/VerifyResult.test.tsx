import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'
import VerifyResult from './VerifyResult'
import {
  ProviderContext,
  SIGNER_TYPE,
} from '../../common/contexts/providerContext'
import type { ProviderContextProps } from '../../common/contexts/providerContext'

// ─── Mocks ────────────────────────────────────────────────────────────────────

// Stub NetworkTooltip to avoid jsdom getBoundingClientRect side-effects
vi.mock('./NetworkTooltip', () => ({
  default: ({
    isVisible,
    position,
  }: {
    isVisible: boolean
    position: { top: number; left: number; width: number }
  }) =>
    isVisible ? (
      <div
        data-testid="network-tooltip"
        data-top={position.top}
        data-left={position.left}
        data-width={position.width}
      >
        Tooltip visible
      </div>
    ) : null,
}))

// Stub makeExplorerAddressURL so tests control the returned URL
vi.mock('./useVerify', async () => {
  const actual =
    await vi.importActual<typeof import('./useVerify')>('./useVerify')
  return { ...actual, makeExplorerAddressURL: vi.fn() }
})

// Stub AssetManagementApplication to avoid DocumentProvider context dependency
// Records its props so tests can drive setShowEndorsementChain.
const amaProps = vi.hoisted(() => [] as Record<string, unknown>[])
vi.mock('../../AssetManagementPanel/AssetManagementApplication', () => ({
  AssetManagementApplication: (props: Record<string, unknown>) => {
    amaProps.push(props)
    return (
      <div
        data-testid="asset-management-application"
        data-transferable={String(props.isTransferableDocument)}
        data-expired={String(props.isExpired)}
      />
    )
  },
}))

// Sibling renderers have their own suites; stub them to observe the choice.
vi.mock('./DocumentRenderer', () => ({
  default: ({ fileName }: { fileName: string }) => (
    <div data-testid="document-renderer">{fileName}</div>
  ),
}))
vi.mock('./CredentialTabs', () => ({
  default: ({ fileName }: { fileName: string }) => (
    <div data-testid="credential-tabs">{fileName}</div>
  ),
}))
vi.mock('./ObfuscatedMessage', () => ({
  default: () => <div data-testid="obfuscated-message" />,
}))
vi.mock('../../ConnectToBlockchain/Connected', () => ({
  default: ({ imgSrc }: { imgSrc: string }) => (
    <div data-testid="connected-wallet" data-img={imgSrc} />
  ),
}))

// Network boundaries: RPC calls for delegation, whitelist and ownerOf.
vi.mock('../../../gasless/checkDelegation', () => ({
  checkEIP7702Delegation: vi.fn(),
}))
vi.mock('../../../gasless/checkPaymasterWhitelist', () => ({
  checkPaymasterWhitelist: vi.fn(),
}))
const readContract = vi.hoisted(() => vi.fn())
vi.mock('viem', async () => {
  const actual = await vi.importActual<typeof import('viem')>('viem')
  return { ...actual, createPublicClient: vi.fn(() => ({ readContract })) }
})

import { makeExplorerAddressURL } from './useVerify'
import { checkEIP7702Delegation } from '../../../gasless/checkDelegation'
import { checkPaymasterWhitelist } from '../../../gasless/checkPaymasterWhitelist'
import {
  getPaymasterAddress,
  setPaymasterAddress,
  removePaymasterAddress,
} from '../../../gasless/paymasterStorage'

// ─── Helpers ──────────────────────────────────────────────────────────────────

const defaultProps = {
  fileName: 'test.tt',
  getGroupStatus: vi.fn().mockReturnValue('VALID' as const),
  onReset: vi.fn(),
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('VerifyResult', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(defaultProps.getGroupStatus).mockReturnValue('VALID')
    vi.mocked(makeExplorerAddressURL).mockReturnValue(undefined)
  })

  // ── Core content ───────────────────────────────────────────────────────────

  describe('core content', () => {
    it('renders the Upload New File button', () => {
      render(<VerifyResult {...defaultProps} />)
      expect(
        screen.getByRole('button', { name: /upload new file/i })
      ).toBeInTheDocument()
    })

    it('renders the "Issued by:" label', () => {
      render(<VerifyResult {...defaultProps} />)
      expect(screen.getByText('Issued by:')).toBeInTheDocument()
    })

    it('shows fileName when no issuer is provided', () => {
      render(<VerifyResult {...defaultProps} fileName="my-doc.tt" />)
      expect(screen.getByText('my-doc.tt')).toBeInTheDocument()
    })

    it('shows issuer instead of fileName when issuer is provided', () => {
      render(
        <VerifyResult
          {...defaultProps}
          fileName="doc.tt"
          issuer="EXAMPLE.COM"
        />
      )
      expect(screen.getByText('EXAMPLE.COM')).toBeInTheDocument()
      expect(screen.queryByText('doc.tt')).not.toBeInTheDocument()
    })

    it('renders all three verification check labels', () => {
      render(<VerifyResult {...defaultProps} />)
      expect(screen.getByText('Document has been issued')).toBeInTheDocument()
      expect(
        screen.getByText("Document's issuer has been identified")
      ).toBeInTheDocument()
      expect(
        screen.getByText('Document has not been tampered with')
      ).toBeInTheDocument()
    })
  })

  // ── Presentation envelope checks ───────────────────────────────────────────

  describe('presentation checks', () => {
    // Minimal shape: isVerifiablePresentation() routes on type + verifiableCredential.
    const presentation = {
      '@context': ['https://www.w3.org/ns/credentials/v2'],
      type: ['VerifiablePresentation'],
      verifiableCredential: [],
    }

    it('reports the envelope, not a document, and omits the issuance row', () => {
      render(<VerifyResult {...defaultProps} rawDocument={presentation} />)
      expect(
        screen.getByText('Presenter has been identified')
      ).toBeInTheDocument()
      expect(
        screen.getByText('Presentation has not been tampered with')
      ).toBeInTheDocument()
      // Issuance belongs to each embedded credential's own tab.
      expect(
        screen.queryByText('Document has been issued')
      ).not.toBeInTheDocument()
    })

    // A criterion-phrased label under a red cross asserts the opposite of the icon.
    it('states the failing verdict rather than the criterion it failed', () => {
      render(
        <VerifyResult
          {...defaultProps}
          rawDocument={presentation}
          getGroupStatus={vi.fn().mockReturnValue('INVALID' as const)}
        />
      )
      expect(
        screen.getByText('Presenter could not be identified')
      ).toBeInTheDocument()
      expect(
        screen.getByText('Presentation has been tampered with')
      ).toBeInTheDocument()
      expect(
        screen.queryByText('Presenter has been identified')
      ).not.toBeInTheDocument()
    })
  })

  // ── onReset ────────────────────────────────────────────────────────────────

  describe('onReset', () => {
    it('calls onReset when Upload New File is clicked', () => {
      const onReset = vi.fn()
      render(<VerifyResult {...defaultProps} onReset={onReset} />)
      fireEvent.click(screen.getByRole('button', { name: /upload new file/i }))
      expect(onReset).toHaveBeenCalledTimes(1)
    })
  })

  // ── Verification check icons ───────────────────────────────────────────────

  describe('verification check icons', () => {
    it('renders CheckCircle (green) icons when all checks are VALID', () => {
      vi.mocked(defaultProps.getGroupStatus).mockReturnValue('VALID')
      const { container } = render(<VerifyResult {...defaultProps} />)
      expect(
        container.querySelectorAll('path[stroke="#3AAF86"]').length
      ).toBeGreaterThan(0)
    })

    it('renders CrossCircle (red) icons when checks are INVALID', () => {
      vi.mocked(defaultProps.getGroupStatus).mockReturnValue('INVALID')
      const { container } = render(<VerifyResult {...defaultProps} />)
      expect(
        container.querySelectorAll('circle[stroke="#ef4444"]').length
      ).toBeGreaterThan(0)
    })
  })

  // ── Network card ───────────────────────────────────────────────────────────

  describe('network card', () => {
    it('does not render the network card when networkName is not provided', () => {
      render(<VerifyResult {...defaultProps} />)
      expect(
        screen.queryByText('Document verified on:')
      ).not.toBeInTheDocument()
    })

    it('renders the "Document verified on:" label when networkName is provided', () => {
      render(<VerifyResult {...defaultProps} networkName="Sepolia" />)
      expect(screen.getByText('Document verified on:')).toBeInTheDocument()
    })

    it('renders the network name in the field', () => {
      render(<VerifyResult {...defaultProps} networkName="Ethereum" />)
      expect(screen.getByText('Ethereum')).toBeInTheDocument()
    })

    it('renders the info (?) button when networkName is provided', () => {
      render(<VerifyResult {...defaultProps} networkName="Sepolia" />)
      expect(
        screen.getByRole('button', { name: /network info/i })
      ).toBeInTheDocument()
    })
  })

  // ── Tooltip ────────────────────────────────────────────────────────────────

  describe('tooltip', () => {
    it('is hidden by default', () => {
      render(<VerifyResult {...defaultProps} networkName="Sepolia" />)
      expect(screen.queryByTestId('network-tooltip')).not.toBeInTheDocument()
    })

    it('shows when hovering over the info button', () => {
      render(<VerifyResult {...defaultProps} networkName="Sepolia" />)
      fireEvent.mouseEnter(
        screen.getByRole('button', { name: /network info/i })
      )
      expect(screen.getByTestId('network-tooltip')).toBeInTheDocument()
    })

    it('hides when mouse leaves the info button', () => {
      render(<VerifyResult {...defaultProps} networkName="Sepolia" />)
      const infoBtn = screen.getByRole('button', { name: /network info/i })
      fireEvent.mouseEnter(infoBtn)
      expect(screen.getByTestId('network-tooltip')).toBeInTheDocument()
      fireEvent.mouseLeave(infoBtn)
      expect(screen.queryByTestId('network-tooltip')).not.toBeInTheDocument()
    })
  })

  // ── Tags ───────────────────────────────────────────────────────────────────

  describe('tags', () => {
    it('does not render tags section when tags array is empty', () => {
      render(<VerifyResult {...defaultProps} tags={[]} />)
      expect(screen.queryByText('OA')).not.toBeInTheDocument()
    })

    it('does not render tags section when tags prop is absent', () => {
      const { container } = render(<VerifyResult {...defaultProps} />)
      expect(container.querySelector('.vr-issue-tags')).not.toBeInTheDocument()
    })

    it('renders Transferable and Negotiable as primary tags', () => {
      const { container } = render(
        <VerifyResult {...defaultProps} tags={['Transferable', 'Negotiable']} />
      )
      expect(screen.getByText('Transferable')).toBeInTheDocument()
      expect(screen.getByText('Negotiable')).toBeInTheDocument()
      expect(container.querySelectorAll('.vr-tag--primary')).toHaveLength(2)
    })

    it('renders OA / TR V4 / TR V5 / W3C tags as secondary tags', () => {
      const { container } = render(
        <VerifyResult {...defaultProps} tags={['OA', 'TR V4', 'W3C VC V1.1']} />
      )
      expect(screen.getByText('OA')).toBeInTheDocument()
      expect(screen.getByText('TR V4')).toBeInTheDocument()
      expect(screen.getByText('W3C VC V1.1')).toBeInTheDocument()
      expect(container.querySelectorAll('.vr-tag--secondary')).toHaveLength(3)
    })

    it('renders a mix of primary and secondary tags', () => {
      const { container } = render(
        <VerifyResult
          {...defaultProps}
          tags={['Transferable', 'OA', 'TR V5']}
        />
      )
      expect(container.querySelectorAll('.vr-tag--primary')).toHaveLength(1)
      expect(container.querySelectorAll('.vr-tag--secondary')).toHaveLength(2)
    })
  })

  // ── NFT links section (isTransferable) ────────────────────────────────────

  describe('NFT links section', () => {
    it('does not render NFT links when isTransferable is false', () => {
      render(<VerifyResult {...defaultProps} isTransferable={false} />)
      expect(screen.queryByText('View NFT Registry')).not.toBeInTheDocument()
      expect(
        screen.queryByText('View Endorsement Chain')
      ).not.toBeInTheDocument()
    })

    it('renders View NFT Registry and View Endorsement Chain when isTransferable is true', () => {
      render(<VerifyResult {...defaultProps} isTransferable={true} />)
      expect(screen.getByText('View NFT Registry')).toBeInTheDocument()
      expect(screen.getByText('View Endorsement Chain')).toBeInTheDocument()
    })

    it('renders View NFT Registry as a plain div when no explorerUrl is resolved', () => {
      vi.mocked(makeExplorerAddressURL).mockReturnValue(undefined)
      render(
        <VerifyResult
          {...defaultProps}
          isTransferable={true}
          tokenRegistryAddress="0xabc"
          chainId="1"
        />
      )
      const el = screen.getByText('View NFT Registry')
      expect(el.tagName).not.toBe('A')
    })

    it('renders View NFT Registry as an <a> link when explorerUrl is resolved', () => {
      vi.mocked(makeExplorerAddressURL).mockReturnValue(
        'https://etherscan.io/address/0xabc'
      )
      render(
        <VerifyResult
          {...defaultProps}
          isTransferable={true}
          tokenRegistryAddress="0xabc"
          chainId="1"
        />
      )
      const link = screen.getByText('View NFT Registry')
      expect(link.tagName).toBe('A')
      expect(link).toHaveAttribute('href', 'https://etherscan.io/address/0xabc')
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    })

    it('calls onViewNftRegistry when clicking the plain-div NFT link', () => {
      const onViewNftRegistry = vi.fn()
      vi.mocked(makeExplorerAddressURL).mockReturnValue(undefined)
      render(
        <VerifyResult
          {...defaultProps}
          isTransferable={true}
          onViewNftRegistry={onViewNftRegistry}
        />
      )
      fireEvent.click(screen.getByText('View NFT Registry'))
      expect(onViewNftRegistry).toHaveBeenCalledTimes(1)
    })

    it('calls onViewEndorsementChain when clicking View Endorsement Chain', () => {
      const onViewEndorsementChain = vi.fn()
      render(
        <VerifyResult
          {...defaultProps}
          isTransferable={true}
          onViewEndorsementChain={onViewEndorsementChain}
        />
      )
      fireEvent.click(screen.getByText('View Endorsement Chain'))
      expect(onViewEndorsementChain).toHaveBeenCalledTimes(1)
    })
  })

  // ── Divider ────────────────────────────────────────────────────────────────

  describe('divider', () => {
    it('does not render the divider when isTransferable is false', () => {
      const { container } = render(
        <VerifyResult {...defaultProps} isTransferable={false} />
      )
      expect(container.querySelector('.vr-divider')).not.toBeInTheDocument()
    })

    it('renders the divider when isTransferable is true', () => {
      const { container } = render(
        <VerifyResult {...defaultProps} isTransferable={true} />
      )
      expect(container.querySelector('.vr-divider')).toBeInTheDocument()
    })
  })

  // ── Owner / Holder section ─────────────────────────────────────────────────

  describe('Owner / Holder section', () => {
    it('does not render Owner/Holder when isTransferable is false', () => {
      render(<VerifyResult {...defaultProps} isTransferable={false} />)
      expect(screen.queryByText('Owner:')).not.toBeInTheDocument()
      expect(screen.queryByText('Holder:')).not.toBeInTheDocument()
    })

    it('renders NFT links when isTransferable is true', () => {
      render(<VerifyResult {...defaultProps} isTransferable={true} />)
      // Owner and Holder labels are rendered by AssetManagementApplication, not VerifyResult
      // VerifyResult shows NFT links when transferable
      expect(screen.getByText('View NFT Registry')).toBeInTheDocument()
      expect(screen.getByText('View Endorsement Chain')).toBeInTheDocument()
    })
  })

  // ── Connect Wallet footer ──────────────────────────────────────────────────

  describe('Asset Management Application', () => {
    it('does not render AssetManagementApplication when isTransferable is false', () => {
      render(<VerifyResult {...defaultProps} isTransferable={false} />)
      // AssetManagementApplication should not be rendered
      expect(screen.queryByText(/Connect Wallet/i)).not.toBeInTheDocument()
    })

    // Note: Testing AssetManagementApplication rendering requires DocumentProvider context
    // which is complex to set up. The component integration is tested in higher-level tests.
  })

  // ── Tooltip positioning and keyboard access ───────────────────────────────

  describe('tooltip positioning', () => {
    const rect = (left: number) =>
      ({
        left,
        width: 24,
        bottom: 100,
        top: 76,
        right: left + 24,
        height: 24,
        x: left,
        y: 76,
        toJSON: () => ({}),
      }) as DOMRect

    it('right-aligns the tooltip under the button when it fits', () => {
      render(<VerifyResult {...defaultProps} networkName="Sepolia" />)
      const btn = screen.getByRole('button', { name: /network info/i })
      vi.spyOn(btn, 'getBoundingClientRect').mockReturnValue(rect(500))
      fireEvent.mouseEnter(btn)
      const tip = screen.getByTestId('network-tooltip')
      expect(tip).toHaveAttribute('data-left', String(500 - 280 + 24))
      expect(tip).toHaveAttribute('data-top', '108')
      expect(tip).toHaveAttribute('data-width', '280')
    })

    it('clamps to the left padding when it would overflow the left edge', () => {
      render(<VerifyResult {...defaultProps} networkName="Sepolia" />)
      const btn = screen.getByRole('button', { name: /network info/i })
      vi.spyOn(btn, 'getBoundingClientRect').mockReturnValue(rect(0))
      fireEvent.mouseEnter(btn)
      expect(screen.getByTestId('network-tooltip')).toHaveAttribute(
        'data-left',
        '8'
      )
    })

    it('clamps to the right edge when it would overflow the viewport', () => {
      render(<VerifyResult {...defaultProps} networkName="Sepolia" />)
      const btn = screen.getByRole('button', { name: /network info/i })
      vi.spyOn(btn, 'getBoundingClientRect').mockReturnValue(
        rect(window.innerWidth + 500)
      )
      fireEvent.mouseEnter(btn)
      expect(screen.getByTestId('network-tooltip')).toHaveAttribute(
        'data-left',
        String(window.innerWidth - 280 - 8)
      )
    })

    it('shows on focus and hides on blur', () => {
      render(<VerifyResult {...defaultProps} networkName="Sepolia" />)
      const btn = screen.getByRole('button', { name: /network info/i })
      fireEvent.focus(btn)
      expect(screen.getByTestId('network-tooltip')).toBeInTheDocument()
      fireEvent.blur(btn)
      expect(screen.queryByTestId('network-tooltip')).not.toBeInTheDocument()
    })
  })

  // ── Provider-driven behaviour ─────────────────────────────────────────────

  const ACCOUNT = '0x1111111111111111111111111111111111111111'
  const PAYMASTER = '0x2222222222222222222222222222222222222222'
  const ESCROW = '0x3333333333333333333333333333333333333333'
  const REGISTRY = '0x4444444444444444444444444444444444444444'
  // An unsupported chain id, so getRpcUrl resolves only via the stubbed env var.
  const CHAIN = '424242'
  const RPC = 'http://rpc.test'

  const makeContext = (
    overrides: Partial<ProviderContextProps> = {}
  ): ProviderContextProps => ({
    providerType: SIGNER_TYPE.NONE,
    upgradeToMetaMaskSigner: vi.fn(),
    upgradeToMagicSigner: vi.fn(),
    changeNetwork: vi.fn(),
    reloadNetwork: vi.fn(),
    supportedChainInfoObjects: [],
    currentChainId: undefined,
    provider: undefined,
    providerOrSigner: undefined,
    account: undefined,
    networkChangeLoading: false,
    setNetworkChangeLoading: vi.fn(),
    disconnectWallet: vi.fn(),
    ...overrides,
  })

  type Props = Parameters<typeof VerifyResult>[0]

  const renderWithProvider = (
    props: Partial<Props>,
    ctx: Partial<ProviderContextProps> = {}
  ) => {
    const value = makeContext(ctx)
    const ui = (p: Partial<Props>, v: ProviderContextProps) => (
      <ProviderContext.Provider value={v}>
        <VerifyResult {...defaultProps} {...p} />
      </ProviderContext.Provider>
    )
    const utils = render(ui(props, value))
    return {
      ...utils,
      value,
      rerenderWith: (
        p: Partial<Props>,
        c: Partial<ProviderContextProps> = {}
      ) => utils.rerender(ui(p, makeContext(c))),
    }
  }

  describe('network switching', () => {
    it('switches to the document chain for a transferable record on another chain', () => {
      const { value } = renderWithProvider(
        { isTransferable: true, chainId: '0xaa36a7' },
        { currentChainId: '1' as ProviderContextProps['currentChainId'] }
      )
      expect(value.changeNetwork).toHaveBeenCalledWith('11155111')
    })

    it('switches for an obligation record with no current chain', () => {
      const { value } = renderWithProvider({
        isObligation: true,
        chainId: '137',
      })
      expect(value.changeNetwork).toHaveBeenCalledWith('137')
    })

    it('does not switch when already on the document chain', () => {
      const { value } = renderWithProvider(
        { isTransferable: true, chainId: '137' },
        { currentChainId: '137' as ProviderContextProps['currentChainId'] }
      )
      expect(value.changeNetwork).not.toHaveBeenCalled()
    })

    it('does not switch for a non-transferable document', () => {
      const { value } = renderWithProvider(
        { chainId: '137' },
        { currentChainId: '1' as ProviderContextProps['currentChainId'] }
      )
      expect(value.changeNetwork).not.toHaveBeenCalled()
    })

    it('does not switch when the document has no chain', () => {
      const { value } = renderWithProvider({ isTransferable: true })
      expect(value.changeNetwork).not.toHaveBeenCalled()
    })
  })

  describe('connected wallet badge', () => {
    it('shows the MetaMask icon for a MetaMask account', () => {
      renderWithProvider(
        { networkName: 'Sepolia' },
        { providerType: SIGNER_TYPE.METAMASK, account: ACCOUNT }
      )
      expect(screen.getByTestId('connected-wallet')).toHaveAttribute(
        'data-img',
        '/images/wallet.png'
      )
    })

    it('shows the Magic icon for a Magic account', () => {
      renderWithProvider(
        { networkName: 'Sepolia' },
        { providerType: SIGNER_TYPE.MAGIC, account: ACCOUNT }
      )
      expect(screen.getByTestId('connected-wallet')).toHaveAttribute(
        'data-img',
        '/images/magic_link.svg'
      )
    })

    it('shows no badge for an identity-only provider', () => {
      renderWithProvider(
        { networkName: 'Sepolia' },
        { providerType: SIGNER_TYPE.IDENTITY, account: ACCOUNT }
      )
      expect(screen.queryByTestId('connected-wallet')).not.toBeInTheDocument()
    })

    it('shows no badge when no account is connected', () => {
      renderWithProvider(
        { networkName: 'Sepolia' },
        { providerType: SIGNER_TYPE.METAMASK }
      )
      expect(screen.queryByTestId('connected-wallet')).not.toBeInTheDocument()
    })
  })

  // ── Asset management variants ─────────────────────────────────────────────

  describe('asset management variants', () => {
    it('renders the non-transferable footer with isExpired coerced to a boolean', () => {
      render(<VerifyResult {...defaultProps} />)
      const ama = screen.getByTestId('asset-management-application')
      expect(ama).toHaveAttribute('data-transferable', 'false')
      expect(ama).toHaveAttribute('data-expired', 'false')
    })

    it('renders the transferable panel when registry and token are known', () => {
      render(
        <VerifyResult
          {...defaultProps}
          isTransferable
          tokenRegistryAddress={REGISTRY}
          tokenId="1"
          chainId="137"
          isExpired
        />
      )
      const ama = screen.getByTestId('asset-management-application')
      expect(ama).toHaveAttribute('data-transferable', 'true')
      expect(ama).toHaveAttribute('data-expired', 'true')
    })

    it('renders no panel for a transferable record missing its token id', () => {
      render(
        <VerifyResult
          {...defaultProps}
          isTransferable
          tokenRegistryAddress={REGISTRY}
        />
      )
      expect(
        screen.queryByTestId('asset-management-application')
      ).not.toBeInTheDocument()
    })

    it('opens the endorsement chain only when the panel asks to show it', () => {
      const onViewEndorsementChain = vi.fn()
      render(
        <VerifyResult
          {...defaultProps}
          isTransferable
          tokenRegistryAddress={REGISTRY}
          tokenId="1"
          onViewEndorsementChain={onViewEndorsementChain}
        />
      )
      const setShow = amaProps.at(-1)!.setShowEndorsementChain as (
        show: boolean
      ) => void
      setShow(false)
      expect(onViewEndorsementChain).not.toHaveBeenCalled()
      setShow(true)
      expect(onViewEndorsementChain).toHaveBeenCalledTimes(1)
    })

    it('ignores a request to show the endorsement chain with no handler', () => {
      render(
        <VerifyResult
          {...defaultProps}
          isTransferable
          tokenRegistryAddress={REGISTRY}
          tokenId="1"
        />
      )
      const setShow = amaProps.at(-1)!.setShowEndorsementChain as (
        show: boolean
      ) => void
      expect(() => setShow(true)).not.toThrow()
    })

    it('renders the obligation panel once the wallet is on the document chain', () => {
      const onViewEndorsementChain = vi.fn()
      renderWithProvider(
        {
          isObligation: true,
          tokenRegistryAddress: REGISTRY,
          tokenId: '1',
          chainId: '137',
          onViewEndorsementChain,
        },
        { currentChainId: '137' as ProviderContextProps['currentChainId'] }
      )
      const ama = screen.getByTestId('asset-management-application')
      expect(ama).toHaveAttribute('data-transferable', 'true')
      const setShow = amaProps.at(-1)!.setShowEndorsementChain as (
        show: boolean
      ) => void
      setShow(false)
      expect(onViewEndorsementChain).not.toHaveBeenCalled()
      setShow(true)
      expect(onViewEndorsementChain).toHaveBeenCalledTimes(1)
    })

    it('ignores an obligation request to show the chain with no handler', () => {
      renderWithProvider(
        {
          isObligation: true,
          tokenRegistryAddress: REGISTRY,
          tokenId: '1',
          chainId: '137',
        },
        { currentChainId: '137' as ProviderContextProps['currentChainId'] }
      )
      const setShow = amaProps.at(-1)!.setShowEndorsementChain as (
        show: boolean
      ) => void
      expect(() => setShow(true)).not.toThrow()
    })

    it('withholds the obligation panel while the wallet is on another chain', () => {
      renderWithProvider(
        {
          isObligation: true,
          tokenRegistryAddress: REGISTRY,
          tokenId: '1',
          chainId: '137',
        },
        { currentChainId: '1' as ProviderContextProps['currentChainId'] }
      )
      expect(
        screen.queryByTestId('asset-management-application')
      ).not.toBeInTheDocument()
      expect(screen.getByText('View NFT Registry')).toBeInTheDocument()
    })

    it('disables the NFT registry button when there is no handler or URL', () => {
      render(<VerifyResult {...defaultProps} isTransferable />)
      expect(
        screen.getByRole('button', { name: 'View NFT Registry' })
      ).toBeDisabled()
    })
  })

  // ── Document rendering ────────────────────────────────────────────────────

  describe('document rendering', () => {
    const presentation = {
      type: ['VerifiablePresentation'],
      verifiableCredential: [],
    }

    it('renders nothing below the card without a raw document', () => {
      render(<VerifyResult {...defaultProps} />)
      expect(screen.queryByTestId('document-renderer')).not.toBeInTheDocument()
      expect(screen.queryByTestId('credential-tabs')).not.toBeInTheDocument()
      expect(screen.queryByTestId('obfuscated-message')).not.toBeInTheDocument()
    })

    it('renders a single document through DocumentRenderer', () => {
      render(
        <VerifyResult {...defaultProps} rawDocument={{ data: 'credential' }} />
      )
      expect(screen.getByTestId('document-renderer')).toHaveTextContent(
        'test.tt'
      )
      expect(screen.getByTestId('obfuscated-message')).toBeInTheDocument()
      expect(screen.queryByTestId('credential-tabs')).not.toBeInTheDocument()
    })

    it('renders a presentation as credential tabs with envelope-only checks', () => {
      render(<VerifyResult {...defaultProps} rawDocument={presentation} />)
      expect(screen.getByTestId('credential-tabs')).toBeInTheDocument()
      expect(screen.queryByTestId('document-renderer')).not.toBeInTheDocument()
      expect(screen.getByText('Presented by:')).toBeInTheDocument()
      expect(
        screen.getByText("Presenter's identity has been identified")
      ).toBeInTheDocument()
      expect(
        screen.getByText('Presentation has not been tampered with')
      ).toBeInTheDocument()
      expect(
        screen.queryByText('Document has been issued')
      ).not.toBeInTheDocument()
      expect(defaultProps.getGroupStatus).not.toHaveBeenCalledWith(
        'DOCUMENT_STATUS'
      )
    })

    it('marks W3C VP tags with the presentation style and Obligation as primary', () => {
      const { container } = render(
        <VerifyResult
          {...defaultProps}
          tags={['W3C VP V2.0', 'Obligation', '2 Credentials']}
        />
      )
      expect(container.querySelectorAll('.vr-tag--presentation')).toHaveLength(
        1
      )
      expect(container.querySelectorAll('.vr-tag--primary')).toHaveLength(1)
      expect(container.querySelectorAll('.vr-tag--secondary')).toHaveLength(1)
    })

    it('records each check status on its row', () => {
      vi.mocked(defaultProps.getGroupStatus).mockImplementation(type =>
        type === 'DOCUMENT_STATUS' ? 'INVALID' : 'VALID'
      )
      render(<VerifyResult {...defaultProps} />)
      expect(screen.getByTestId('check-document_status')).toHaveAttribute(
        'data-status',
        'INVALID'
      )
      expect(screen.getByTestId('check-issuer_identity')).toHaveAttribute(
        'data-status',
        'VALID'
      )
    })

    it('shows the invalid attachments banner only when there are some', () => {
      const { rerender } = render(
        <VerifyResult {...defaultProps} invalidAttachments={[]} />
      )
      expect(
        screen.queryByText('Unable To Load Attachment')
      ).not.toBeInTheDocument()
      rerender(
        <VerifyResult
          {...defaultProps}
          invalidAttachments={[
            { filename: 'a.pdf', data: '', type: 'application/pdf' },
          ]}
        />
      )
      expect(screen.getByText('Unable To Load Attachment')).toBeInTheDocument()
    })
  })

  // ── Gasless (EIP-7702 + paymaster) ────────────────────────────────────────

  describe('gasless banner', () => {
    const gaslessProps: Partial<Props> = {
      isTransferable: true,
      chainId: CHAIN,
      tokenRegistryAddress: REGISTRY,
      tokenId: '1',
    }
    const walletCtx: Partial<ProviderContextProps> = {
      account: ACCOUNT,
      providerType: SIGNER_TYPE.METAMASK,
      currentChainId: CHAIN as ProviderContextProps['currentChainId'],
    }

    const paymasterInput = () =>
      screen.findByRole('textbox', { name: 'Paymaster address' })

    beforeEach(() => {
      vi.stubEnv(`VITE_RPC_URL_${CHAIN}`, RPC)
      vi.mocked(checkEIP7702Delegation).mockResolvedValue(true)
      readContract.mockResolvedValue(ESCROW)
      vi.mocked(checkPaymasterWhitelist).mockResolvedValue({
        isCallerAuthorized: true,
        isTitleEscrowAuthorized: true,
      })
      removePaymasterAddress(ACCOUNT)
      amaProps.length = 0
    })

    afterEach(() => {
      vi.unstubAllEnvs()
      removePaymasterAddress(ACCOUNT)
    })

    it('stays hidden when the wallet is not delegated', async () => {
      vi.mocked(checkEIP7702Delegation).mockResolvedValue(false)
      const { container } = renderWithProvider(gaslessProps, walletCtx)
      await waitFor(() =>
        expect(checkEIP7702Delegation).toHaveBeenCalledWith(ACCOUNT, RPC)
      )
      expect(
        screen.queryByRole('textbox', { name: 'Paymaster address' })
      ).not.toBeInTheDocument()
      expect(
        (container.querySelector('.vr-card-header') as HTMLElement).style
          .justifyContent
      ).toBe('flex-end')
    })

    it('skips the delegation check without an account, chain or RPC URL', () => {
      renderWithProvider(gaslessProps)
      renderWithProvider({ ...gaslessProps, chainId: undefined }, walletCtx)
      renderWithProvider({ ...gaslessProps, chainId: '999999' }, walletCtx)
      expect(checkEIP7702Delegation).not.toHaveBeenCalled()
    })

    it('skips the delegation check for obligation records', () => {
      renderWithProvider(
        { ...gaslessProps, isTransferable: false, isObligation: true },
        walletCtx
      )
      expect(checkEIP7702Delegation).not.toHaveBeenCalled()
    })

    it('prompts for a paymaster address for a delegated wallet', async () => {
      const { container } = renderWithProvider(gaslessProps, walletCtx)
      const input = await paymasterInput()
      expect(input).toHaveValue('')
      expect(input).toHaveAttribute('aria-invalid', 'false')
      expect(input).not.toHaveAttribute('aria-describedby')
      expect(
        (container.querySelector('.vr-card-header') as HTMLElement).style
          .justifyContent
      ).toBe('')
    })

    it('flags an invalid address and clears the error when emptied', async () => {
      renderWithProvider(gaslessProps, walletCtx)
      const input = await paymasterInput()
      fireEvent.change(input, { target: { value: 'not-an-address' } })
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Invalid Paymaster Address'
      )
      expect(input).toHaveAttribute('aria-invalid', 'true')
      expect(input).toHaveAttribute(
        'aria-describedby',
        'gasless-paymaster-error'
      )
      fireEvent.change(input, { target: { value: '   ' } })
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(input).toHaveAttribute('aria-invalid', 'false')
    })

    it('verifies a whitelisted paymaster, saves it and shows success', async () => {
      renderWithProvider(gaslessProps, walletCtx)
      const input = await paymasterInput()
      fireEvent.change(input, { target: { value: `  ${PAYMASTER}  ` } })
      expect(
        await screen.findByText(/This wallet has Pay-on-Behalf enabled/)
      ).toBeInTheDocument()
      expect(readContract).toHaveBeenCalledWith(
        expect.objectContaining({
          address: REGISTRY,
          functionName: 'ownerOf',
          args: [1n],
        })
      )
      expect(checkPaymasterWhitelist).toHaveBeenCalledWith(
        PAYMASTER,
        ACCOUNT,
        ESCROW,
        RPC
      )
      expect(getPaymasterAddress(ACCOUNT)).toBe(PAYMASTER)
    })

    it('disables the input while the paymaster is being checked', async () => {
      let resolveOwner: (v: string) => void = () => {}
      readContract.mockReturnValue(
        new Promise<string>(r => {
          resolveOwner = r
        })
      )
      renderWithProvider(gaslessProps, walletCtx)
      const input = await paymasterInput()
      fireEvent.change(input, { target: { value: PAYMASTER } })
      await waitFor(() => expect(input).toBeDisabled())
      await act(async () => resolveOwner(ESCROW))
      expect(
        await screen.findByText(/This wallet has Pay-on-Behalf enabled/)
      ).toBeInTheDocument()
    })

    it('rejects and clears a paymaster that is not whitelisted', async () => {
      setPaymasterAddress(ACCOUNT, PAYMASTER)
      vi.mocked(checkPaymasterWhitelist).mockResolvedValue({
        isCallerAuthorized: true,
        isTitleEscrowAuthorized: false,
      })
      renderWithProvider(gaslessProps, walletCtx)
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'This address is not applicable to you'
      )
      expect(getPaymasterAddress(ACCOUNT)).toBeNull()
    })

    it('reports a network error when the whitelist check throws', async () => {
      vi.mocked(checkPaymasterWhitelist).mockRejectedValue(new Error('rpc'))
      renderWithProvider(gaslessProps, walletCtx)
      fireEvent.change(await paymasterInput(), {
        target: { value: PAYMASTER },
      })
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Network error — please try again.'
      )
    })

    it('reports an on-chain lookup failure when ownerOf rejects', async () => {
      readContract.mockRejectedValue(new Error('revert'))
      renderWithProvider(gaslessProps, walletCtx)
      fireEvent.change(await paymasterInput(), {
        target: { value: PAYMASTER },
      })
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Could not look up this document on-chain — please check the network.'
      )
      expect(checkPaymasterWhitelist).not.toHaveBeenCalled()
    })

    it('reports a malformed token id', async () => {
      renderWithProvider(
        { ...gaslessProps, tokenId: 'not-a-number' },
        walletCtx
      )
      fireEvent.change(await paymasterInput(), {
        target: { value: PAYMASTER },
      })
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'This document has a malformed token ID.'
      )
      expect(readContract).not.toHaveBeenCalled()
    })

    it('reports missing document information', async () => {
      renderWithProvider(
        { ...gaslessProps, tokenRegistryAddress: undefined },
        walletCtx
      )
      fireEvent.change(await paymasterInput(), {
        target: { value: PAYMASTER },
      })
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Document information missing — cannot verify paymaster.'
      )
    })

    it('reports a network error when the RPC URL disappears before checking', async () => {
      renderWithProvider(gaslessProps, walletCtx)
      const input = await paymasterInput()
      vi.unstubAllEnvs()
      fireEvent.change(input, { target: { value: PAYMASTER } })
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Network error — please try again.'
      )
      expect(readContract).not.toHaveBeenCalled()
    })

    it('auto-verifies a stored paymaster once delegation is confirmed', async () => {
      setPaymasterAddress(ACCOUNT, PAYMASTER)
      renderWithProvider(gaslessProps, walletCtx)
      expect(
        await screen.findByText(/This wallet has Pay-on-Behalf enabled/)
      ).toBeInTheDocument()
      expect(checkPaymasterWhitelist).toHaveBeenCalledWith(
        PAYMASTER,
        ACCOUNT,
        ESCROW,
        RPC
      )
    })

    it('does not verify a stored value that is not an address', async () => {
      setPaymasterAddress(ACCOUNT, 'not-an-address')
      renderWithProvider(gaslessProps, walletCtx)
      expect(await paymasterInput()).toHaveValue('not-an-address')
      expect(readContract).not.toHaveBeenCalled()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('ignores a delegation result that arrives after the wallet changed', async () => {
      let resolveFirst: (v: boolean) => void = () => {}
      vi.mocked(checkEIP7702Delegation)
        .mockReturnValueOnce(
          new Promise<boolean>(r => {
            resolveFirst = r
          })
        )
        .mockResolvedValue(false)
      const { rerenderWith } = renderWithProvider(gaslessProps, walletCtx)
      rerenderWith(gaslessProps, {
        ...walletCtx,
        account: '0x5555555555555555555555555555555555555555',
      })
      await waitFor(() =>
        expect(checkEIP7702Delegation).toHaveBeenCalledTimes(2)
      )
      await act(async () => resolveFirst(true))
      expect(
        screen.queryByRole('textbox', { name: 'Paymaster address' })
      ).not.toBeInTheDocument()
    })

    it('resets the banner when the wallet disconnects', async () => {
      const { rerenderWith } = renderWithProvider(gaslessProps, walletCtx)
      await paymasterInput()
      rerenderWith(gaslessProps, { ...walletCtx, account: undefined })
      expect(
        screen.queryByRole('textbox', { name: 'Paymaster address' })
      ).not.toBeInTheDocument()
    })
  })
})
