import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { FileItem } from './index'
import type { AttachmentItem } from '@/types/attachment'

const makeItem = (overrides: Partial<AttachmentItem> = {}): AttachmentItem => ({
  id: 'file-1',
  file: new File(['x'], 'report.pdf'),
  filename: 'report.pdf',
  status: 'uploaded',
  progress: 100,
  ...overrides,
})

const renderItem = (
  overrides: Partial<AttachmentItem> = {},
  isDarkMode = false,
  onRemove = vi.fn()
) => {
  const utils = render(
    <FileItem
      item={makeItem(overrides)}
      onRemove={onRemove}
      isDarkMode={isDarkMode}
    />
  )
  return { ...utils, onRemove }
}

const statusLine = (container: HTMLElement) =>
  container.querySelectorAll('p')[1] as HTMLElement

describe('FileItem', () => {
  it('shows the filename, with the full name as its title', () => {
    renderItem()

    const name = screen.getByText('report.pdf')
    expect(name).toHaveAttribute('title', 'report.pdf')
  })

  it('truncates a long filename but keeps the full name in the title', () => {
    const filename = `${'a'.repeat(50)}.pdf`
    renderItem({ filename })

    const name = screen.getByTitle(filename)
    expect(name.textContent).toHaveLength(36)
    expect(name.textContent).toMatch(/\.\.\.\.pdf$/)
  })

  it('calls onRemove with the item id', () => {
    const { onRemove } = renderItem()

    fireEvent.click(screen.getByRole('button', { name: 'Remove report.pdf' }))

    expect(onRemove).toHaveBeenCalledWith('file-1')
  })

  describe('status line', () => {
    it.each([
      [{ status: 'uploading', progress: 42 }, 'Uploading - 42%'],
      [
        { status: 'uploading', progress: undefined as unknown as number },
        'Uploading - 0%',
      ],
      [{ status: 'uploaded' }, 'Uploaded'],
      [{ status: 'pending' }, ''],
      [{ status: 'error', error: 'Too large' }, 'Too large'],
      [{ status: 'error' }, 'Error'],
    ] as [Partial<AttachmentItem>, string][])('%j → "%s"', (item, label) => {
      const { container } = renderItem(item)
      expect(statusLine(container).textContent).toBe(label)
    })

    it('is red, with a red border, on error', () => {
      const { container } = renderItem({ status: 'error' })

      expect(statusLine(container)).toHaveClass('text-red-500')
      expect(container.firstChild).toHaveClass('border-red-500')
    })

    it.each([
      [false, 'text-neutral-20'],
      [true, 'text-neutral-50'],
    ])('uses the theme colour otherwise (dark: %s)', (isDarkMode, cls) => {
      const { container } = renderItem({}, isDarkMode)

      expect(statusLine(container)).toHaveClass(cls)
      expect(container.firstChild).not.toHaveClass('border-red-500')
    })
  })

  describe('thumbnail', () => {
    it('shows an error mark on error, even with a preview', () => {
      renderItem({ status: 'error', previewUrl: 'blob:preview' })

      expect(screen.getByText('!')).toBeInTheDocument()
      expect(screen.queryByRole('img')).not.toBeInTheDocument()
    })

    it('shows the image preview when there is one', () => {
      renderItem({ previewUrl: 'blob:preview', status: 'uploading' })

      expect(screen.getByAltText('report.pdf')).toHaveAttribute(
        'src',
        'blob:preview'
      )
    })

    it.each([
      [false, 'text-neutral-20/30'],
      [true, 'text-neutral-50/30'],
    ])(
      'shows a progress ring while uploading (dark: %s)',
      (isDarkMode, trackClass) => {
        const { container } = renderItem(
          { status: 'uploading', progress: 50 },
          isDarkMode
        )

        const circles = container.querySelectorAll('circle')
        expect(circles).toHaveLength(2)
        expect(circles[0]).toHaveClass(trackClass)
        expect(circles[1]).toHaveAttribute('stroke-dasharray', '51 100')
      }
    )

    it('draws an empty ring when progress is missing', () => {
      const { container } = renderItem({
        status: 'uploading',
        progress: undefined as unknown as number,
      })

      expect(container.querySelectorAll('circle')[1]).toHaveAttribute(
        'stroke-dasharray',
        '0 100'
      )
    })

    it.each([
      [false, 'text-neutral-20'],
      [true, 'text-neutral-50'],
    ])('shows a placeholder otherwise (dark: %s)', (isDarkMode, cls) => {
      renderItem({ status: 'uploaded' }, isDarkMode)

      expect(screen.getByText('Preview')).toHaveClass(cls)
    })
  })

  it.each([
    [false, 'bg-white/90', 'text-neutral-10', 'hover:bg-black/10'],
    [true, 'bg-black/10', 'text-neutral-60', 'hover:bg-white/10'],
  ])(
    'applies the theme to the card, name and button (dark: %s)',
    (isDarkMode, cardClass, nameClass, buttonClass) => {
      const { container } = renderItem({}, isDarkMode)

      expect(container.firstChild).toHaveClass(cardClass)
      expect(screen.getByText('report.pdf')).toHaveClass(nameClass)
      expect(screen.getByRole('button')).toHaveClass(buttonClass)
    }
  )
})
