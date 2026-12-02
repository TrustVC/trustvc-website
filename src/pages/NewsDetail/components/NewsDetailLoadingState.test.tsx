import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import NewsDetailLoadingState from './NewsDetailLoadingState'

const count = (container: HTMLElement, selector: string) =>
  container.querySelectorAll(selector).length

describe('NewsDetailLoadingState', () => {
  it('renders the light-theme skeleton', () => {
    const { container } = render(<NewsDetailLoadingState isDarkMode={false} />)

    expect(container.firstChild).toHaveClass('news-detail-page--light')
    expect(count(container, '.bg-\\[\\#DEE4E9\\]')).toBeGreaterThan(0)
    expect(count(container, '.bg-\\[\\#E6EBFF\\]')).toBe(3)
    expect(count(container, '.bg-white\\/80')).toBe(1)
    expect(count(container, '.bg-\\[\\#3D444D\\]')).toBe(0)
  })

  it('renders the dark-theme skeleton', () => {
    const { container } = render(<NewsDetailLoadingState isDarkMode />)

    expect(container.firstChild).toHaveClass('news-detail-page--dark')
    expect(count(container, '.bg-\\[\\#3D444D\\]')).toBeGreaterThan(0)
    expect(count(container, '.bg-\\[\\#2A313B\\]')).toBe(3)
    expect(count(container, '.bg-\\[\\#1E2026\\]\\/80')).toBe(1)
    expect(count(container, '.bg-\\[\\#DEE4E9\\]')).toBe(0)
  })

  it('renders eleven body placeholder lines at the configured widths', () => {
    const { container } = render(<NewsDetailLoadingState isDarkMode={false} />)

    const widths = Array.from(
      container.querySelectorAll<HTMLElement>('.h-3\\.5')
    ).map(line => line.style.width)
    expect(widths).toEqual([
      '100%',
      '96%',
      '98%',
      '88%',
      '100%',
      '92%',
      '72%',
      '100%',
      '94%',
      '96%',
      '80%',
    ])
  })
})
