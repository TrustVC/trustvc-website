import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { Dropdown, DropdownItem } from './Dropdown'

const openMenu = () =>
  fireEvent.click(screen.getByRole('button', { name: /Actions/ }))

const menu = () =>
  document.querySelector('[data-dropdown-content="true"]') as HTMLElement | null

describe('Dropdown (inline)', () => {
  it('shows the button text and keeps the menu closed initially', () => {
    render(
      <Dropdown dropdownButtonText="Actions">
        <DropdownItem>Transfer</DropdownItem>
      </Dropdown>
    )

    expect(screen.getByRole('button', { name: /Actions/ })).toBeInTheDocument()
    expect(menu()).toBeNull()
  })

  it('toggles the menu from the button', () => {
    render(
      <Dropdown dropdownButtonText="Actions">
        <DropdownItem>Transfer</DropdownItem>
      </Dropdown>
    )

    openMenu()
    expect(screen.getByText('Transfer')).toBeInTheDocument()
    expect(menu()?.style.top).toBe('')

    openMenu()
    expect(menu()).toBeNull()
  })

  it('does not open when disabled', () => {
    render(
      <Dropdown dropdownButtonText="Actions" disabled>
        <DropdownItem>Transfer</DropdownItem>
      </Dropdown>
    )

    const button = screen.getByRole('button', { name: /Actions/ })
    expect(button).toBeDisabled()
    fireEvent.click(button)
    expect(menu()).toBeNull()
  })

  it('closes after an item is chosen and runs its onClick', () => {
    const onClick = vi.fn()
    render(
      <Dropdown dropdownButtonText="Actions">
        <DropdownItem onClick={onClick} className="item-class">
          Transfer
        </DropdownItem>
      </Dropdown>
    )

    openMenu()
    fireEvent.click(screen.getByText('Transfer'))

    expect(onClick).toHaveBeenCalledOnce()
    expect(menu()).toBeNull()
  })

  it('closes on a mousedown outside and stays open on one inside', () => {
    render(
      <>
        <p>outside</p>
        <Dropdown dropdownButtonText="Actions">
          <DropdownItem>Transfer</DropdownItem>
        </Dropdown>
      </>
    )

    openMenu()
    fireEvent.mouseDown(screen.getByText('Transfer'))
    expect(menu()).not.toBeNull()

    fireEvent.mouseDown(screen.getByText('outside'))
    expect(menu()).toBeNull()
  })

  it('passes extra props to the button', () => {
    render(
      <Dropdown dropdownButtonText="Actions" className="ignored">
        <DropdownItem>Transfer</DropdownItem>
      </Dropdown>
    )

    // The button's own class wins over a passed className.
    expect(screen.getByRole('button', { name: /Actions/ })).toHaveClass(
      'dropdown-btn',
      'solid'
    )
  })
})

describe('Dropdown (portal)', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  const setup = () => {
    const portal = document.createElement('div')
    document.body.appendChild(portal)
    const outside = document.createElement('p')
    outside.textContent = 'outside'
    document.body.appendChild(outside)

    render(
      <Dropdown dropdownButtonText="Actions" menuPortalTarget={portal}>
        <DropdownItem>Transfer</DropdownItem>
      </Dropdown>
    )

    const button = screen.getByRole('button', { name: /Actions/ })
    vi.spyOn(button, 'getBoundingClientRect').mockReturnValue({
      bottom: 100,
      left: 40,
    } as DOMRect)
    return { portal, outside, button }
  }

  it('renders the menu into the portal target, positioned under the button', () => {
    const { portal } = setup()

    openMenu()

    const content = menu()
    expect(portal).toContainElement(content)
    expect(content?.style.top).toBe('100px')
    expect(content?.style.left).toBe('40px')
  })

  it('repositions on window resize while open', () => {
    const { button } = setup()
    openMenu()

    vi.spyOn(button, 'getBoundingClientRect').mockReturnValue({
      bottom: 250,
      left: 10,
    } as DOMRect)
    fireEvent(window, new Event('resize'))

    expect(menu()?.style.top).toBe('250px')
    expect(menu()?.style.left).toBe('10px')
  })

  it('stays open on a mousedown inside the menu or on the button', () => {
    const { button } = setup()
    openMenu()

    fireEvent.mouseDown(screen.getByText('Transfer'))
    expect(menu()).not.toBeNull()

    fireEvent.mouseDown(button)
    expect(menu()).not.toBeNull()
  })

  it('closes on a mousedown outside both the button and the menu', () => {
    const { outside } = setup()
    openMenu()

    fireEvent.mouseDown(outside)

    expect(menu()).toBeNull()
  })
})

describe('DropdownItem', () => {
  it('renders its children in a heading and works without a className', () => {
    const { container } = render(<DropdownItem>Surrender</DropdownItem>)

    expect(
      screen.getByRole('heading', { name: 'Surrender' })
    ).toBeInTheDocument()
    expect(container.firstChild).toHaveClass('cursor-pointer')
  })
})
