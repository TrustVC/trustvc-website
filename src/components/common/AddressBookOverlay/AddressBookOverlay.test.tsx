import type { ComponentProps } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import AddressBookOverlay from './AddressBookOverlay'

const ALICE = '0x1111111111111111111111111111111111111111'
const BOB = '0x2222222222222222222222222222222222222222'
const CAROL = '0x3333333333333333333333333333333333333333'

const seed = () => {
  localStorage.setItem(
    'ADDRESS_BOOK',
    JSON.stringify([
      { name: 'Alice', address: ALICE, source: 'Local' },
      { name: 'Bob', address: BOB, source: 'Local' },
      { name: 'Carol', address: CAROL, source: 'Acme' },
    ])
  )
  localStorage.setItem(
    'ADDRESS_RESOLVERS',
    JSON.stringify([
      { name: 'Acme', endpoint: 'https://acme.example/book', apiHeader: '' },
    ])
  )
}

const renderOverlay = (
  props: Partial<ComponentProps<typeof AddressBookOverlay>> = {}
) => {
  const onDismiss = vi.fn()
  const onAddressSelected = vi.fn()
  render(
    <AddressBookOverlay
      onDismiss={onDismiss}
      onAddressSelected={onAddressSelected}
      {...props}
    />
  )
  return { onDismiss, onAddressSelected }
}

const entryButton = (name: string, address: string) =>
  screen.getByRole('button', { name: `Select ${name} - ${address}` })

describe('AddressBookOverlay', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('shows the empty state when the address book has no entries', () => {
    renderOverlay()

    expect(
      screen.getByText('No address found. Try importing a CSV file?')
    ).toBeInTheDocument()
    // With no resolvers configured, the source picker is disabled on Local.
    const source = screen.getByRole('button', {
      name: 'Select address book source',
    })
    expect(source).toBeDisabled()
    expect(source).toHaveTextContent('Local')
  })

  it('lists only the entries from the selected source', () => {
    seed()
    renderOverlay()

    expect(entryButton('Alice', ALICE)).toBeInTheDocument()
    expect(entryButton('Bob', BOB)).toBeInTheDocument()
    expect(screen.queryByText('Carol')).not.toBeInTheDocument()
  })

  it('starts on the source saved in localStorage', () => {
    seed()
    localStorage.setItem('ADDRESS_BOOK_SOURCE', 'Acme')
    renderOverlay()

    expect(entryButton('Carol', CAROL)).toBeInTheDocument()
    expect(screen.queryByText('Alice')).not.toBeInTheDocument()
  })

  it('filters by name or address, case-insensitively', () => {
    seed()
    renderOverlay()
    const search = screen.getByPlaceholderText('Search')

    fireEvent.change(search, { target: { value: 'ALI' } })
    expect(screen.getByText(/Showing all results for/)).toHaveTextContent(
      'Showing all results for “ALI”'
    )
    expect(entryButton('Alice', ALICE)).toBeInTheDocument()
    expect(screen.queryByText('Bob')).not.toBeInTheDocument()

    fireEvent.change(search, { target: { value: '0x2222' } })
    expect(entryButton('Bob', BOB)).toBeInTheDocument()
    expect(screen.queryByText('Alice')).not.toBeInTheDocument()
  })

  it('shows neither entries nor the empty state when a search matches nothing', () => {
    seed()
    renderOverlay()

    fireEvent.change(screen.getByPlaceholderText('Search'), {
      target: { value: 'nobody' },
    })

    expect(screen.queryByText('Alice')).not.toBeInTheDocument()
    expect(
      screen.queryByText('No address found. Try importing a CSV file?')
    ).not.toBeInTheDocument()
  })

  it('selects an entry on click and dismisses', () => {
    seed()
    const { onAddressSelected, onDismiss } = renderOverlay()

    fireEvent.click(entryButton('Bob', BOB))

    expect(onAddressSelected).toHaveBeenCalledWith(BOB)
    expect(onDismiss).toHaveBeenCalledOnce()
  })

  it.each(['Enter', ' '])('selects an entry with the %j key', key => {
    seed()
    const { onAddressSelected, onDismiss } = renderOverlay()

    fireEvent.keyDown(entryButton('Alice', ALICE), { key })

    expect(onAddressSelected).toHaveBeenCalledWith(ALICE)
    expect(onDismiss).toHaveBeenCalledOnce()
  })

  it('ignores other keys on an entry', () => {
    seed()
    const { onAddressSelected, onDismiss } = renderOverlay()

    fireEvent.keyDown(entryButton('Alice', ALICE), { key: 'a' })

    expect(onAddressSelected).not.toHaveBeenCalled()
    expect(onDismiss).not.toHaveBeenCalled()
  })

  it('still dismisses on select when no onAddressSelected is given', () => {
    seed()
    const onDismiss = vi.fn()
    render(<AddressBookOverlay onDismiss={onDismiss} />)

    fireEvent.click(entryButton('Alice', ALICE))

    expect(onDismiss).toHaveBeenCalledOnce()
  })

  it('copies an address without selecting it, then resets the Copied! label', () => {
    vi.useFakeTimers()
    seed()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })
    const { onAddressSelected, onDismiss } = renderOverlay()

    fireEvent.click(screen.getAllByRole('button', { name: 'Copy address' })[0])

    expect(writeText).toHaveBeenCalledWith(ALICE)
    expect(screen.getByText('Copied!')).toBeInTheDocument()
    expect(onAddressSelected).not.toHaveBeenCalled()
    expect(onDismiss).not.toHaveBeenCalled()

    act(() => {
      vi.advanceTimersByTime(2000)
    })
    expect(screen.queryByText('Copied!')).not.toBeInTheDocument()
  })

  it('switches source from the dropdown, persists it and clears the search', () => {
    seed()
    renderOverlay()
    const search = screen.getByPlaceholderText('Search')
    fireEvent.change(search, { target: { value: 'Ali' } })

    fireEvent.click(
      screen.getByRole('button', { name: 'Select address book source' })
    )
    fireEvent.click(screen.getByRole('option', { name: 'Acme' }))

    expect(localStorage.getItem('ADDRESS_BOOK_SOURCE')).toBe('Acme')
    expect(search).toHaveValue('')
    expect(entryButton('Carol', CAROL)).toBeInTheDocument()
    expect(screen.queryByText('Alice')).not.toBeInTheDocument()
  })

  it('calls onDismiss from the Dismiss button', () => {
    const { onDismiss } = renderOverlay()

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))

    expect(onDismiss).toHaveBeenCalledOnce()
  })

  it.each([false, true])(
    'applies and clears hover backgrounds (isDarkMode=%s)',
    isDarkMode => {
      seed()
      renderOverlay({ isDarkMode })
      const entry = entryButton('Alice', ALICE)
      const copy = screen.getAllByRole('button', { name: 'Copy address' })[0]

      for (const el of [entry, copy]) {
        fireEvent.mouseEnter(el)
        expect(el.style.backgroundColor).not.toBe('transparent')
        fireEvent.mouseLeave(el)
        expect(el.style.backgroundColor).toBe('transparent')
      }
    }
  )

  it('renders the empty state in dark mode', () => {
    renderOverlay({ isDarkMode: true })

    expect(
      screen.getByText('No address found. Try importing a CSV file?')
    ).toBeInTheDocument()
  })
})
