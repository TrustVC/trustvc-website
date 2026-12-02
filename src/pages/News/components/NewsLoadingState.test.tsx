import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import NewsLoadingState from './NewsLoadingState'

const featuredPlaceholder = (container: HTMLElement) =>
  container.querySelector(':scope > div > .grid') as HTMLElement

const cardPlaceholders = (container: HTMLElement) =>
  container.querySelectorAll(':scope > div > .grid:last-child > .animate-pulse')

describe('NewsLoadingState', () => {
  it('renders a featured placeholder and four card placeholders', () => {
    const { container } = render(<NewsLoadingState isDarkMode={false} />)

    expect(featuredPlaceholder(container)).not.toBeNull()
    expect(cardPlaceholders(container)).toHaveLength(4)
  })

  it('uses light-theme colours', () => {
    const { container } = render(<NewsLoadingState isDarkMode={false} />)
    const featured = featuredPlaceholder(container)

    expect(featured).toHaveClass('bg-white/80', 'border-[#DEE4E9]')
    expect(featured.querySelector('.bg-\\[\\#E6EBFF\\]')).not.toBeNull()
    expect(featured.querySelectorAll('.bg-\\[\\#DCE3EA\\]')).toHaveLength(9)
  })

  it('uses dark-theme colours', () => {
    const { container } = render(<NewsLoadingState isDarkMode={true} />)
    const featured = featuredPlaceholder(container)

    expect(featured).toHaveClass('bg-[#1E2026]/80', 'border-[#3D444D]')
    expect(featured.querySelector('.bg-\\[\\#2A313B\\]')).not.toBeNull()
    expect(featured.querySelectorAll('.bg-\\[\\#36404D\\]')).toHaveLength(9)
  })
})
