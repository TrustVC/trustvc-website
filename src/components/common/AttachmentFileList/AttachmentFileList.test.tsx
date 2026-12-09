import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { AttachmentFileList } from './AttachmentFileList'
import type { AttachmentItem } from '@/types/attachment'

vi.mock('@/components/common/FileItem', () => ({
  FileItem: ({
    item,
    onRemove,
    isDarkMode,
  }: {
    item: AttachmentItem
    onRemove: (id: string) => void
    isDarkMode: boolean
  }) => (
    <button
      type="button"
      data-testid={`file-${item.id}`}
      data-dark={String(isDarkMode)}
      onClick={() => onRemove(item.id)}
    >
      {item.filename}
    </button>
  ),
}))

const makeItem = (id: string, filename: string): AttachmentItem => ({
  id,
  file: new File(['x'], filename, { type: 'image/png' }),
  filename,
  status: 'uploaded',
  progress: 100,
})

describe('AttachmentFileList', () => {
  it('renders nothing when there are no attachments', () => {
    const { container } = render(
      <AttachmentFileList
        attachments={[]}
        onRemove={vi.fn()}
        onClearAll={vi.fn()}
        isDarkMode={false}
      />
    )

    expect(container).toBeEmptyDOMElement()
  })

  it('renders one item per attachment with the theme passed through', () => {
    render(
      <AttachmentFileList
        attachments={[makeItem('a', 'one.png'), makeItem('b', 'two.png')]}
        onRemove={vi.fn()}
        onClearAll={vi.fn()}
        isDarkMode={true}
      />
    )

    expect(screen.getByTestId('file-a')).toHaveTextContent('one.png')
    expect(screen.getByTestId('file-b')).toHaveTextContent('two.png')
    expect(screen.getByTestId('file-a')).toHaveAttribute('data-dark', 'true')
  })

  it('calls onClearAll from the Clear All Files button', () => {
    const onClearAll = vi.fn()
    render(
      <AttachmentFileList
        attachments={[makeItem('a', 'one.png')]}
        onRemove={vi.fn()}
        onClearAll={onClearAll}
        isDarkMode={false}
      />
    )

    fireEvent.click(screen.getByRole('button', { name: 'Clear All Files' }))

    expect(onClearAll).toHaveBeenCalledOnce()
  })

  it('passes onRemove down to each item', () => {
    const onRemove = vi.fn()
    render(
      <AttachmentFileList
        attachments={[makeItem('a', 'one.png'), makeItem('b', 'two.png')]}
        onRemove={onRemove}
        onClearAll={vi.fn()}
        isDarkMode={false}
      />
    )

    fireEvent.click(screen.getByTestId('file-b'))

    expect(onRemove).toHaveBeenCalledWith('b')
  })
})
