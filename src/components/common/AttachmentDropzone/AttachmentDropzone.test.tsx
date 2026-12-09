import type { ComponentProps } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import AttachmentDropzone from './AttachmentDropzone'

const renderDropzone = (
  props: Partial<ComponentProps<typeof AttachmentDropzone>> = {}
) => {
  const handlers = {
    onDragEnter: vi.fn(),
    onDragLeave: vi.fn(),
    onDragOver: vi.fn(),
    onDrop: vi.fn(),
    onFileInput: vi.fn(),
  }
  const { container } = render(
    <AttachmentDropzone
      isDarkMode={false}
      dragActive={false}
      fileInfoText="Up to 5 files, 5 MB each"
      {...handlers}
      {...props}
    />
  )
  const dropArea = container.querySelector('.dropbox-area') as HTMLElement
  const fileInput = container.querySelector(
    '#contact-file-upload'
  ) as HTMLInputElement
  return { ...handlers, container, dropArea, fileInput }
}

describe('AttachmentDropzone', () => {
  it('renders the label, drop prompt and file info text', () => {
    renderDropzone()

    expect(screen.getByText('Attachment')).toBeInTheDocument()
    expect(
      screen.getByText('Drop files here to upload screenshots')
    ).toBeInTheDocument()
    expect(screen.getByText('Up to 5 files, 5 MB each')).toBeInTheDocument()
  })

  it('accepts multiple image files only', () => {
    const { fileInput } = renderDropzone()

    expect(fileInput).toHaveAttribute('type', 'file')
    expect(fileInput.multiple).toBe(true)
    expect(fileInput).toHaveAttribute(
      'accept',
      'image/jpeg,image/jpg,image/png,.jpg,.jpeg,.png'
    )
  })

  it('opens the hidden file picker from the Browse Files button', () => {
    const { fileInput } = renderDropzone()
    const click = vi.spyOn(fileInput, 'click')

    fireEvent.click(screen.getByRole('button', { name: 'Browse Files' }))

    expect(click).toHaveBeenCalledOnce()
  })

  it('passes file selections to onFileInput', () => {
    const { fileInput, onFileInput } = renderDropzone()
    const file = new File(['x'], 'shot.png', { type: 'image/png' })

    fireEvent.change(fileInput, { target: { files: [file] } })

    expect(onFileInput).toHaveBeenCalledOnce()
  })

  it('forwards drag and drop events to their handlers', () => {
    const { dropArea, onDragEnter, onDragLeave, onDragOver, onDrop } =
      renderDropzone()

    fireEvent.dragEnter(dropArea)
    fireEvent.dragOver(dropArea)
    fireEvent.dragLeave(dropArea)
    fireEvent.drop(dropArea)

    expect(onDragEnter).toHaveBeenCalledOnce()
    expect(onDragOver).toHaveBeenCalledOnce()
    expect(onDragLeave).toHaveBeenCalledOnce()
    expect(onDrop).toHaveBeenCalledOnce()
  })

  it('marks the drop area while a drag is active', () => {
    const { dropArea } = renderDropzone({ dragActive: true })
    expect(dropArea).toHaveClass('drag-active')
  })

  it('does not mark the drop area when no drag is active', () => {
    const { dropArea } = renderDropzone()
    expect(dropArea).not.toHaveClass('drag-active')
  })

  it('uses light-theme label colour and icon', () => {
    const { container } = renderDropzone()

    expect(screen.getByText('Attachment')).toHaveClass('text-neutral-20')
    expect(container.querySelector('img.upload-icon')).toHaveAttribute(
      'src',
      '/icons/upload.svg'
    )
  })

  it('uses dark-theme label colour and icon', () => {
    const { container } = renderDropzone({ isDarkMode: true })

    expect(screen.getByText('Attachment')).toHaveClass('text-neutral-50')
    expect(container.querySelector('img.upload-icon')).toHaveAttribute(
      'src',
      '/icons/upload-dark.svg'
    )
  })
})
