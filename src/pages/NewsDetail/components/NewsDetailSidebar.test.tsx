import { describe, expect, it } from 'vitest'
import type { ComponentProps } from 'react'
import { render, screen } from '@testing-library/react'
import NewsDetailSidebar from './NewsDetailSidebar'

type Props = ComponentProps<typeof NewsDetailSidebar>

const renderSidebar = (overrides: Partial<Props> = {}) =>
  render(
    <NewsDetailSidebar
      isDarkMode={false}
      authorName="Jane Doe"
      authorImageUrl="https://cdn.example/jane.png"
      articleReadTime="3 min read"
      publishedDateLabel="January 15, 2025"
      updatedDateLabel="February 20, 2025"
      showUpdatedDate={false}
      categories={[{ title: 'Trade' }, { title: 'Tech' }]}
      {...overrides}
    />
  )

describe('NewsDetailSidebar', () => {
  it('shows the author, read time, published date and categories', () => {
    const { container } = renderSidebar()

    expect(screen.getByRole('img', { name: 'Jane Doe' })).toHaveAttribute(
      'src',
      'https://cdn.example/jane.png'
    )
    expect(screen.getByText('Jane Doe')).toBeInTheDocument()
    expect(screen.getByText('3 min read')).toBeInTheDocument()
    expect(screen.getByText('January 15, 2025')).toBeInTheDocument()
    expect(screen.queryByText(/Updated/)).not.toBeInTheDocument()
    expect(screen.getByText('Trade')).toHaveClass('bg-[#DFE1FF]')
    expect(screen.getByText('Tech')).toBeInTheDocument()
    expect(container.firstChild).toHaveClass('text-[#5B6571]')
  })

  it('appends the updated date when asked to', () => {
    renderSidebar({ showUpdatedDate: true })
    expect(
      screen.getByText('January 15, 2025 (Updated February 20, 2025)')
    ).toBeInTheDocument()
  })

  it('falls back to a default avatar and author name', () => {
    renderSidebar({ authorName: undefined, authorImageUrl: null })

    expect(screen.getByRole('img', { name: 'Author' })).toHaveAttribute(
      'src',
      '/icons/profile-default.svg'
    )
    expect(screen.getByText('Author Name')).toBeInTheDocument()
  })

  it.each([[undefined], [[]]])(
    'renders no category chips when categories are %j',
    categories => {
      renderSidebar({ categories })
      expect(screen.queryByText('Trade')).not.toBeInTheDocument()
      expect(document.querySelector('.rounded-\\[9999px\\]')).toBeNull()
    }
  )

  it('uses dark-theme colours', () => {
    const { container } = renderSidebar({ isDarkMode: true })

    expect(container.firstChild).toHaveClass('text-[#A9B2BB]')
    expect(screen.getByText('Jane Doe')).toHaveClass('text-[#A9B2BB]')
    expect(screen.getByText('Trade')).toHaveClass('bg-[#1F1B45]')
  })
})
