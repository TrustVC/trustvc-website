import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import type { NewsArticle, SanityImage } from '../types/news'

const sanity = vi.hoisted(() => ({
  fetchNewsArticleBySlug: vi.fn(),
  fetchNewsArticles: vi.fn(),
  fetchLatestFeaturedNewsArticle: vi.fn(),
  getSanityImageUrl: vi.fn(),
}))

vi.mock('../lib/sanity/news', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/sanity/news')>()),
  fetchNewsArticleBySlug: sanity.fetchNewsArticleBySlug,
  fetchNewsArticles: sanity.fetchNewsArticles,
  fetchLatestFeaturedNewsArticle: sanity.fetchLatestFeaturedNewsArticle,
}))

vi.mock('../lib/sanity/client', () => ({
  getSanityImageUrl: sanity.getSanityImageUrl,
}))

import { useNewsDetail } from './useNewsDetail'

// A chainable stand-in for the Sanity image URL builder: the URL records
// the asset and the transforms applied, so assertions can read them back.
const imageBuilder = (path: string) => ({
  width: (w: number) => imageBuilder(`${path}?w=${w}`),
  height: (h: number) => imageBuilder(`${path}&h=${h}`),
  url: () => path,
})

const image = (ref: string): SanityImage => ({ asset: { _ref: ref } })

const article = (
  slug: string,
  overrides: Partial<NewsArticle> = {}
): NewsArticle => ({
  _id: slug,
  title: `Title ${slug}`,
  slug: { current: slug },
  publishedAt: '2025-01-15T12:00:00Z',
  ...overrides,
})

const words = (n: number) => Array.from({ length: n }, () => 'word').join(' ')

const deferred = <T>() => {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const mockFetches = (
  data: NewsArticle | null,
  list: NewsArticle[] | null = [],
  latestFeatured: NewsArticle | null = null
) => {
  sanity.fetchNewsArticleBySlug.mockResolvedValue(data)
  sanity.fetchNewsArticles.mockResolvedValue(list)
  sanity.fetchLatestFeaturedNewsArticle.mockResolvedValue(latestFeatured)
}

const renderLoaded = async (slug?: string) => {
  const hook = renderHook(() => useNewsDetail(slug))
  await waitFor(() => expect(hook.result.current.loading).toBe(false))
  return hook
}

beforeEach(() => {
  sanity.getSanityImageUrl.mockImplementation((src?: SanityImage) =>
    src ? imageBuilder(`img:${src.asset._ref}`) : null
  )
})

afterEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
})

describe('useNewsDetail', () => {
  it('stops loading with no article and does not fetch when there is no slug', async () => {
    const { result } = await renderLoaded(undefined)

    expect(result.current.article).toBeNull()
    expect(result.current.nextArticle).toBeNull()
    expect(sanity.fetchNewsArticleBySlug).not.toHaveBeenCalled()
    expect(result.current).toMatchObject({
      subtitleText: '',
      articleImageUrl: null,
      nextArticleImageUrl: null,
      authorImageUrl: null,
      publishedDateLabel: 'Recent',
      updatedDateLabel: null,
      showUpdatedDate: false,
      articleReadTime: '1 min read',
      nextArticleReadTime: '1 min read',
      nextPublishedDateLabel: 'Recent',
    })
  })

  it('starts in the loading state while the article is fetched', async () => {
    mockFetches(article('a'))
    const { result } = renderHook(() => useNewsDetail('a'))
    expect(result.current.loading).toBe(true)
    expect(result.current.article).toBeNull()
    await waitFor(() => expect(result.current.loading).toBe(false))
  })

  it('derives labels, image URLs and the next article from the fetched data', async () => {
    const current = article('a', {
      subtitle: 'Sub',
      mainImage: image('main'),
      author: { name: 'Ann', image: image('author') },
      updatedAt: '2025-02-20T12:00:00Z',
      body: [{ children: [{ text: words(401) }] }],
    })
    const next = article('b', {
      mainImage: image('next'),
      publishedAt: '2025-03-01T12:00:00Z',
      body: [{ children: [{ text: words(10) }] }],
    })
    mockFetches(current, [current, next], article('a'))

    const { result } = await renderLoaded('a')

    expect(sanity.fetchNewsArticleBySlug).toHaveBeenCalledWith('a')
    expect(result.current.article).toEqual({ ...current, featured: true })
    expect(result.current.nextArticle).toBe(next)
    expect(result.current).toMatchObject({
      subtitleText: 'Sub',
      articleImageUrl: 'img:main?w=1300&h=700',
      nextArticleImageUrl: 'img:next?w=600&h=320',
      authorImageUrl: 'img:author?w=96&h=96',
      publishedDateLabel: 'January 15, 2025',
      updatedDateLabel: 'February 20, 2025',
      showUpdatedDate: true,
      articleReadTime: '3 min read',
      nextArticleReadTime: '1 min read',
      nextPublishedDateLabel: 'March 1, 2025',
    })
  })

  it('returns null image URLs when the image builder yields nothing', async () => {
    sanity.getSanityImageUrl.mockReturnValue(null)
    const current = article('a', {
      mainImage: image('main'),
      author: { name: 'Ann', image: image('author') },
    })
    const next = article('b', { mainImage: image('next') })
    mockFetches(current, [current, next])

    const { result } = await renderLoaded('a')

    expect(result.current.nextArticle).toBe(next)
    expect(result.current.articleImageUrl).toBeNull()
    expect(result.current.nextArticleImageUrl).toBeNull()
    expect(result.current.authorImageUrl).toBeNull()
  })

  it('leaves the author image null when the author has none', async () => {
    mockFetches(article('a', { author: { name: 'Ann' } }))
    const { result } = await renderLoaded('a')
    expect(result.current.authorImageUrl).toBeNull()
  })

  it('is not featured when the latest featured article is a different one', async () => {
    mockFetches(article('a'), [], article('z'))
    const { result } = await renderLoaded('a')
    expect(result.current.article?.featured).toBe(false)
  })

  it('is not featured when there is no latest featured article', async () => {
    mockFetches(article('a'), [], null)
    const { result } = await renderLoaded('a')
    expect(result.current.article?.featured).toBe(false)
  })

  it('is not featured when the article has no slug', async () => {
    const noSlug = article('a', {
      slug: undefined as unknown as NewsArticle['slug'],
    })
    mockFetches(noSlug, [article('a'), article('b')], article('a'))

    const { result } = await renderLoaded('a')

    expect(result.current.article?.featured).toBe(false)
    expect(result.current.nextArticle).toBeNull()
  })

  it('reports no article when the slug matches nothing', async () => {
    mockFetches(null, [article('a'), article('b')])
    const { result } = await renderLoaded('missing')
    expect(result.current.article).toBeNull()
    expect(result.current.nextArticle).toBeNull()
  })

  it.each([
    ['the article is last in the list', [article('x'), article('a')]],
    ['the article is not in the list', [{ _id: 'u' } as NewsArticle]],
    ['the list is empty', []],
    ['the list is not an array', null],
  ])('has no next article when %s', async (_, list) => {
    mockFetches(article('a'), list as NewsArticle[] | null)
    const { result } = await renderLoaded('a')
    expect(result.current.article).not.toBeNull()
    expect(result.current.nextArticle).toBeNull()
  })

  it('hides the updated date when it formats the same as the published date', async () => {
    mockFetches(
      article('a', {
        publishedAt: '2025-01-15T10:00:00Z',
        updatedAt: '2025-01-15T14:00:00Z',
      })
    )
    const { result } = await renderLoaded('a')
    expect(result.current.updatedDateLabel).toBe('January 15, 2025')
    expect(result.current.showUpdatedDate).toBe(false)
  })

  it('hides the updated date when there is no published date', async () => {
    mockFetches(
      article('a', {
        publishedAt: undefined,
        updatedAt: '2025-02-20T12:00:00Z',
      })
    )
    const { result } = await renderLoaded('a')
    expect(result.current.publishedDateLabel).toBe('Recent')
    expect(result.current.updatedDateLabel).toBe('February 20, 2025')
    expect(result.current.showUpdatedDate).toBe(false)
  })

  it('falls back for unparseable dates', async () => {
    mockFetches(
      article('a', { publishedAt: 'not a date', updatedAt: 'also not a date' })
    )
    const { result } = await renderLoaded('a')
    expect(result.current.publishedDateLabel).toBe('Recent')
    expect(result.current.updatedDateLabel).toBeNull()
    expect(result.current.showUpdatedDate).toBe(false)
  })

  it('clears the article and logs when a fetch fails', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const failure = new Error('boom')
    sanity.fetchNewsArticleBySlug.mockRejectedValue(failure)
    sanity.fetchNewsArticles.mockResolvedValue([])
    sanity.fetchLatestFeaturedNewsArticle.mockResolvedValue(null)

    const { result } = await renderLoaded('a')

    expect(result.current.article).toBeNull()
    expect(result.current.nextArticle).toBeNull()
    expect(error).toHaveBeenCalledWith('[Sanity] useNewsDetail failed', failure)
  })

  it('ignores a response that arrives after unmount', async () => {
    const pending = deferred<NewsArticle>()
    sanity.fetchNewsArticleBySlug.mockReturnValue(pending.promise)
    sanity.fetchNewsArticles.mockResolvedValue([])
    sanity.fetchLatestFeaturedNewsArticle.mockResolvedValue(null)

    const { result, unmount } = renderHook(() => useNewsDetail('a'))
    unmount()
    pending.resolve(article('a'))
    await pending.promise
    await Promise.resolve()

    expect(result.current.loading).toBe(true)
    expect(result.current.article).toBeNull()
  })

  it('ignores a failure that arrives after unmount', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const pending = deferred<NewsArticle>()
    sanity.fetchNewsArticleBySlug.mockReturnValue(pending.promise)
    sanity.fetchNewsArticles.mockResolvedValue([])
    sanity.fetchLatestFeaturedNewsArticle.mockResolvedValue(null)

    const { unmount } = renderHook(() => useNewsDetail('a'))
    unmount()
    pending.reject(new Error('late'))
    await pending.promise.catch(() => {})
    await Promise.resolve()

    expect(error).not.toHaveBeenCalled()
  })

  it('shows the article for the latest slug when an earlier request resolves late', async () => {
    const first = deferred<NewsArticle>()
    sanity.fetchNewsArticleBySlug
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(article('b'))
    sanity.fetchNewsArticles.mockResolvedValue([])
    sanity.fetchLatestFeaturedNewsArticle.mockResolvedValue(null)

    const { result, rerender } = renderHook(
      ({ slug }: { slug: string }) => useNewsDetail(slug),
      { initialProps: { slug: 'a' } }
    )
    rerender({ slug: 'b' })
    await waitFor(() => expect(result.current.loading).toBe(false))

    first.resolve(article('a'))
    await first.promise
    await Promise.resolve()

    expect(result.current.article?.slug.current).toBe('b')
  })
})
