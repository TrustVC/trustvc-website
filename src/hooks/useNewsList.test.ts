import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MutableRefObject } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useNewsList } from './useNewsList'
import {
  fetchLatestFeaturedNewsArticle,
  fetchNewsArticleCount,
  fetchNewsArticlesPage,
} from '../lib/sanity/news'
import { getSanityImageUrl } from '../lib/sanity/client'
import type { NewsArticle } from '../types/news'

vi.mock('../lib/sanity/news', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/sanity/news')>()),
  fetchLatestFeaturedNewsArticle: vi.fn(),
  fetchNewsArticleCount: vi.fn(),
  fetchNewsArticlesPage: vi.fn(),
}))

vi.mock('../lib/sanity/client', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/sanity/client')>()),
  getSanityImageUrl: vi.fn(),
}))

const mockedFeatured = vi.mocked(fetchLatestFeaturedNewsArticle)
const mockedCount = vi.mocked(fetchNewsArticleCount)
const mockedPage = vi.mocked(fetchNewsArticlesPage)
const mockedImageUrl = vi.mocked(getSanityImageUrl)

// ─── IntersectionObserver stub ───────────────────────────────────────────────

type ObserverCallback = (entries: Partial<IntersectionObserverEntry>[]) => void

const observers: {
  callback: ObserverCallback
  observe: ReturnType<typeof vi.fn>
  disconnect: ReturnType<typeof vi.fn>
}[] = []

class FakeIntersectionObserver {
  observe = vi.fn()
  disconnect = vi.fn()
  constructor(callback: ObserverCallback) {
    observers.push({
      callback,
      observe: this.observe,
      disconnect: this.disconnect,
    })
  }
}

const latestObserver = () => observers[observers.length - 1]

// ─── Fixtures ────────────────────────────────────────────────────────────────

const makeArticle = (
  id: string,
  overrides: Partial<NewsArticle> = {}
): NewsArticle => ({
  _id: id,
  title: `Article ${id}`,
  slug: { current: `slug-${id}` },
  ...overrides,
})

const noSlug = (id: string) =>
  makeArticle(id, { slug: undefined as unknown as NewsArticle['slug'] })

const deferred = <T>() => {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(r => {
    resolve = r
  })
  return { promise, resolve }
}

/** Renders the hook with its load-more anchor attached, as the page does. */
const renderNewsList = () => {
  const hook = renderHook(() => useNewsList())
  const anchor = document.createElement('div')
  // The hook types the ref as read-only; the page attaches it via `ref=`.
  const anchorRef = hook.result.current
    .loadMoreAnchorRef as MutableRefObject<HTMLDivElement | null>
  anchorRef.current = anchor
  return { ...hook, anchor }
}

const ids = (articles: NewsArticle[]) => articles.map(article => article._id)

beforeEach(() => {
  observers.length = 0
  vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver)
  mockedFeatured.mockReset().mockResolvedValue(null)
  mockedCount.mockReset().mockResolvedValue(0)
  mockedPage.mockReset().mockResolvedValue([])
  mockedImageUrl.mockReset().mockReturnValue(null)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

// ─── Initial load ────────────────────────────────────────────────────────────

describe('useNewsList — initial load', () => {
  it('starts loading, then settles to an empty list', async () => {
    const { result } = renderNewsList()

    expect(result.current.loading).toBe(true)
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.articles).toEqual([])
    expect(result.current.featuredArticle).toBeNull()
    expect(result.current.featuredImageUrl).toBeNull()
    expect(result.current.hasMoreArticles).toBe(false)
    expect(result.current.isLoadingMore).toBe(false)
    expect(mockedPage).toHaveBeenCalledWith(0, 5)
    expect(observers).toHaveLength(0)
  })

  it('keeps slugged articles and drops the featured one from the first page', async () => {
    const featured = makeArticle('featured', {
      mainImage: { asset: { _ref: 'image-f' } },
    })
    const width = vi.fn()
    const height = vi.fn()
    const builder = { width, height, url: () => 'https://cdn.example/f.jpg' }
    width.mockReturnValue(builder)
    height.mockReturnValue(builder)
    mockedImageUrl.mockReturnValue(
      builder as unknown as ReturnType<typeof getSanityImageUrl>
    )
    mockedFeatured.mockResolvedValue(featured)
    mockedCount.mockResolvedValue(4)
    mockedPage.mockResolvedValue([
      makeArticle('featured-copy', { slug: { current: 'slug-featured' } }),
      makeArticle('a'),
      noSlug('b'),
      makeArticle('c'),
    ])

    const { result } = renderNewsList()
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.featuredArticle).toBe(featured)
    expect(result.current.featuredImageUrl).toBe('https://cdn.example/f.jpg')
    expect(mockedImageUrl).toHaveBeenCalledWith(featured.mainImage)
    expect(width).toHaveBeenCalledWith(1200)
    expect(height).toHaveBeenCalledWith(650)
    expect(ids(result.current.articles)).toEqual(['a', 'c'])
    expect(result.current.visibleArticles).toBe(result.current.articles)
    expect(result.current.articleGrid).toBe(result.current.articles)
    // 4 fetched of 4 total: nothing more to load
    expect(result.current.hasMoreArticles).toBe(false)
  })

  it('returns a null image URL when the featured article has no image', async () => {
    mockedFeatured.mockResolvedValue(makeArticle('featured'))

    const { result } = renderNewsList()
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.featuredArticle?._id).toBe('featured')
    expect(result.current.featuredImageUrl).toBeNull()
  })

  it('ignores a featured article that has no slug', async () => {
    mockedFeatured.mockResolvedValue(noSlug('featured'))
    mockedPage.mockResolvedValue([makeArticle('a')])

    const { result } = renderNewsList()
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.featuredArticle).toBeNull()
    expect(ids(result.current.articles)).toEqual(['a'])
  })

  it('stops after the featured fetch when unmounted mid-load', async () => {
    const featured = deferred<NewsArticle | null>()
    mockedFeatured.mockReturnValue(featured.promise)

    const { result, unmount } = renderNewsList()
    unmount()
    await act(async () => {
      featured.resolve(makeArticle('featured'))
    })

    expect(mockedCount).not.toHaveBeenCalled()
    expect(mockedPage).not.toHaveBeenCalled()
    expect(result.current.loading).toBe(true)
  })

  it('discards the first page when unmounted before it arrives', async () => {
    const page = deferred<NewsArticle[]>()
    mockedPage.mockReturnValue(page.promise)

    const { result, unmount } = renderNewsList()
    await waitFor(() => expect(mockedPage).toHaveBeenCalled())
    unmount()
    await act(async () => {
      page.resolve([makeArticle('a')])
    })

    expect(result.current.articles).toEqual([])
    expect(result.current.loading).toBe(true)
  })
})

// ─── Read time ───────────────────────────────────────────────────────────────

describe('useNewsList — getReadTimeText', () => {
  it('rounds up to whole minutes at 200 words per minute, minimum 1', async () => {
    const { result } = renderNewsList()
    await waitFor(() => expect(result.current.loading).toBe(false))
    const { getReadTimeText } = result.current

    const words = (n: number) => [
      { children: [{ text: Array.from({ length: n }, () => 'w').join(' ') }] },
    ]
    expect(getReadTimeText(undefined)).toBe('1 min read')
    expect(getReadTimeText(words(200))).toBe('1 min read')
    expect(getReadTimeText(words(201))).toBe('2 min read')
    expect(getReadTimeText(words(450))).toBe('3 min read')
  })
})

// ─── Infinite scroll ─────────────────────────────────────────────────────────

describe('useNewsList — loading more', () => {
  const setUpPagedList = async (featured: NewsArticle | null = null) => {
    mockedFeatured.mockResolvedValue(featured)
    mockedCount.mockResolvedValue(12)
    mockedPage.mockResolvedValueOnce([
      makeArticle('a'),
      makeArticle('b'),
      makeArticle('c'),
      makeArticle('d'),
      makeArticle('e'),
    ])
    const hook = renderNewsList()
    await waitFor(() => expect(hook.result.current.loading).toBe(false))
    expect(hook.result.current.hasMoreArticles).toBe(true)
    return hook
  }

  it('observes the anchor once more articles exist', async () => {
    const { anchor } = await setUpPagedList()

    expect(latestObserver().observe).toHaveBeenCalledWith(anchor)
  })

  it('ignores observer callbacks that are not intersecting', async () => {
    const { result } = await setUpPagedList()

    act(() => latestObserver().callback([]))
    act(() => latestObserver().callback([{ isIntersecting: false }]))

    expect(result.current.isLoadingMore).toBe(false)
    expect(mockedPage).toHaveBeenCalledTimes(1)
  })

  it('loads the next page after a short delay and appends filtered, deduped articles', async () => {
    const featured = makeArticle('featured')
    const { result } = await setUpPagedList(featured)
    mockedPage.mockResolvedValueOnce([
      makeArticle('a'), // duplicate of an existing article
      makeArticle('drafts.featured', { slug: { current: 'other' } }), // draft of featured
      makeArticle('x', { slug: { current: 'slug-featured' } }), // featured slug
      noSlug('y'),
      makeArticle('f'),
    ])

    vi.useFakeTimers()
    act(() => latestObserver().callback([{ isIntersecting: true }]))
    expect(result.current.isLoadingMore).toBe(true)

    // A second intersection while a load is pending is ignored
    act(() => latestObserver().callback([{ isIntersecting: true }]))
    expect(mockedPage).toHaveBeenCalledTimes(1)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(350)
    })
    vi.useRealTimers()

    await waitFor(() => expect(result.current.isLoadingMore).toBe(false))
    expect(mockedPage).toHaveBeenCalledTimes(2)
    expect(mockedPage).toHaveBeenLastCalledWith(5, 5)
    expect(ids(result.current.articles)).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
    // 10 fetched of 12: still more to load, from the new offset
    expect(result.current.hasMoreArticles).toBe(true)

    mockedPage.mockResolvedValueOnce([makeArticle('g'), makeArticle('h')])
    act(() => latestObserver().callback([{ isIntersecting: true }]))
    await waitFor(() => expect(mockedPage).toHaveBeenCalledTimes(3))
    expect(mockedPage).toHaveBeenLastCalledWith(10, 5)
    await waitFor(() => expect(result.current.hasMoreArticles).toBe(false))
    expect(ids(result.current.articles)).toEqual([
      'a',
      'b',
      'c',
      'd',
      'e',
      'f',
      'g',
      'h',
    ])
    expect(result.current.isLoadingMore).toBe(false)
  })

  it('loads the next page when there is no featured article', async () => {
    const { result } = await setUpPagedList()
    mockedPage.mockResolvedValueOnce([makeArticle('f'), noSlug('g')])

    act(() => latestObserver().callback([{ isIntersecting: true }]))

    await waitFor(() =>
      expect(ids(result.current.articles)).toEqual([
        'a',
        'b',
        'c',
        'd',
        'e',
        'f',
      ])
    )
    await waitFor(() => expect(result.current.isLoadingMore).toBe(false))
  })

  it('cancels a pending load and disconnects on unmount', async () => {
    const { unmount } = await setUpPagedList()
    const observer = latestObserver()

    vi.useFakeTimers()
    act(() => observer.callback([{ isIntersecting: true }]))
    unmount()
    await vi.advanceTimersByTimeAsync(350)

    expect(observer.disconnect).toHaveBeenCalled()
    expect(mockedPage).toHaveBeenCalledTimes(1)
  })

  it('disconnects without a pending load on unmount', async () => {
    const { unmount } = await setUpPagedList()
    const observer = latestObserver()

    unmount()

    expect(observer.disconnect).toHaveBeenCalled()
  })

  it('does not observe when the anchor is not mounted', async () => {
    mockedCount.mockResolvedValue(12)
    mockedPage.mockResolvedValue([makeArticle('a')])

    const { result } = renderHook(() => useNewsList())
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.hasMoreArticles).toBe(true)
    expect(observers).toHaveLength(0)
  })
})
