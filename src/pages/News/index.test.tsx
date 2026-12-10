import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, configure, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { NewsArticle } from '../../types/news'

// Shared across vi.resetModules() so each fresh import of the page sees them.
const sanity = vi.hoisted(() => ({
  fetchLatestFeaturedNewsArticle: vi.fn(),
  fetchNewsArticleCount: vi.fn(),
  fetchNewsArticlesPage: vi.fn(),
}))

vi.mock('../../lib/sanity/news', async importOriginal => ({
  ...(await importOriginal<typeof import('../../lib/sanity/news')>()),
  ...sanity,
}))

vi.mock('../../lib/sanity/client', async importOriginal => ({
  ...(await importOriginal<typeof import('../../lib/sanity/client')>()),
  getSanityImageUrl: () => null,
}))

// Each test imports the page and its lazy() sections from scratch; under a
// loaded full-suite run that can exceed the default 1s async timeout.
configure({ asyncUtilTimeout: 5000 })

const makeArticle = (id: string, title: string): NewsArticle => ({
  _id: id,
  title,
  subtitle: `${title} subtitle`,
  slug: { current: `slug-${id}` },
  publishedAt: '2025-01-15T00:00:00Z',
})

/**
 * Imports the page fresh so its lazy() sections have not resolved yet —
 * otherwise only the first test in the file would ever see the fallback.
 */
const renderNews = async (isDarkMode: boolean) => {
  vi.resetModules()
  const { default: News } = await import('./index')
  return render(
    <MemoryRouter>
      <News isDarkMode={isDarkMode} />
    </MemoryRouter>
  )
}

/** Renders and lets data and lazy sections settle inside act(). */
const renderSettledNews = async (isDarkMode: boolean) => {
  let view!: Awaited<ReturnType<typeof renderNews>>
  await act(async () => {
    view = await renderNews(isDarkMode)
  })
  await waitFor(() =>
    expect(screen.queryByLabelText('Loading content')).toBeNull()
  )
  return view
}

const never = () => new Promise<never>(() => {})

beforeEach(() => {
  sanity.fetchLatestFeaturedNewsArticle.mockReset().mockResolvedValue(null)
  sanity.fetchNewsArticleCount.mockReset().mockResolvedValue(0)
  sanity.fetchNewsArticlesPage.mockReset().mockResolvedValue([])
})

describe('News page', () => {
  it('always renders the header', async () => {
    await renderSettledNews(false)

    expect(
      screen.getByRole('heading', { level: 1, name: 'News & Updates' })
    ).toBeInTheDocument()
    await screen.findByText('No posts published yet.')
  })

  it('shows the light fallback, then the loading skeleton, while loading', async () => {
    sanity.fetchLatestFeaturedNewsArticle.mockReturnValue(never())
    const { container } = await renderNews(false)

    const fallback = screen.getByLabelText('Loading content')
    expect(fallback).toHaveAttribute('aria-busy', 'true')
    expect(fallback).toHaveClass('bg-white/50', 'border-[#DEE4E9]')
    expect(fallback.querySelectorAll('.bg-\\[\\#E6EBFF\\]')).toHaveLength(3)

    await waitFor(() =>
      expect(screen.queryByLabelText('Loading content')).toBeNull()
    )
    // NewsLoadingState: a featured placeholder plus four shimmer cards
    expect(container.querySelectorAll('.animate-pulse')).toHaveLength(5)
    expect(container.querySelector('section')).toHaveClass('news-page--light')
  })

  it('shows the dark fallback while loading in dark mode', async () => {
    sanity.fetchLatestFeaturedNewsArticle.mockReturnValue(never())
    const { container } = await renderNews(true)

    const fallback = screen.getByLabelText('Loading content')
    expect(fallback).toHaveClass('bg-[#1E2026]/50', 'border-[#3D444D]')
    expect(fallback.querySelectorAll('.bg-\\[\\#2A313B\\]')).toHaveLength(3)
    expect(container.querySelector('section')).toHaveClass('news-page--dark')

    await waitFor(() =>
      expect(screen.queryByLabelText('Loading content')).toBeNull()
    )
  })

  it('shows an empty state in light mode when nothing is published', async () => {
    await renderSettledNews(false)

    const empty = await screen.findByText('No posts published yet.')
    expect(empty).toHaveClass('bg-white/80', 'text-[#5B6571]')
    expect(screen.queryByLabelText('Loading content')).toBeNull()
  })

  it('shows an empty state in dark mode when nothing is published', async () => {
    await renderSettledNews(true)

    const empty = await screen.findByText('No posts published yet.')
    expect(empty).toHaveClass('bg-[#1E2026]/70', 'text-[#A9B2BB]')
  })

  it('renders published articles once loaded', async () => {
    sanity.fetchNewsArticleCount.mockResolvedValue(2)
    sanity.fetchNewsArticlesPage.mockResolvedValue([
      makeArticle('a', 'First Post'),
      makeArticle('b', 'Second Post'),
    ])
    await renderSettledNews(false)

    expect(
      await screen.findByRole('link', { name: /first post/i })
    ).toHaveAttribute('href', '/news-updates/slug-a')
    expect(screen.getByRole('link', { name: /second post/i })).toHaveAttribute(
      'href',
      '/news-updates/slug-b'
    )
    expect(screen.queryByText('No posts published yet.')).toBeNull()
  })

  it('renders a featured article even when the grid is empty', async () => {
    sanity.fetchLatestFeaturedNewsArticle.mockResolvedValue({
      ...makeArticle('f', 'Featured Post'),
      featured: true,
    })
    await renderSettledNews(true)

    expect(
      await screen.findByRole('heading', { level: 2, name: 'Featured Post' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: /read full article/i })
    ).toHaveAttribute('href', '/news-updates/slug-f')
    expect(screen.queryByText('No posts published yet.')).toBeNull()
  })
})
