import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { NewsArticle, SanityImage } from '../../types/news'

const sanity = vi.hoisted(() => ({
  fetchNewsArticleBySlug: vi.fn(),
  fetchNewsArticles: vi.fn(),
  fetchLatestFeaturedNewsArticle: vi.fn(),
  getSanityImageUrl: vi.fn(),
}))

vi.mock('../../lib/sanity/news', async importOriginal => ({
  ...(await importOriginal<typeof import('../../lib/sanity/news')>()),
  fetchNewsArticleBySlug: sanity.fetchNewsArticleBySlug,
  fetchNewsArticles: sanity.fetchNewsArticles,
  fetchLatestFeaturedNewsArticle: sanity.fetchLatestFeaturedNewsArticle,
}))

vi.mock('../../lib/sanity/client', () => ({
  getSanityImageUrl: sanity.getSanityImageUrl,
}))

const imageBuilder = (path: string) => ({
  width: (w: number) => imageBuilder(`${path}?w=${w}`),
  height: (h: number) => imageBuilder(`${path}&h=${h}`),
  url: () => path,
})

const article: NewsArticle = {
  _id: 'a',
  title: 'Big news',
  subtitle: 'The details',
  slug: { current: 'big-news' },
  publishedAt: '2025-01-15T12:00:00Z',
  mainImage: { asset: { _ref: 'main' } },
  author: { name: 'Jane Doe' },
  categories: [{ title: 'Trade' }],
  source: 'Reuters',
  body: [{ _key: 'b1', children: [{ text: 'First paragraph of the story' }] }],
}

const nextArticle: NewsArticle = {
  _id: 'b',
  title: 'Following story',
  subtitle: 'More to read',
  slug: { current: 'following-story' },
}

// The page lazy-loads its body and next-article section. Each test gets a
// fresh module graph with those chunks held behind a gate, so the Suspense
// fallbacks are observable until the test calls chunks.open(); the real
// components are then returned.
const chunks = {
  gate: Promise.resolve(),
  open: () => {},
}

const gatedChunk =
  () =>
  async (importOriginal: () => Promise<unknown>): Promise<object> => {
    await chunks.gate
    return (await importOriginal()) as object
  }

// loadPage() imports the page after vi.resetModules(), so the first test to
// call it used to pay for transforming the page's whole module graph inside
// its 5 s test timeout (1.4 s locally, over 5 s on a loaded CI runner). Load
// the graph once here, at collection, which has no test timeout; resetModules
// clears the module registry but keeps the transform cache, so every test's
// fresh import is then cheap.
await import('./index')

const loadPage = async () => {
  vi.resetModules()
  vi.doMock('./components/NewsDetailBody', gatedChunk())
  vi.doMock('./components/NewsNextArticleSection', gatedChunk())
  return (await import('./index')).default
}

const renderPage = async ({
  isDarkMode = false,
  path = '/news-updates/big-news',
} = {}) => {
  const NewsDetail = await loadPage()
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/news-updates/:slug"
          element={<NewsDetail isDarkMode={isDarkMode} />}
        />
        <Route
          path="/news-updates"
          element={<NewsDetail isDarkMode={isDarkMode} />}
        />
      </Routes>
    </MemoryRouter>
  )
}

const mockFetches = (
  data: NewsArticle | null,
  list: NewsArticle[] = [],
  latestFeatured: NewsArticle | null = null
) => {
  sanity.fetchNewsArticleBySlug.mockResolvedValue(data)
  sanity.fetchNewsArticles.mockResolvedValue(list)
  sanity.fetchLatestFeaturedNewsArticle.mockResolvedValue(latestFeatured)
}

let scrollTo: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  chunks.gate = new Promise<void>(resolve => {
    chunks.open = resolve
  })
  scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  sanity.getSanityImageUrl.mockImplementation((src?: SanityImage) =>
    src ? imageBuilder(`img:${src.asset._ref}`) : null
  )
})

afterEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
})

describe('NewsDetail page', () => {
  it('shows the loading skeleton while the article is fetched', async () => {
    sanity.fetchNewsArticleBySlug.mockReturnValue(new Promise(() => {}))
    sanity.fetchNewsArticles.mockResolvedValue([])
    sanity.fetchLatestFeaturedNewsArticle.mockResolvedValue(null)

    const { container } = await renderPage({ isDarkMode: true })

    expect(container.querySelector('.animate-pulse')).toBeInTheDocument()
    expect(container.firstChild).toHaveClass('news-detail-page--dark')
    expect(sanity.fetchNewsArticleBySlug).toHaveBeenCalledWith('big-news')
  })

  it('scrolls to the top when opened', async () => {
    mockFetches(article)
    await renderPage()
    await screen.findByRole('heading', { level: 1, name: 'Big news' })
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'auto' })
  })

  it.each([
    [false, 'text-[#1E2026]'],
    [true, 'text-[#DEE4E9]'],
  ])(
    'shows "Article not found" when the slug matches nothing (dark mode: %s)',
    async (isDarkMode, titleClass) => {
      mockFetches(null)
      await renderPage({ isDarkMode })

      const heading = await screen.findByRole('heading', {
        name: 'Article not found',
      })
      expect(heading).toHaveClass(titleClass)
      expect(
        screen.getByRole('link', { name: 'Back to News & Updates' })
      ).toHaveAttribute('href', '/news-updates')
    }
  )

  it('shows "Article not found" without fetching when there is no slug', async () => {
    await renderPage({ path: '/news-updates' })

    expect(
      await screen.findByRole('heading', { name: 'Article not found' })
    ).toBeInTheDocument()
    expect(sanity.fetchNewsArticleBySlug).not.toHaveBeenCalled()
  })

  it('renders the full article in light mode', async () => {
    mockFetches(article, [article, nextArticle], article)
    const { container } = await renderPage()

    const title = await screen.findByRole('heading', {
      level: 1,
      name: 'Big news',
    })
    expect(title).toHaveClass('text-[#1E2026]')
    expect(container.firstChild).toHaveClass('news-detail-page--light')

    // Lazy sections show their fallbacks until their chunks load.
    expect(screen.getByLabelText('Loading article')).toHaveClass(
      'text-[#3D444D]'
    )
    expect(container.querySelector('.news-next-container')).toHaveClass(
      'bg-white/40'
    )

    const breadcrumb = screen.getByRole('navigation', { name: 'Breadcrumb' })
    expect(breadcrumb).toHaveTextContent('Home / News & Updates / Big news')
    expect(breadcrumb).toHaveClass('text-[#5B6571]')
    expect(screen.getByText('Featured')).toBeInTheDocument()
    expect(screen.getByText('The details')).toHaveClass('text-[#3D444D]')
    expect(screen.getByRole('img', { name: 'Big news' })).toHaveAttribute(
      'src',
      'img:main?w=1300&h=700'
    )
    expect(screen.getByText('Jane Doe')).toBeInTheDocument()
    expect(screen.getByText('January 15, 2025')).toBeInTheDocument()
    expect(screen.getByText('Source:').parentElement).toHaveTextContent(
      'Source: Reuters'
    )
    expect(screen.getByText('Source:').closest('.text-sm')).toHaveClass(
      'text-[#5B6571]'
    )

    chunks.open()
    expect(
      await screen.findByText('First paragraph of the story')
    ).toBeInTheDocument()
    const nextLink = await screen.findByRole('link', {
      name: /Following story/,
    })
    expect(nextLink).toHaveAttribute('href', '/news-updates/following-story')
    expect(screen.queryByLabelText('Loading article')).not.toBeInTheDocument()
  })

  it('renders a minimal article in dark mode', async () => {
    const minimal: NewsArticle = {
      _id: 'm',
      title: 'Bare news',
      slug: { current: 'big-news' },
    }
    mockFetches(minimal)
    const { container } = await renderPage({ isDarkMode: true })

    const title = await screen.findByRole('heading', {
      level: 1,
      name: 'Bare news',
    })
    expect(title).toHaveClass('text-[#DEE4E9]')
    expect(container.firstChild).toHaveClass('news-detail-page--dark')
    expect(screen.getByLabelText('Loading article')).toHaveClass(
      'text-[#A9B2BB]'
    )
    expect(container.querySelector('.news-next-container')).toHaveClass(
      'bg-[#1E2026]/40'
    )
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toHaveClass(
      'text-[#A9B2BB]'
    )

    expect(screen.queryByText('Featured')).not.toBeInTheDocument()
    expect(screen.queryByText('Source:')).not.toBeInTheDocument()
    expect(screen.queryByRole('img', { name: 'Bare news' })).toBeNull()
    expect(
      container.querySelector('.lg\\:col-span-8[aria-hidden]')
    ).not.toBeNull()
    expect(screen.getByText('Author Name')).toBeInTheDocument()

    chunks.open()
    expect(
      await screen.findByText('No content available yet.')
    ).toBeInTheDocument()
    expect(
      await screen.findByRole('link', { name: 'Back to all articles' })
    ).toHaveAttribute('href', '/news-updates')
  })
})
