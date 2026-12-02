import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createRef } from 'react'
import type { ComponentProps } from 'react'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import NewsArticlesContent from './NewsArticlesContent'
import { getSanityImageUrl } from '../../../lib/sanity/client'
import type { NewsArticle } from '../../../types/news'

vi.mock('../../../lib/sanity/client', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../lib/sanity/client')>()),
  getSanityImageUrl: vi.fn(),
}))

const mockedImageUrl = vi.mocked(getSanityImageUrl)

// Minimal stand-in for the Sanity image URL builder chain.
const imageBuilder = (url: string) => {
  const builder = {
    width: () => builder,
    height: () => builder,
    url: () => url,
  }
  return builder as unknown as ReturnType<typeof getSanityImageUrl>
}

const body = (text: string) => [{ children: [{ text }] }]

const makeArticle = (overrides: Partial<NewsArticle> = {}): NewsArticle => ({
  _id: 'article-1',
  title: 'Grid Article',
  subtitle: 'Grid subtitle',
  slug: { current: 'grid-article' },
  publishedAt: '2025-01-15T00:00:00Z',
  ...overrides,
})

type Props = ComponentProps<typeof NewsArticlesContent>

const renderContent = (overrides: Partial<Props> = {}) => {
  const props: Props = {
    isDarkMode: false,
    featuredArticle: null,
    featuredImageUrl: null,
    visibleArticles: [],
    isLoadingMore: false,
    hasMoreArticles: false,
    loadMoreAnchorRef: createRef<HTMLDivElement>(),
    getReadTimeText: () => '3 min read',
    ...overrides,
  }
  return {
    props,
    ...render(
      <MemoryRouter>
        <NewsArticlesContent {...props} />
      </MemoryRouter>
    ),
  }
}

const featuredArticleEl = () =>
  screen.getByRole('heading', { level: 2 }).closest('article') as HTMLElement

beforeEach(() => {
  mockedImageUrl.mockReset()
  mockedImageUrl.mockReturnValue(null)
})

describe('NewsArticlesContent — featured article', () => {
  const featured = makeArticle({
    _id: 'featured-1',
    title: 'Featured Story',
    subtitle: 'Featured subtitle',
    featured: true,
    slug: { current: 'featured-story' },
    categories: [{ title: 'Announcements' }],
    body: body('one two three'),
  })

  it('renders nothing for the featured slot when there is no featured article', () => {
    renderContent()
    expect(screen.queryByRole('article')).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument()
  })

  it('renders the featured article with image, badge, category, meta and link', () => {
    const getReadTimeText = vi.fn(() => '1 min read')
    renderContent({
      featuredArticle: featured,
      featuredImageUrl: 'https://cdn.example/featured.jpg',
      getReadTimeText,
    })

    const article = featuredArticleEl()
    expect(article).toHaveClass('lg:grid-cols-2', 'bg-white/80')
    expect(
      within(article).getByRole('img', { name: 'Featured Story' })
    ).toHaveAttribute('src', 'https://cdn.example/featured.jpg')
    expect(within(article).getByText('Featured')).toBeInTheDocument()
    expect(within(article).getByText('Announcements')).toHaveClass(
      'bg-[#DFE1FF]'
    )
    expect(within(article).getByText('1 min read')).toBeInTheDocument()
    expect(getReadTimeText).toHaveBeenCalledWith(featured.body)
    expect(within(article).getByText('January 15, 2025')).toBeInTheDocument()
    expect(
      within(article).getByRole('heading', { name: 'Featured Story' })
    ).toHaveClass('text-[#1E2026]')
    expect(within(article).getByText('Featured subtitle')).toHaveClass(
      'text-[#3D444D]'
    )
    expect(
      within(article).getByRole('link', { name: /read full article/i })
    ).toHaveAttribute('href', '/news-updates/featured-story')
  })

  it('uses dark-theme colours for the featured article', () => {
    renderContent({ isDarkMode: true, featuredArticle: featured })

    const article = featuredArticleEl()
    expect(article).toHaveClass('bg-[#1E2026]/80', 'border-[#3D444D]')
    expect(within(article).getByText('Announcements')).toHaveClass(
      'bg-[#353157]'
    )
    expect(
      within(article).getByRole('heading', { name: 'Featured Story' })
    ).toHaveClass('text-[#E6EBFF]')
    expect(within(article).getByText('Featured subtitle')).toHaveClass(
      'text-[#A9B2BB]'
    )
  })

  it('omits the image column and badge when there is no image', () => {
    renderContent({ featuredArticle: featured, featuredImageUrl: null })

    const article = featuredArticleEl()
    expect(article).toHaveClass('lg:grid-cols-1')
    expect(
      within(article).queryByRole('img', { name: 'Featured Story' })
    ).not.toBeInTheDocument()
    expect(within(article).queryByText('Featured')).not.toBeInTheDocument()
  })

  it('omits the badge for an image-led article not flagged as featured', () => {
    renderContent({
      featuredArticle: { ...featured, featured: false },
      featuredImageUrl: 'https://cdn.example/featured.jpg',
    })

    const article = featuredArticleEl()
    expect(
      within(article).getByRole('img', { name: 'Featured Story' })
    ).toBeInTheDocument()
    expect(within(article).queryByText('Featured')).not.toBeInTheDocument()
  })

  it('falls back to body text, "Recent" and no chip or link when data is missing', () => {
    renderContent({
      featuredArticle: {
        ...featured,
        subtitle: undefined,
        categories: undefined,
        publishedAt: undefined,
        slug: undefined as unknown as NewsArticle['slug'],
      },
    })

    const article = featuredArticleEl()
    expect(within(article).getByText('one two three')).toBeInTheDocument()
    expect(within(article).getByText('Recent')).toBeInTheDocument()
    expect(within(article).queryByText('Announcements')).not.toBeInTheDocument()
    expect(within(article).queryByRole('link')).not.toBeInTheDocument()
  })

  it('shows "Recent" for an unparseable publish date and skips an untitled category', () => {
    renderContent({
      featuredArticle: {
        ...featured,
        publishedAt: 'not-a-date',
        categories: [{ title: '' }],
      },
    })

    const article = featuredArticleEl()
    expect(within(article).getByText('Recent')).toBeInTheDocument()
    expect(article.querySelector('.news-category-chip')).toBeNull()
  })
})

describe('NewsArticlesContent — article grid', () => {
  it('renders a linked card with image, filtered categories, meta and excerpt', () => {
    mockedImageUrl.mockReturnValue(imageBuilder('https://cdn.example/a.jpg'))
    const article = makeArticle({
      mainImage: { asset: { _ref: 'image-a' } },
      categories: [{ title: 'Tech' }, { title: '' }, { title: 'Trade' }],
      body: body('word'),
    })
    const getReadTimeText = vi.fn(() => '2 min read')
    renderContent({ visibleArticles: [article], getReadTimeText })

    const card = screen.getByRole('link', { name: /grid article/i })
    expect(card).toHaveAttribute('href', '/news-updates/grid-article')
    expect(mockedImageUrl).toHaveBeenCalledWith(article.mainImage)
    expect(
      within(card).getByRole('img', { name: 'Grid Article' })
    ).toHaveAttribute('src', 'https://cdn.example/a.jpg')
    const chips = card.querySelectorAll('.news-category-chip')
    expect(Array.from(chips, chip => chip.textContent)).toEqual([
      'Tech',
      'Trade',
    ])
    expect(chips[0]).toHaveClass('bg-[#DEE4E9]')
    expect(within(card).getByText('January 15, 2025')).toBeInTheDocument()
    expect(within(card).getByText('2 min read')).toBeInTheDocument()
    expect(getReadTimeText).toHaveBeenCalledWith(article.body)
    expect(
      within(card).getByRole('heading', { level: 3, name: 'Grid Article' })
    ).toHaveClass('text-[#1E2026]')
    expect(within(card).getByText('Grid subtitle')).toHaveClass(
      'text-[#3D444D]'
    )
    expect(within(card).getByText('Read More')).toBeInTheDocument()
  })

  it('uses dark-theme colours for cards', () => {
    mockedImageUrl.mockReturnValue(imageBuilder('https://cdn.example/a.jpg'))
    renderContent({
      isDarkMode: true,
      visibleArticles: [makeArticle({ categories: [{ title: 'Tech' }] })],
    })

    const card = screen.getByRole('link', { name: /grid article/i })
    expect(card).toHaveClass('bg-[#1E2026]/80')
    expect(within(card).getByText('Tech')).toHaveClass('bg-[#1E2026]')
    expect(
      within(card).getByRole('heading', { name: 'Grid Article' })
    ).toHaveClass('text-[#E6EBFF]')
    expect(within(card).getByText('Grid subtitle')).toHaveClass(
      'text-[#A9B2BB]'
    )
  })

  it('omits the category overlay for an image card with no categories', () => {
    mockedImageUrl.mockReturnValue(imageBuilder('https://cdn.example/a.jpg'))
    renderContent({ visibleArticles: [makeArticle({ categories: [] })] })

    const card = screen.getByRole('link', { name: /grid article/i })
    expect(
      within(card).getByRole('img', { name: 'Grid Article' })
    ).toBeVisible()
    expect(card.querySelector('.news-category-chip')).toBeNull()
  })

  it('renders an unlinked card without image when slug and image are missing', () => {
    renderContent({
      visibleArticles: [
        makeArticle({
          _id: 'no-slug',
          title: 'Unlinked Article',
          subtitle: undefined,
          publishedAt: undefined,
          body: body('body excerpt'),
          categories: [{ title: 'Hidden' }],
          slug: undefined as unknown as NewsArticle['slug'],
        }),
      ],
    })

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    const heading = screen.getByRole('heading', {
      level: 3,
      name: 'Unlinked Article',
    })
    const card = heading.parentElement?.parentElement as HTMLElement
    expect(
      within(card).queryByRole('img', { name: 'Unlinked Article' })
    ).toBeNull()
    expect(within(card).queryByText('Hidden')).not.toBeInTheDocument()
    expect(within(card).getByText('Recent')).toBeInTheDocument()
    expect(within(card).getByText('body excerpt')).toBeInTheDocument()
    expect(within(card).queryByText('Read More')).not.toBeInTheDocument()
  })

  it('renders every visible article', () => {
    renderContent({
      visibleArticles: [
        makeArticle({ _id: 'a', title: 'First', slug: { current: 'first' } }),
        makeArticle({ _id: 'b', title: 'Second', slug: { current: 'second' } }),
      ],
    })

    expect(
      screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent)
    ).toEqual(['First', 'Second'])
  })
})

describe('NewsArticlesContent — pagination', () => {
  it('shows two shimmer cards while loading more', () => {
    const { container } = renderContent({ isLoadingMore: true })
    expect(container.querySelectorAll('.animate-pulse')).toHaveLength(2)
  })

  it('shows no shimmer cards when not loading more', () => {
    const { container } = renderContent({ isLoadingMore: false })
    expect(container.querySelectorAll('.animate-pulse')).toHaveLength(0)
  })

  it('attaches the load-more anchor ref only when more articles exist', () => {
    const loadMoreAnchorRef = createRef<HTMLDivElement>()
    const { unmount } = renderContent({
      hasMoreArticles: true,
      loadMoreAnchorRef,
    })
    expect(loadMoreAnchorRef.current).toBeInstanceOf(HTMLDivElement)
    unmount()

    const noMoreRef = createRef<HTMLDivElement>()
    renderContent({ hasMoreArticles: false, loadMoreAnchorRef: noMoreRef })
    expect(noMoreRef.current).toBeNull()
  })
})
