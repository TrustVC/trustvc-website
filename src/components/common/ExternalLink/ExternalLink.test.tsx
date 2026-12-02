import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ExternalLink, ExternalLinkEtherscanAddress } from './ExternalLink'

const mockUseProviderContext = vi.fn()
const mockMakeEtherscanAddressURL = vi.fn()

vi.mock('../contexts/providerContext', () => ({
  useProviderContext: () => mockUseProviderContext(),
}))

vi.mock('../../../utils/helper', () => ({
  makeEtherscanAddressURL: (address: string, chainId: number) =>
    mockMakeEtherscanAddressURL(address, chainId),
}))

const ADDRESS = '0x1111111111111111111111111111111111111111'
const EXPLORER_URL = `https://sepolia.etherscan.io/address/${ADDRESS}`

describe('ExternalLink', () => {
  it('opens in a new tab without leaking the opener or referrer', () => {
    render(<ExternalLink name="Docs" href="https://example.com" />)

    const link = screen.getByRole('link', { name: 'Docs' })
    expect(link).toHaveAttribute('href', 'https://example.com')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('shows the name as a heading when there are no children', () => {
    render(<ExternalLink name="Docs" href="https://example.com" />)
    expect(screen.getByRole('heading', { name: 'Docs' })).toBeInTheDocument()
  })

  it('renders children instead of the name when given', () => {
    render(
      <ExternalLink name="Docs" href="https://example.com">
        <span>Read the docs</span>
      </ExternalLink>
    )

    expect(screen.getByText('Read the docs')).toBeInTheDocument()
    expect(screen.queryByRole('heading')).not.toBeInTheDocument()
  })

  it('passes extra props through to the anchor', () => {
    const props = { 'data-testid': 'ext' }
    render(<ExternalLink name="Docs" href="https://example.com" {...props} />)
    expect(screen.getByTestId('ext').tagName).toBe('A')
  })
})

describe('ExternalLinkEtherscanAddress', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockMakeEtherscanAddressURL.mockReturnValue(EXPLORER_URL)
  })

  it('links to "#" when no chain is connected', () => {
    mockUseProviderContext.mockReturnValue({ currentChainId: undefined })

    render(<ExternalLinkEtherscanAddress name="Owner" address={ADDRESS} />)

    expect(screen.getByRole('link', { name: 'Owner' })).toHaveAttribute(
      'href',
      '#'
    )
    expect(mockMakeEtherscanAddressURL).not.toHaveBeenCalled()
  })

  it('links to the explorer address page for the current chain', () => {
    mockUseProviderContext.mockReturnValue({ currentChainId: 11155111 })

    render(<ExternalLinkEtherscanAddress name="Owner" address={ADDRESS} />)

    expect(mockMakeEtherscanAddressURL).toHaveBeenCalledWith(ADDRESS, 11155111)
    expect(screen.getByRole('link', { name: 'Owner' })).toHaveAttribute(
      'href',
      EXPLORER_URL
    )
  })

  it('renders children inside the link', () => {
    mockUseProviderContext.mockReturnValue({ currentChainId: 11155111 })

    render(
      <ExternalLinkEtherscanAddress name="Owner" address={ADDRESS}>
        <span>0x1111…1111</span>
      </ExternalLinkEtherscanAddress>
    )

    expect(screen.getByRole('link')).toHaveTextContent('0x1111…1111')
  })

  it('falls back to "#" in FormTransferableRecordPanel when the URL cannot be built', () => {
    mockUseProviderContext.mockReturnValue({ currentChainId: 999 })
    mockMakeEtherscanAddressURL.mockImplementation(() => {
      throw new Error('Unsupported chain')
    })

    render(
      <ExternalLinkEtherscanAddress
        name="Owner"
        address={ADDRESS}
        componentName="FormTransferableRecordPanel"
      />
    )

    expect(screen.getByRole('link', { name: 'Owner' })).toHaveAttribute(
      'href',
      '#'
    )
  })

  it('uses the explorer URL in FormTransferableRecordPanel when it can be built', () => {
    mockUseProviderContext.mockReturnValue({ currentChainId: 11155111 })

    render(
      <ExternalLinkEtherscanAddress
        name="Owner"
        address={ADDRESS}
        componentName="FormTransferableRecordPanel"
      />
    )

    expect(screen.getByRole('link', { name: 'Owner' })).toHaveAttribute(
      'href',
      EXPLORER_URL
    )
  })

  it('lets the error propagate outside FormTransferableRecordPanel', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mockUseProviderContext.mockReturnValue({ currentChainId: 999 })
    mockMakeEtherscanAddressURL.mockImplementation(() => {
      throw new Error('Unsupported chain')
    })

    expect(() =>
      render(<ExternalLinkEtherscanAddress name="Owner" address={ADDRESS} />)
    ).toThrow('Unsupported chain')
  })
})
