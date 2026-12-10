import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { PortableTextBlock } from '../../../types/news'

const getSanityImageUrl = vi.hoisted(() => vi.fn())

vi.mock('../../../lib/sanity/client', () => ({ getSanityImageUrl }))

import NewsDetailBody from './NewsDetailBody'

const renderBody = (blocks?: PortableTextBlock[], isDarkMode = false) =>
  render(<NewsDetailBody isDarkMode={isDarkMode} blocks={blocks} />)

const para = (
  children: PortableTextBlock['children'],
  extra: Partial<PortableTextBlock> = {}
): PortableTextBlock => ({ _type: 'block', children, ...extra })

const imageBlock = (asset?: { _ref?: string }, alt?: string) =>
  ({ _type: 'image', asset, alt }) as unknown as PortableTextBlock

beforeEach(() => {
  getSanityImageUrl.mockReset()
  getSanityImageUrl.mockImplementation((src: { asset: { _ref: string } }) => ({
    width: (w: number) => ({
      url: () =>
        src.asset._ref === 'no-url' ? '' : `img:${src.asset._ref}?w=${w}`,
    }),
  }))
})

describe('NewsDetailBody', () => {
  it.each([[undefined], [[]]])(
    'shows a placeholder when there is no content (%j)',
    blocks => {
      renderBody(blocks)
      expect(screen.getByText('No content available yet.')).toBeInTheDocument()
    }
  )

  it('applies the light and dark body colours', () => {
    const { container, rerender } = renderBody(undefined, false)
    expect(container.firstChild).toHaveClass(
      'news-article-body',
      'text-[#3D444D]'
    )

    rerender(<NewsDetailBody isDarkMode blocks={undefined} />)
    expect(container.firstChild).toHaveClass('text-[#A9B2BB]')
  })

  it('renders plain paragraphs, including ones without spans or text', () => {
    const { container } = renderBody([
      para([{ _key: 's1', text: 'Hello there' }], { _key: 'b1' }),
      para(undefined),
      para([{}]),
    ])

    const paragraphs = container.querySelectorAll('p')
    expect(paragraphs).toHaveLength(3)
    expect(paragraphs[0]).toHaveTextContent('Hello there')
    expect(paragraphs[1]).toBeEmptyDOMElement()
    expect(paragraphs[2].querySelector('span')).toBeEmptyDOMElement()
  })

  it('nests strong, em and code marks', () => {
    renderBody([
      para([{ text: 'all three', marks: ['strong', 'em', 'code'] }]),
      para([{ text: 'bold only', marks: ['strong'] }]),
    ])

    const code = screen.getByText('all three')
    expect(code.tagName).toBe('STRONG')
    expect(code.parentElement?.tagName).toBe('EM')
    expect(code.parentElement?.parentElement?.tagName).toBe('CODE')
    expect(code.parentElement?.parentElement).toHaveClass('bg-black/10')
    expect(screen.getByText('bold only').tagName).toBe('STRONG')
  })

  it('styles inline code for dark mode', () => {
    renderBody([para([{ text: 'x = 1', marks: ['code'] }])], true)
    expect(screen.getByText('x = 1')).toHaveClass('bg-white/10')
  })

  it('opens external links in a new tab', () => {
    renderBody([
      para([{ text: 'TrustVC', marks: ['l1'] }], {
        markDefs: [{ _key: 'l1', _type: 'link', href: 'https://example.com' }],
      }),
    ])

    const link = screen.getByRole('link', { name: 'TrustVC' })
    expect(link).toHaveAttribute('href', 'https://example.com')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('keeps internal links in the same tab', () => {
    renderBody([
      para([{ text: 'Docs', marks: ['l1', 'strong'] }], {
        markDefs: [{ _key: 'l1', _type: 'link', href: '/docs' }],
      }),
    ])

    const link = screen.getByRole('link', { name: 'Docs' })
    expect(link).toHaveAttribute('href', '/docs')
    expect(link).not.toHaveAttribute('target')
    expect(link).not.toHaveAttribute('rel')
    expect(link.querySelector('strong')).toHaveTextContent('Docs')
  })

  it('does not link text whose mark is not a usable link definition', () => {
    renderBody([
      para([{ text: 'no defs', marks: ['l1'] }]),
      para([{ text: 'not a link', marks: ['c1'] }], {
        markDefs: [{ _key: 'c1', _type: 'comment' }],
      }),
      para([{ text: 'no href', marks: ['l2'] }], {
        markDefs: [{ _key: 'l2', _type: 'link' }],
      }),
    ])

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getByText('no defs')).toBeInTheDocument()
    expect(screen.getByText('not a link')).toBeInTheDocument()
    expect(screen.getByText('no href')).toBeInTheDocument()
  })

  it.each([
    [false, 'text-[#1E2026]', 'text-[#3D444D]'],
    [true, 'text-[#DEE4E9]', 'text-[#A9B2BB]'],
  ])(
    'renders headings and blockquotes (dark mode: %s)',
    (isDarkMode, headingClass, quoteClass) => {
      const { container } = renderBody(
        [
          para([{ text: 'Heading two' }], { style: 'h2' }),
          para([{ text: 'Heading three' }], { style: 'h3' }),
          para([{ text: 'A quote' }], { style: 'blockquote' }),
          para([{ text: 'Normal' }], { style: 'normal' }),
        ],
        isDarkMode
      )

      expect(
        screen.getByRole('heading', { level: 2, name: 'Heading two' })
      ).toHaveClass(headingClass)
      expect(
        screen.getByRole('heading', { level: 3, name: 'Heading three' })
      ).toHaveClass(headingClass)
      const quote = container.querySelector('blockquote')
      expect(quote).toHaveTextContent('A quote')
      expect(quote).toHaveClass(quoteClass)
      expect(screen.getByText('Normal').closest('p')).toBeInTheDocument()
    }
  )

  it('groups consecutive list items into bulleted and numbered lists', () => {
    const { container } = renderBody([
      para([{ text: 'Intro' }]),
      para([{ text: 'Bullet 1' }], { listItem: 'bullet', _key: 'li1' }),
      para([{ text: 'Bullet 2' }], { listItem: 'bullet' }),
      para([{ text: 'Step 1' }], { listItem: 'number' }),
      para([{ text: 'Step 2' }], { listItem: 'number' }),
      para([{ text: 'Outro' }]),
    ])

    const ul = container.querySelector('ul')
    const ol = container.querySelector('ol')
    expect(ul).toHaveClass('list-disc')
    expect(ol).toHaveClass('list-decimal')
    expect(Array.from(ul!.children).map(li => li.textContent)).toEqual([
      'Bullet 1',
      'Bullet 2',
    ])
    expect(Array.from(ol!.children).map(li => li.textContent)).toEqual([
      'Step 1',
      'Step 2',
    ])
    expect(
      Array.from(container.firstElementChild!.children).map(el => el.tagName)
    ).toEqual(['P', 'UL', 'OL', 'P'])
  })

  it('renders image blocks through the Sanity image builder', () => {
    renderBody([
      imageBlock({ _ref: 'image-abc' }, 'A diagram'),
      imageBlock({ _ref: 'image-def' }),
    ])

    expect(getSanityImageUrl).toHaveBeenCalledWith({
      asset: { _ref: 'image-abc' },
    })
    expect(screen.getByRole('img', { name: 'A diagram' })).toHaveAttribute(
      'src',
      'img:image-abc?w=900'
    )
    const unlabelled = document.querySelector('img[src="img:image-def?w=900"]')
    expect(unlabelled).toHaveAttribute('alt', '')
  })

  it('skips image blocks with no asset or no resolvable URL', () => {
    getSanityImageUrl.mockImplementationOnce(() => null)
    const { container } = renderBody([
      imageBlock({ _ref: 'unconfigured' }),
      imageBlock(undefined),
      imageBlock({}),
      imageBlock({ _ref: 'no-url' }),
      para([{ text: 'After images' }]),
    ])

    expect(container.querySelectorAll('img')).toHaveLength(0)
    expect(screen.getByText('After images')).toBeInTheDocument()
  })
})
