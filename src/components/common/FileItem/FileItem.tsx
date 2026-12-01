import React from 'react'
import { truncateFilename } from '@/types/attachment'
import type { AttachmentItem } from '@/types/attachment'

interface FileItemProps {
  item: AttachmentItem
  onRemove: (_id: string) => void
  isDarkMode: boolean
}

const getStatusLabel = ({ status, progress, error }: AttachmentItem) => {
  if (status === 'uploading') {
    return `Uploading - ${progress ?? 0}%`
  }
  if (status === 'uploaded') {
    return 'Uploaded'
  }
  if (status === 'pending') {
    return ''
  }
  return error || 'Error'
}

const getStatusClass = (isError: boolean, isDarkMode: boolean) => {
  if (isError) return 'text-red-500'
  return isDarkMode ? 'text-neutral-50' : 'text-neutral-20'
}

const renderUploadProgress = (
  progress: number | undefined,
  isDarkMode: boolean
) => (
  <div className="relative w-8 h-8">
    <svg aria-hidden="true" className="w-8 h-8 -rotate-90" viewBox="0 0 36 36">
      <circle
        cx="18"
        cy="18"
        r="16"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        className={isDarkMode ? 'text-neutral-50/30' : 'text-neutral-20/30'}
      />
      <circle
        cx="18"
        cy="18"
        r="16"
        fill="none"
        strokeWidth="3"
        strokeDasharray={`${(progress ?? 0) * 1.02} 100`}
        strokeLinecap="round"
        className="transition-all duration-300"
        stroke="#686AD2"
      />
    </svg>
  </div>
)

// Thumbnail: error mark, image preview, upload progress ring, or a placeholder.
const renderThumbnail = (item: AttachmentItem, isDarkMode: boolean) => {
  if (item.status === 'error') {
    return <span className="text-red-500 text-xs font-medium">!</span>
  }
  if (item.previewUrl) {
    return (
      <img
        src={item.previewUrl}
        alt={item.filename}
        className="w-10 h-10 object-cover"
      />
    )
  }
  if (item.status === 'uploading') {
    return renderUploadProgress(item.progress, isDarkMode)
  }
  return (
    <span
      className={`text-xs ${isDarkMode ? 'text-neutral-50' : 'text-neutral-20'}`}
    >
      Preview
    </span>
  )
}

export function FileItem({
  item,
  onRemove,
  isDarkMode,
}: Readonly<FileItemProps>) {
  const { id, filename } = item
  const displayName = truncateFilename(filename, 36)
  const isError = item.status === 'error'
  const themeClass = isDarkMode
    ? 'bg-black/10 border-white/15'
    : 'bg-white/90 border-black/10'
  const errorBorderClass = isError ? 'border-red-500' : ''

  return (
    <div
      className={`flex items-center gap-3 rounded-lg border p-3 min-w-0 ${themeClass} ${errorBorderClass}`}
    >
      <div className="flex-shrink-0 w-10 h-10 flex items-center justify-center rounded-[8px] bg-neutral-33/50 overflow-hidden">
        {renderThumbnail(item, isDarkMode)}
      </div>
      <div className="min-w-0 flex-1">
        <p
          className={`text-sm font-medium truncate ${isDarkMode ? 'text-neutral-60' : 'text-neutral-10'}`}
          title={filename}
        >
          {displayName}
        </p>
        <p className={`text-xs mt-0.5 ${getStatusClass(isError, isDarkMode)}`}>
          {getStatusLabel(item)}
        </p>
      </div>
      <button
        type="button"
        onClick={() => onRemove(id)}
        className={`flex-shrink-0 p-1 rounded transition-colors ${isDarkMode ? 'hover:bg-white/10 text-neutral-50' : 'hover:bg-black/10 text-neutral-20'}`}
        aria-label={`Remove ${filename}`}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M12 4L4 12M4 4l8 8"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </button>
    </div>
  )
}
