import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import NewsHeader from './NewsHeader'

describe('NewsHeader', () => {
  it('renders the page heading and intro', () => {
    render(<NewsHeader isDarkMode={false} />)

    expect(
      screen.getByRole('heading', { level: 1, name: 'News & Updates' })
    ).toBeInTheDocument()
    expect(
      screen.getByText(/stay up to date with the latest trustvc developments/i)
    ).toBeInTheDocument()
  })

  it('uses light-theme colours', () => {
    render(<NewsHeader isDarkMode={false} />)

    expect(screen.getByText(/News &/)).toHaveClass('text-[#1E2026]')
    expect(screen.getByText(/stay up to date/i)).toHaveClass('text-[#3D444D]')
  })

  it('uses dark-theme colours', () => {
    render(<NewsHeader isDarkMode={true} />)

    expect(screen.getByText(/News &/)).toHaveClass('text-white')
    expect(screen.getByText(/stay up to date/i)).toHaveClass('text-[#A9B2BB]')
  })
})
