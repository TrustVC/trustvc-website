import { describe, expect, it } from 'vitest'
import type { ComponentProps } from 'react'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { NewsArticle } from '../../../types/news'
import NewsNextArticleSection from './NewsNextArticleSection'

type Props = ComponentProps<typeof NewsNextArticleSection>

const next: NewsArticle = {
  _id: 'next',
  title: 'The next story',
  subtitle: 'What happens next',
  slug: { current: 'the-next-story' },
  categories: [{ title: 'Trade' }, { title: 'Tech' }],
  body: [{ children: [{ text: 'Body text of the next story' }] }],
}

const renderSection = (overrides: Partial<Props> = {}) =>
  render(
    <MemoryRouter>
      <NewsNextArticleSection
        isDarkMode={false}
        nextArticle={next}
        nextArticleImageUrl="https://cdn.example/next.png"
        nextPublishedDateLabel="March 1, 2025"
        nextArticleReadTime="2 min read"
        {...overrides}
      />
    </MemoryRouter>
  )

describe('NewsNextArticleSection', () => {
  it('links to the next article with its image, meta and subtitle', () => {
    renderSection()

    const card = screen.getByRole('link')
    expect(card).toHaveAttribute('href', '/news-updates/the-next-story')
    expect(card).toHaveTextContent('Read More')
    expect(screen.getByRole('img', { name: 'The next story' })).toHaveAttribute(
      'src',
      'https://cdn.example/next.png'
    )
    expect(screen.getByText('The next story')).toHaveClass('text-[#1E2026]')
    expect(screen.getByText('What happens next')).toHaveClass('text-[#3D444D]')
    expect(screen.getByText('March 1, 2025')).toBeInTheDocument()
    expect(screen.getByText('2 min read')).toBeInTheDocument()
    expect(screen.getByText('Trade')).toHaveClass('bg-[#DFE1FF]')
    expect(screen.getByText('Tech')).toBeInTheDocument()
  })

  it('uses dark-theme colours', () => {
    renderSection({ isDarkMode: true })

    expect(screen.getByText('The next story')).toHaveClass('text-[#DEE4E9]')
    expect(screen.getByText('What happens next')).toHaveClass('text-[#A9B2BB]')
    expect(screen.getByText('Trade')).toHaveClass('bg-[#1F1B45]')
  })

  it('falls back to the body text when there is no subtitle', () => {
    renderSection({ nextArticle: { ...next, subtitle: undefined } })
    expect(screen.getByText('Body text of the next story')).toBeInTheDocument()
  })

  it('omits the image and categories when there is no image URL', () => {
    renderSection({ nextArticleImageUrl: null })

    expect(
      screen.queryByRole('img', { name: 'The next story' })
    ).not.toBeInTheDocument()
    expect(screen.queryByText('Trade')).not.toBeInTheDocument()
    expect(screen.getByText('The next story')).toBeInTheDocument()
  })

  it('renders the image without chips when there are no categories', () => {
    renderSection({ nextArticle: { ...next, categories: undefined } })

    expect(
      screen.getByRole('img', { name: 'The next story' })
    ).toBeInTheDocument()
    expect(screen.queryByText('Trade')).not.toBeInTheDocument()
  })

  it.each([
    ['there is no next article', null],
    [
      'the next article has no slug',
      { ...next, slug: undefined as unknown as NewsArticle['slug'] },
    ],
  ])('links back to all articles when %s', (_, nextArticle) => {
    renderSection({ nextArticle })

    const link = screen.getByRole('link', { name: 'Back to all articles' })
    expect(link).toHaveAttribute('href', '/news-updates')
    expect(screen.queryByText('Read More')).not.toBeInTheDocument()
  })
})
