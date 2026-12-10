import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import ConnectToMagicLink, { ConnectToMagicLinkModelComponent } from './index'
import { SIGNER_TYPE } from '../common/contexts/providerContext'

const mockUseProviderContext = vi.fn()
const mockUpgradeToMagicSigner = vi.fn()
const mockDisconnectWallet = vi.fn()
const mockTrackWalletConnected = vi.fn()
const mockTrackWalletConnectFailed = vi.fn()
const mockTrackWalletDisconnected = vi.fn()

vi.mock('../common/contexts/providerContext', async () => {
  const actual = await vi.importActual('../common/contexts/providerContext')
  return {
    ...actual,
    useProviderContext: () => mockUseProviderContext(),
  }
})

vi.mock('../../utils/analytics', () => ({
  trackWalletConnected: (...args: unknown[]) =>
    mockTrackWalletConnected(...args),
  trackWalletConnectFailed: (...args: unknown[]) =>
    mockTrackWalletConnectFailed(...args),
  trackWalletDisconnected: (...args: unknown[]) =>
    mockTrackWalletDisconnected(...args),
}))

vi.mock('../../utils/magicWallet', () => ({
  getMagicLinkIconSrc: () => '/icons/magic.svg',
}))

vi.mock('../ConnectToBlockchain/Connected', () => ({
  default: ({ imgSrc }: { imgSrc: string }) => (
    <div data-testid="connected-component" data-img={imgSrc} />
  ),
}))

const ACCOUNT = '0x1111111111111111111111111111111111111111'

const setProvider = (overrides: Record<string, unknown> = {}) =>
  mockUseProviderContext.mockReturnValue({
    providerType: SIGNER_TYPE.NONE,
    account: undefined,
    upgradeToMagicSigner: mockUpgradeToMagicSigner,
    disconnectWallet: mockDisconnectWallet,
    ...overrides,
  })

const clickConnect = () =>
  fireEvent.click(screen.getByTestId('connectToMagicLink'))

describe('ConnectToMagicLink', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setProvider()
  })

  it('shows the connect button with the Magic icon when not connected', () => {
    render(<ConnectToMagicLink />)

    expect(screen.getByText('Connect with Magic Link')).toBeInTheDocument()
    expect(screen.getByAltText('Magic Link')).toHaveAttribute(
      'src',
      '/icons/magic.svg'
    )
    expect(screen.queryByTestId('connected-component')).not.toBeInTheDocument()
  })

  it('shows the connected card when signed in with Magic', () => {
    setProvider({ providerType: SIGNER_TYPE.MAGIC, account: ACCOUNT })

    render(<ConnectToMagicLink />)

    expect(screen.getByTestId('connected-component')).toHaveAttribute(
      'data-img',
      '/icons/magic.svg'
    )
    expect(screen.queryByTestId('connectToMagicLink')).not.toBeInTheDocument()
  })

  it('connects, tracks success and shows "Connecting..." meanwhile', async () => {
    let finish: () => void = () => {}
    mockUpgradeToMagicSigner.mockReturnValue(
      new Promise<void>(resolve => {
        finish = resolve
      })
    )

    render(<ConnectToMagicLink />)
    clickConnect()

    expect(screen.getByText('Connecting...')).toBeInTheDocument()
    expect(screen.getByTestId('connectToMagicLink')).toBeDisabled()

    finish()
    await waitFor(() =>
      expect(screen.getByText('Connect with Magic Link')).toBeInTheDocument()
    )
    expect(mockTrackWalletConnected).toHaveBeenCalledWith('magic_link')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it.each([
    [{ code: 4001 }, 'Connection request was rejected.'],
    [
      { code: -32002 },
      'A wallet request is already pending. Please complete it first.',
    ],
    [new Error('Magic popup closed'), 'Magic popup closed'],
    [{ code: 123 }, 'Unable to connect with Magic Link.'],
    [{ code: '4001' }, 'Unable to connect with Magic Link.'],
    ['boom', 'Unable to connect with Magic Link.'],
    [null, 'Unable to connect with Magic Link.'],
  ])('shows a readable error for %j', async (error, expected) => {
    mockUpgradeToMagicSigner.mockRejectedValue(error)

    render(<ConnectToMagicLink />)
    clickConnect()

    expect(await screen.findByRole('alert')).toHaveTextContent(expected)
    expect(mockTrackWalletConnectFailed).toHaveBeenCalledWith(
      'magic_link',
      expected
    )
    expect(mockTrackWalletConnected).not.toHaveBeenCalled()
    expect(screen.getByTestId('connectToMagicLink')).not.toBeDisabled()
  })

  it('clears a previous error when retrying', async () => {
    mockUpgradeToMagicSigner.mockRejectedValueOnce({ code: 4001 })
    render(<ConnectToMagicLink />)
    clickConnect()
    await screen.findByRole('alert')

    mockUpgradeToMagicSigner.mockResolvedValueOnce(undefined)
    clickConnect()

    await waitFor(() =>
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    )
  })
})

describe('ConnectToMagicLinkModelComponent', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setProvider()
  })

  it('shows only the connect button when nothing is connected', () => {
    render(<ConnectToMagicLinkModelComponent showOnNewConnectWarningMessage />)

    expect(screen.getByTestId('connectToMagicLink')).toBeInTheDocument()
    expect(screen.queryByText('Connected as:')).not.toBeInTheDocument()
    expect(screen.queryByTestId('disconnect-magic')).not.toBeInTheDocument()
    expect(screen.queryByAltText('Warning')).not.toBeInTheDocument()
  })

  it('warns about logging out of MetaMask when another wallet is connected', () => {
    setProvider({ providerType: SIGNER_TYPE.METAMASK, account: ACCOUNT })

    render(<ConnectToMagicLinkModelComponent showOnNewConnectWarningMessage />)

    expect(
      screen.getByText(
        "You'll be logged out of Metamask if you login with MagicLink"
      )
    ).toBeInTheDocument()
  })

  it('does not warn unless asked to', () => {
    setProvider({ providerType: SIGNER_TYPE.METAMASK, account: ACCOUNT })

    render(<ConnectToMagicLinkModelComponent />)

    expect(screen.queryByAltText('Warning')).not.toBeInTheDocument()
  })

  it('does not warn when the other wallet has no account', () => {
    setProvider({ providerType: SIGNER_TYPE.METAMASK, account: undefined })

    render(<ConnectToMagicLinkModelComponent showOnNewConnectWarningMessage />)

    expect(screen.queryByAltText('Warning')).not.toBeInTheDocument()
  })

  it('shows Connected as, Disconnect and Continue when signed in with Magic', () => {
    const handleContinue = vi.fn()
    setProvider({ providerType: SIGNER_TYPE.MAGIC, account: ACCOUNT })

    render(
      <ConnectToMagicLinkModelComponent
        showOnNewConnectWarningMessage
        handleContinue={handleContinue}
      />
    )

    expect(screen.getByText('Connected as:')).toBeInTheDocument()
    expect(screen.queryByAltText('Warning')).not.toBeInTheDocument()

    fireEvent.click(screen.getByText('Continue'))
    expect(handleContinue).toHaveBeenCalledOnce()
  })

  it('disconnects and tracks it', async () => {
    mockDisconnectWallet.mockResolvedValue(undefined)
    setProvider({ providerType: SIGNER_TYPE.MAGIC, account: ACCOUNT })

    render(<ConnectToMagicLinkModelComponent />)
    fireEvent.click(screen.getByTestId('disconnect-magic'))

    await waitFor(() =>
      expect(mockTrackWalletDisconnected).toHaveBeenCalledWith('magic_link')
    )
    expect(mockDisconnectWallet).toHaveBeenCalledOnce()
  })

  it('swallows a failed disconnect without tracking it', async () => {
    mockDisconnectWallet.mockRejectedValue(new Error('nope'))
    setProvider({ providerType: SIGNER_TYPE.MAGIC, account: ACCOUNT })

    render(<ConnectToMagicLinkModelComponent />)
    fireEvent.click(screen.getByTestId('disconnect-magic'))

    await waitFor(() => expect(mockDisconnectWallet).toHaveBeenCalledOnce())
    expect(mockTrackWalletDisconnected).not.toHaveBeenCalled()
  })
})
