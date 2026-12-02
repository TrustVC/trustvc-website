import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import ShimmerPostCards from './index'

const cards = (container: HTMLElement) =>
  container.querySelectorAll(':scope > .animate-pulse')

describe('ShimmerPostCards', () => {
  it('renders four placeholder cards by default', () => {
    const { container } = render(<ShimmerPostCards isDarkMode={false} />)
    expect(cards(container)).toHaveLength(4)
  })

  it('renders the requested number of cards', () => {
    const { container } = render(
      <ShimmerPostCards count={2} isDarkMode={false} />
    )
    expect(cards(container)).toHaveLength(2)
  })

  it('renders nothing for a count of zero', () => {
    const { container } = render(
      <ShimmerPostCards count={0} isDarkMode={false} />
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('uses light-theme colours', () => {
    const { container } = render(
      <ShimmerPostCards count={1} isDarkMode={false} />
    )
    const card = cards(container)[0]

    expect(card).toHaveClass('bg-white/80', 'border-[#DEE4E9]')
    expect(card.querySelector('.bg-\\[\\#E6EBFF\\]')).not.toBeNull()
    expect(card.querySelector('.bg-\\[\\#DCE3EA\\]')).not.toBeNull()
  })

  it('uses dark-theme colours', () => {
    const { container } = render(
      <ShimmerPostCards count={1} isDarkMode={true} />
    )
    const card = cards(container)[0]

    expect(card).toHaveClass('bg-[#1E2026]/80', 'border-[#3D444D]')
    expect(card.querySelector('.bg-\\[\\#2A313B\\]')).not.toBeNull()
    expect(card.querySelector('.bg-\\[\\#36404D\\]')).not.toBeNull()
  })
})
