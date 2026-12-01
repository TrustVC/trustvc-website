import { useEffect, useMemo, useState } from 'react'
import { format } from 'date-fns'
import {
  fetchNewsArticleBySlug,
  fetchNewsArticles,
  fetchLatestFeaturedNewsArticle,
  getBodyText,
} from '../lib/sanity/news'
import { getSanityImageUrl } from '../lib/sanity/client'
import type { NewsArticle, NewsDetailHookResult } from '../types/news'

const safeFormatDate = (dateStr?: string, fallback = 'Recent'): string => {
  if (!dateStr) return fallback
  const d = new Date(dateStr)
  return Number.isNaN(d.getTime()) ? fallback : format(d, 'MMMM d, yyyy')
}

const getReadTimeText = (body?: NewsArticle['body']) => {
  const words = getBodyText(body).split(/\s+/).filter(Boolean).length
  const minutes = Math.max(1, Math.ceil(words / 200))
  return `${minutes} min read`
}

type MaybeArticle = NewsArticle | null | undefined

// The article, flagged as featured when it is the latest featured article.
const markFeatured = (
  data: MaybeArticle,
  latestFeatured: MaybeArticle
): NewsArticle | null => {
  if (!data) return null
  const featuredSlug = latestFeatured?.slug?.current
  const isFeaturedBySlug = Boolean(
    data.slug?.current && featuredSlug && data.slug.current === featuredSlug
  )
  return { ...data, featured: isFeaturedBySlug }
}

// The article listed after this one, or null when it is last or not listed.
const findNextArticle = (
  data: MaybeArticle,
  list: NewsArticle[] | null | undefined
): NewsArticle | null => {
  if (!data?.slug?.current || !Array.isArray(list) || !list.length) return null
  const idx = list.findIndex(a => a.slug?.current === data.slug?.current)
  return idx >= 0 && idx < list.length - 1 ? list[idx + 1] : null
}

export const useNewsDetail = (slug?: string): NewsDetailHookResult => {
  const [article, setArticle] = useState<NewsArticle | null>(null)
  const [nextArticle, setNextArticle] = useState<NewsArticle | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let isActive = true

    const load = async () => {
      if (!slug) {
        if (isActive) {
          setArticle(null)
          setNextArticle(null)
          setLoading(false)
        }
        return
      }

      if (isActive) {
        setLoading(true)
      }

      try {
        const [data, list, latestFeatured] = await Promise.all([
          fetchNewsArticleBySlug(slug),
          fetchNewsArticles(),
          fetchLatestFeaturedNewsArticle(),
        ])

        if (!isActive) return

        setArticle(markFeatured(data, latestFeatured))
        setNextArticle(findNextArticle(data, list))
      } catch (err) {
        if (isActive) {
          setArticle(null)
          setNextArticle(null)
          console.error('[Sanity] useNewsDetail failed', err)
        }
      } finally {
        if (isActive) {
          setLoading(false)
        }
      }
    }

    void load()

    return () => {
      isActive = false
    }
  }, [slug])

  const subtitleText: string = useMemo(() => article?.subtitle || '', [article])

  const articleImageUrl: string | null = useMemo(
    () =>
      article
        ? (getSanityImageUrl(article.mainImage)
            ?.width(1300)
            .height(700)
            .url() ?? null)
        : null,
    [article]
  )
  const nextArticleImageUrl: string | null = useMemo(
    () =>
      nextArticle
        ? (getSanityImageUrl(nextArticle.mainImage)
            ?.width(600)
            .height(320)
            .url() ?? null)
        : null,
    [nextArticle]
  )
  const authorImageUrl: string | null = useMemo(
    () =>
      article?.author?.image
        ? (getSanityImageUrl(article.author.image)
            ?.width(96)
            .height(96)
            .url() ?? null)
        : null,
    [article]
  )
  const publishedDateLabel: string = useMemo(
    () => safeFormatDate(article?.publishedAt),
    [article?.publishedAt]
  )
  const updatedDateLabel: string | null = useMemo(
    () =>
      article?.updatedAt ? safeFormatDate(article.updatedAt, '') || null : null,
    [article?.updatedAt]
  )
  const nextPublishedDateLabel: string = useMemo(
    () => safeFormatDate(nextArticle?.publishedAt),
    [nextArticle?.publishedAt]
  )
  const showUpdatedDate = Boolean(
    updatedDateLabel &&
    article?.publishedAt &&
    updatedDateLabel !== publishedDateLabel
  )
  const articleReadTime: string = useMemo(
    () => (article ? getReadTimeText(article.body) : '1 min read'),
    [article]
  )
  const nextArticleReadTime: string = useMemo(
    () => (nextArticle ? getReadTimeText(nextArticle.body) : '1 min read'),
    [nextArticle]
  )

  return {
    article,
    nextArticle,
    loading,
    subtitleText,
    articleImageUrl,
    nextArticleImageUrl,
    authorImageUrl,
    publishedDateLabel,
    updatedDateLabel,
    showUpdatedDate,
    articleReadTime,
    nextArticleReadTime,
    nextPublishedDateLabel,
  }
}
