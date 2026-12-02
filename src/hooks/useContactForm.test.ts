import { act, renderHook } from '@testing-library/react'
import type { ChangeEvent, DragEvent, FormEvent } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useContactForm } from './useContactForm'
import type { UseContactFormOptions } from './useContactForm'
import {
  createServiceRequestWithKeys,
  getPresignedUrls,
  uploadToPresignedUrl,
} from '@/utils/upload'
import { captureAppException } from '@/lib/sentry'
import {
  trackSupportFormFailed,
  trackSupportFormSubmitted,
} from '@/utils/analytics'
import { FetchClientError } from '@/utils/fetchClient'

vi.mock('@/utils/upload', () => ({
  getPresignedUrls: vi.fn(),
  uploadToPresignedUrl: vi.fn(),
  createServiceRequestWithKeys: vi.fn(),
}))

vi.mock('@/lib/sentry', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/sentry')>()),
  captureAppException: vi.fn(),
  captureFetchError: vi.fn(),
}))

vi.mock('@/utils/analytics', async importOriginal => ({
  ...(await importOriginal<typeof import('@/utils/analytics')>()),
  trackSupportFormSubmitted: vi.fn(),
  trackSupportFormFailed: vi.fn(),
}))

const mockPresign = vi.mocked(getPresignedUrls)
const mockUpload = vi.mocked(uploadToPresignedUrl)
const mockCreate = vi.mocked(createServiceRequestWithKeys)
const mockCapture = vi.mocked(captureAppException)
const mockTrackOk = vi.mocked(trackSupportFormSubmitted)
const mockTrackFail = vi.mocked(trackSupportFormFailed)

type Hook = ReturnType<typeof useContactForm>

const png = (name = 'photo.png', content = 'png-bytes') =>
  new File([content], name, { type: 'image/png' })

const withSize = (file: File, size: number) => {
  Object.defineProperty(file, 'size', { value: size })
  return file
}

const RealURL = URL
const stubURL = (create: unknown, revoke: unknown) => {
  class FakeURL extends RealURL {}
  Object.assign(FakeURL, { createObjectURL: create, revokeObjectURL: revoke })
  vi.stubGlobal('URL', FakeURL)
}

const formEvent = () =>
  ({ preventDefault: vi.fn() }) as unknown as FormEvent & {
    preventDefault: ReturnType<typeof vi.fn>
  }

const dragEvent = (type: string, files?: File[] | null) =>
  ({
    type,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
    dataTransfer: { files },
  }) as unknown as DragEvent & {
    preventDefault: ReturnType<typeof vi.fn>
    stopPropagation: ReturnType<typeof vi.fn>
  }

const setup = (overrides: Partial<UseContactFormOptions> = {}) => {
  const options: UseContactFormOptions = {
    getRecaptchaToken: vi.fn(() => 'captcha-token'),
    resetRecaptcha: vi.fn(),
    ...overrides,
  }
  const rendered = renderHook(() => useContactForm(options))
  return { ...rendered, options }
}

const fillValid = (hook: { current: Hook }) => {
  act(() => {
    hook.current.setEmail('  user@example.com ')
    hook.current.setTypeOfEnquiry('TradeTrust')
    hook.current.setDescription('  Need help  ')
  })
}

const submit = async (hook: { current: Hook }) => {
  const e = formEvent()
  await act(async () => {
    await hook.current.onSubmit(e)
  })
  return e
}

const presigned = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    uploadUrl: `https://upload/${i}`,
    key: `key-${i}`,
    filename: `file-${i}.png`,
    expiresIn: 900,
  }))

describe('useContactForm', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubEnv('VITE_SUPPORT_API_BASE_URL', 'https://support.example')
    mockCreate.mockResolvedValue({ success: true })
    mockUpload.mockResolvedValue(undefined)
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    stubURL(
      vi.fn(() => 'blob:preview'),
      vi.fn()
    )
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('starts empty and invalid', () => {
    const { result } = setup()
    expect(result.current.email).toBe('')
    expect(result.current.typeOfEnquiry).toBe('')
    expect(result.current.description).toBe('')
    expect(result.current.attachments).toEqual([])
    expect(result.current.allUploaded).toBe(true)
    expect(result.current.isUploading).toBe(false)
    expect(result.current.isFormValid).toBe(false)
    expect(result.current.fileInfoText).toMatch(/10 MB/)
  })

  describe('isFormValid', () => {
    it('is true once the required fields are filled', () => {
      const { result } = setup()
      fillValid(result)
      expect(result.current.isFormValid).toBe(true)
    })

    it('requires reCAPTCHA completion when recaptchaRequired', () => {
      const { result } = setup({ recaptchaRequired: true })
      fillValid(result)
      expect(result.current.isFormValid).toBe(false)
      act(() => result.current.clearRecaptchaError())
      expect(result.current.isFormValid).toBe(true)
    })

    it('is false while an attachment has errored', async () => {
      mockPresign.mockResolvedValue([])
      const { result } = setup()
      fillValid(result)
      act(() => result.current.addFiles([png()]))
      await submit(result)
      expect(result.current.attachments[0].status).toBe('error')
      expect(result.current.isFormValid).toBe(false)
    })
  })

  describe('field setters and validators', () => {
    it('clears a field error when that field changes, and keeps it otherwise', async () => {
      const { result } = setup()
      await submit(result)
      expect(result.current.fieldErrors).toEqual({
        email: 'Please enter your email address before submitting.',
        typeOfEnquiry: 'Please select an option before submitting.',
        description: 'Please enter a description before submitting.',
      })

      act(() => result.current.setEmail('a'))
      expect(result.current.fieldErrors.email).toBeUndefined()
      const afterEmail = result.current.fieldErrors
      act(() => result.current.setEmail('ab'))
      expect(result.current.fieldErrors).toBe(afterEmail)

      act(() => result.current.setTypeOfEnquiry('OpenCerts'))
      expect(result.current.fieldErrors.typeOfEnquiry).toBeUndefined()
      const afterType = result.current.fieldErrors
      act(() => result.current.setTypeOfEnquiry(prev => prev))
      expect(result.current.fieldErrors).toBe(afterType)

      act(() => result.current.setDescription('desc'))
      expect(result.current.fieldErrors.description).toBeUndefined()
      const afterDesc = result.current.fieldErrors
      act(() => result.current.setDescription('desc2'))
      expect(result.current.fieldErrors).toBe(afterDesc)
    })

    it.each([
      ['', 'Please enter your email address before submitting.'],
      ['   ', 'Please enter your email address before submitting.'],
      ['plain', 'Please enter a valid email address.'],
      ['a@b@c.com', 'Please enter a valid email address.'],
      ['a b@c.com', 'Please enter a valid email address.'],
      ['@c.com', 'Please enter a valid email address.'],
      ['a@', 'Please enter a valid email address.'],
      ['a@nodot', 'Please enter a valid email address.'],
      ['a@.com', 'Please enter a valid email address.'],
      ['a@b.c', 'Please enter a valid email address.'],
      ['a@b.co', undefined],
      [' user@mail.example.org ', undefined],
    ])('validateEmail(%j)', (value, expected) => {
      const { result } = setup()
      act(() => result.current.setEmail(value))
      act(() => result.current.validateEmail())
      expect(result.current.fieldErrors.email).toBe(expected)
    })

    it('validateTypeOfEnquiry and validateDescription flag empty values', () => {
      const { result } = setup()
      act(() => {
        result.current.validateTypeOfEnquiry()
        result.current.validateDescription()
      })
      expect(result.current.fieldErrors.typeOfEnquiry).toBe(
        'Please select an option before submitting.'
      )
      expect(result.current.fieldErrors.description).toBe(
        'Please enter a description before submitting.'
      )

      act(() => {
        result.current.setTypeOfEnquiry('General_Enquiry')
        result.current.setDescription('   ')
      })
      act(() => {
        result.current.validateTypeOfEnquiry()
        result.current.validateDescription()
      })
      expect(result.current.fieldErrors.typeOfEnquiry).toBeUndefined()
      expect(result.current.fieldErrors.description).toBe(
        'Please enter a description before submitting.'
      )

      act(() => result.current.setDescription('text'))
      act(() => result.current.validateDescription())
      expect(result.current.fieldErrors.description).toBeUndefined()
    })
  })

  describe('reCAPTCHA callbacks', () => {
    it('handleRecaptchaExpired sets an error and reports it; clearRecaptchaError clears it', () => {
      const { result } = setup({ recaptchaRequired: true })
      fillValid(result)
      act(() => result.current.clearRecaptchaError())
      expect(result.current.isFormValid).toBe(true)

      act(() => result.current.handleRecaptchaExpired())
      expect(result.current.isFormValid).toBe(false)
      expect(result.current.fieldErrors.recaptcha).toBe(
        'reCAPTCHA verification expired. Please verify again.'
      )
      expect(mockCapture).toHaveBeenCalledWith(expect.any(Error), {
        source: 'app',
        tags: { 'recaptcha.event': 'expired' },
      })

      act(() => result.current.clearRecaptchaError())
      expect(result.current.fieldErrors.recaptcha).toBeUndefined()
      expect(result.current.isFormValid).toBe(true)
    })

    it('clearRecaptchaError keeps fieldErrors identity when there is no recaptcha error', () => {
      const { result } = setup()
      const before = result.current.fieldErrors
      act(() => result.current.clearRecaptchaError())
      expect(result.current.fieldErrors).toBe(before)
    })
  })

  describe('addFiles', () => {
    it('adds valid files as pending with a preview URL', () => {
      const { result } = setup()
      act(() => result.current.addFiles([png('a.png'), png('b.png')]))
      expect(result.current.attachments).toHaveLength(2)
      expect(result.current.attachments[0]).toMatchObject({
        filename: 'a.png',
        status: 'pending',
        progress: 0,
        previewUrl: 'blob:preview',
      })
      expect(result.current.attachments[0].id).not.toBe(
        result.current.attachments[1].id
      )
      expect(result.current.allUploaded).toBe(false)
    })

    it('omits the preview URL when createObjectURL is unavailable', () => {
      stubURL(undefined, vi.fn())
      const { result } = setup()
      act(() => result.current.addFiles([png()]))
      expect(result.current.attachments[0].previewUrl).toBeUndefined()
    })

    it('rejects empty files', () => {
      const { result } = setup()
      act(() => result.current.addFiles([png('empty.png', '')]))
      expect(result.current.attachments).toEqual([])
      expect(result.current.fieldErrors.attachments).toBe(
        'Empty files are not allowed.'
      )
    })

    it('rejects files of an unsupported type', () => {
      const { result } = setup()
      act(() =>
        result.current.addFiles([
          new File(['x'], 'doc.pdf', { type: 'application/pdf' }),
        ])
      )
      expect(result.current.attachments).toEqual([])
      expect(result.current.fieldErrors.attachments).toBe(
        'Some files were rejected. Only JPG, JPEG, and PNG files are allowed.'
      )
    })

    it('loses the rejection message when a valid file is added alongside (known bug)', () => {
      const { result } = setup()
      act(() =>
        result.current.addFiles([
          new File(['x'], 'doc.pdf', { type: 'application/pdf' }),
          png(),
        ])
      )
      expect(result.current.attachments).toHaveLength(1)
      // The rejection message is set then immediately cleared by the
      // success path, so the user never learns the pdf was dropped.
      expect(result.current.fieldErrors.attachments).toBeUndefined()
    })

    it('rejects files that push the total over the size limit', () => {
      const { result } = setup()
      act(() =>
        result.current.addFiles([withSize(png('a.png'), 6 * 1024 * 1024)])
      )
      act(() =>
        result.current.addFiles([withSize(png('b.png'), 5 * 1024 * 1024)])
      )
      expect(result.current.attachments).toHaveLength(1)
      expect(result.current.fieldErrors.attachments).toBe(
        'Total file size exceeded 10 MB limit.'
      )
    })

    it('rejects files beyond the maximum count', () => {
      const { result } = setup()
      act(() =>
        result.current.addFiles(
          Array.from({ length: 10 }, (_, i) => png(`f${i}.png`))
        )
      )
      act(() => result.current.addFiles([png('extra.png')]))
      expect(result.current.attachments).toHaveLength(10)
      expect(result.current.fieldErrors.attachments).toBe(
        'Maximum 10 files allowed.'
      )
    })

    it('clears a previous attachment error and submit error on success', async () => {
      const { result } = setup()
      act(() => result.current.addFiles([png('empty.png', '')]))
      act(() => result.current.addFiles([png()]))
      expect(result.current.fieldErrors.attachments).toBeUndefined()
    })
  })

  describe('removeAttachment / clearAllAttachments', () => {
    it('removes an attachment and revokes its preview', () => {
      const { result } = setup()
      act(() => result.current.addFiles([png('a.png'), png('b.png')]))
      const [first] = result.current.attachments
      act(() => result.current.removeAttachment(first.id))
      expect(result.current.attachments.map(a => a.filename)).toEqual(['b.png'])
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview')
    })

    it('does not revoke when there is no preview or no revokeObjectURL', () => {
      stubURL(undefined, undefined)
      const { result } = setup()
      act(() => result.current.addFiles([png('a.png'), png('b.png')]))
      act(() =>
        result.current.removeAttachment(result.current.attachments[0].id)
      )
      act(() => result.current.removeAttachment('missing'))
      act(() => result.current.clearAllAttachments())
      expect(result.current.attachments).toEqual([])
    })

    it('does not revoke an attachment without a preview when revoke exists', () => {
      stubURL(undefined, vi.fn())
      const { result } = setup()
      act(() => result.current.addFiles([png('a.png'), png('b.png')]))
      act(() =>
        result.current.removeAttachment(result.current.attachments[0].id)
      )
      act(() => result.current.clearAllAttachments())
      expect(URL.revokeObjectURL).not.toHaveBeenCalled()
    })

    it('clearAllAttachments revokes previews and clears attachment errors', () => {
      const { result } = setup()
      act(() => result.current.addFiles([png('a.png'), png('b.png')]))
      act(() => result.current.addFiles([png('empty.png', '')]))
      expect(result.current.fieldErrors.attachments).toBeDefined()

      act(() => result.current.clearAllAttachments())
      expect(result.current.attachments).toEqual([])
      expect(result.current.fieldErrors.attachments).toBeUndefined()
      expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2)

      const before = result.current.fieldErrors
      act(() => result.current.clearAllAttachments())
      expect(result.current.fieldErrors).toBe(before)
    })
  })

  describe('drag and file input', () => {
    it('tracks drag state', () => {
      const { result } = setup()
      const enter = dragEvent('dragenter')
      act(() => result.current.handleDrag(enter))
      expect(enter.preventDefault).toHaveBeenCalled()
      expect(enter.stopPropagation).toHaveBeenCalled()
      expect(result.current.dragActive).toBe(true)

      act(() => result.current.handleDrag(dragEvent('dragleave')))
      expect(result.current.dragActive).toBe(false)
      act(() => result.current.handleDrag(dragEvent('dragover')))
      expect(result.current.dragActive).toBe(true)
      act(() => result.current.handleDrag(dragEvent('drop')))
      expect(result.current.dragActive).toBe(true)
    })

    it('adds dropped files and resets drag state', () => {
      const { result } = setup()
      act(() => result.current.handleDrag(dragEvent('dragenter')))
      const drop = dragEvent('drop', [png()])
      act(() => result.current.handleDrop(drop))
      expect(drop.preventDefault).toHaveBeenCalled()
      expect(result.current.dragActive).toBe(false)
      expect(result.current.attachments).toHaveLength(1)

      act(() => result.current.handleDrop(dragEvent('drop', null)))
      expect(result.current.attachments).toHaveLength(1)
    })

    it('adds files from the input and clears its value', () => {
      const { result } = setup()
      const target = { files: [png()], value: 'C:\\fakepath\\photo.png' }
      act(() =>
        result.current.handleFileInput({
          target,
        } as unknown as ChangeEvent<HTMLInputElement>)
      )
      expect(result.current.attachments).toHaveLength(1)
      expect(target.value).toBe('')

      const empty = { files: null, value: 'x' }
      act(() =>
        result.current.handleFileInput({
          target: empty,
        } as unknown as ChangeEvent<HTMLInputElement>)
      )
      expect(result.current.attachments).toHaveLength(1)
      expect(empty.value).toBe('')
    })
  })

  describe('onSubmit', () => {
    it('stops on validation errors', async () => {
      const { result, options } = setup()
      act(() => result.current.setEmail('bad'))
      const e = await submit(result)
      expect(e.preventDefault).toHaveBeenCalled()
      expect(result.current.fieldErrors.email).toBe(
        'Please enter a valid email address.'
      )
      expect(options.getRecaptchaToken).not.toHaveBeenCalled()
      expect(mockCreate).not.toHaveBeenCalled()
    })

    it('refuses to submit while an attachment has failed', async () => {
      mockPresign.mockResolvedValue([])
      const { result, options } = setup()
      fillValid(result)
      act(() => result.current.addFiles([png()]))
      await submit(result)
      vi.mocked(options.getRecaptchaToken).mockClear()

      await submit(result)
      expect(result.current.fieldErrors.attachments).toBe(
        'Please remove failed files or try again.'
      )
      expect(options.getRecaptchaToken).not.toHaveBeenCalled()
    })

    it('requires a reCAPTCHA token', async () => {
      const { result } = setup({ getRecaptchaToken: () => '' })
      fillValid(result)
      await submit(result)
      expect(result.current.fieldErrors.recaptcha).toBe(
        'Please complete the reCAPTCHA verification.'
      )
      expect(mockCreate).not.toHaveBeenCalled()
    })

    it('reports missing support API configuration', async () => {
      vi.stubEnv('VITE_SUPPORT_API_BASE_URL', '')
      const { result } = setup({
        getRecaptchaToken: () => Promise.resolve('async-token'),
      })
      fillValid(result)
      await submit(result)
      expect(result.current.submitError).toBe(
        'Missing VITE_SUPPORT_API_BASE_URL configuration.'
      )
      expect(mockCreate).not.toHaveBeenCalled()
    })

    it('submits without attachments and resets the form', async () => {
      const { result, options } = setup({ recaptchaRequired: true })
      fillValid(result)
      act(() => result.current.clearRecaptchaError())
      await submit(result)

      expect(mockCreate).toHaveBeenCalledWith({
        email: 'user@example.com',
        description: 'Need help',
        typeOfEnquiry: 'TradeTrust',
        domain: 'localhost',
        attachmentKeys: [],
        recaptchaToken: 'captcha-token',
      })
      expect(mockPresign).not.toHaveBeenCalled()
      expect(mockTrackOk).toHaveBeenCalledWith('TradeTrust')
      expect(window.scrollTo).toHaveBeenCalledWith({
        top: 0,
        behavior: 'smooth',
      })
      expect(options.resetRecaptcha).toHaveBeenCalled()
      expect(result.current.submitSuccess).toBe(
        "Request submitted successfully. We'll get back to you soon."
      )
      expect(result.current.email).toBe('')
      expect(result.current.typeOfEnquiry).toBe('')
      expect(result.current.description).toBe('')
      expect(result.current.isSubmitting).toBe(false)
      expect(result.current.isFormValid).toBe(false)
    })

    it('clears a stale reCAPTCHA error and works without resetRecaptcha', async () => {
      const token = vi.fn(() => '')
      const { result } = setup({
        getRecaptchaToken: token,
        resetRecaptcha: undefined,
      })
      fillValid(result)
      await submit(result)
      expect(result.current.fieldErrors.recaptcha).toBeDefined()

      token.mockReturnValue('tok')
      await submit(result)
      expect(result.current.fieldErrors.recaptcha).toBeUndefined()
      expect(mockCreate).toHaveBeenCalledTimes(1)
    })

    it('clears a reCAPTCHA error raised while the token was being fetched', async () => {
      let resolveToken!: (token: string) => void
      const { result } = setup({
        getRecaptchaToken: () =>
          new Promise<string>(resolve => (resolveToken = resolve)),
      })
      fillValid(result)
      let pending!: Promise<void>
      act(() => {
        pending = result.current.onSubmit(formEvent())
      })
      act(() => result.current.handleRecaptchaExpired())
      expect(result.current.fieldErrors.recaptcha).toBeDefined()
      await act(async () => {
        resolveToken('late-token')
        await pending
      })
      expect(result.current.fieldErrors.recaptcha).toBeUndefined()
      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({ recaptchaToken: 'late-token' })
      )
    })

    it('uploads pending attachments and sends their keys', async () => {
      mockPresign.mockResolvedValue(presigned(2))
      mockUpload.mockImplementation(async (_url, _file, onProgress) => {
        onProgress?.(50)
      })
      const { result } = setup()
      fillValid(result)
      act(() =>
        result.current.addFiles([
          png('a.png'),
          new File(['x'], 'b.png', { type: '' }),
        ])
      )
      // second file has no type → rejected; add another valid one
      act(() => result.current.addFiles([png('c.png')]))
      await submit(result)

      expect(mockPresign).toHaveBeenCalledWith([
        { filename: 'a.png', contentType: 'image/png', size: 9 },
        { filename: 'c.png', contentType: 'image/png', size: 9 },
      ])
      expect(mockUpload).toHaveBeenCalledTimes(2)
      expect(mockUpload).toHaveBeenCalledWith(
        'https://upload/0',
        expect.any(File),
        expect.any(Function),
        { signal: expect.any(AbortSignal), timeoutMs: 30000 }
      )
      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          attachmentKeys: [
            { key: 'key-0', filename: 'file-0.png' },
            { key: 'key-1', filename: 'file-1.png' },
          ],
        })
      )
      expect(result.current.attachments).toEqual([])
    })

    it('falls back to octet-stream for a pending file without a type', async () => {
      mockPresign.mockResolvedValue(presigned(1))
      const { result } = setup()
      fillValid(result)
      act(() => result.current.addFiles([png()]))
      Object.defineProperty(result.current.attachments[0].file, 'type', {
        value: '',
      })
      await submit(result)
      expect(mockPresign).toHaveBeenCalledWith([
        expect.objectContaining({ contentType: 'application/octet-stream' }),
      ])
    })

    it('reuses already-uploaded keys when the request fails after upload', async () => {
      mockPresign.mockResolvedValue([
        {
          uploadUrl: 'u0',
          key: 'key-0',
          filename: 'file-0.png',
          expiresIn: 900,
        },
        { uploadUrl: 'u1', key: 'key-1', filename: '', expiresIn: 900 },
      ])
      mockCreate.mockRejectedValueOnce(new Error('Service down'))
      const { result } = setup()
      fillValid(result)
      act(() => result.current.addFiles([png('a.png'), png('b.png')]))
      await submit(result)

      expect(result.current.submitError).toBe('Service down')
      expect(mockTrackFail).toHaveBeenCalledWith('TradeTrust', 'Service down')
      expect(mockCapture).toHaveBeenCalledWith(expect.any(Error), {
        source: 'support-api',
        tags: { 'contact.stage': 'submit' },
      })
      expect(result.current.attachments.map(a => a.status)).toEqual([
        'uploaded',
        'uploaded',
      ])
      expect(result.current.allUploaded).toBe(true)

      mockPresign.mockClear()
      await submit(result)
      expect(mockPresign).not.toHaveBeenCalled()
      // The attachment whose filename came back empty is silently dropped.
      expect(mockCreate).toHaveBeenLastCalledWith(
        expect.objectContaining({
          attachmentKeys: [{ key: 'key-0', filename: 'file-0.png' }],
        })
      )
    })

    it('marks items without a presigned URL as errors', async () => {
      mockPresign.mockResolvedValue(presigned(1))
      const { result } = setup()
      fillValid(result)
      act(() => result.current.addFiles([png('a.png'), png('b.png')]))
      await submit(result)

      expect(result.current.attachments.map(a => a.status)).toEqual([
        'uploaded',
        'error',
      ])
      expect(result.current.attachments[1].error).toBe(
        'No upload URL was returned for this file.'
      )
      expect(mockCapture).toHaveBeenCalledWith(expect.any(Error), {
        source: 'support-api',
        tags: { 'upload.stage': 'presign_mismatch' },
        extra: { pendingCount: 2, presignedCount: 1, missingIndex: 1 },
      })
      expect(result.current.submitError).toBe(
        'Some files failed to upload. Please remove failed files and try again.'
      )
      expect(mockCreate).not.toHaveBeenCalled()
    })

    it('marks failed uploads as errors with the error message or a fallback', async () => {
      mockPresign.mockResolvedValue(presigned(2))
      mockUpload
        .mockRejectedValueOnce(new Error('PUT failed'))
        .mockRejectedValueOnce('boom')
      const { result } = setup()
      fillValid(result)
      act(() => result.current.addFiles([png('a.png'), png('b.png')]))
      await submit(result)

      expect(result.current.attachments.map(a => a.error)).toEqual([
        'PUT failed',
        'Upload failed',
      ])
      expect(mockCapture).toHaveBeenCalledWith('boom', {
        source: 'support-api',
        tags: { 'upload.stage': 'presigned_put' },
      })
      expect(result.current.isUploading).toBe(false)
      expect(result.current.isSubmitting).toBe(false)
    })

    it('shows uploading state while an upload is in flight', async () => {
      mockPresign.mockResolvedValue(presigned(1))
      let finish!: () => void
      mockUpload.mockImplementation(
        () => new Promise<void>(resolve => (finish = resolve))
      )
      const { result } = setup()
      fillValid(result)
      act(() => result.current.addFiles([png()]))
      let pending!: Promise<void>
      act(() => {
        pending = result.current.onSubmit(formEvent())
      })
      await act(async () => {
        await vi.waitFor(() => expect(mockUpload).toHaveBeenCalled())
      })
      expect(result.current.isSubmitting).toBe(true)
      expect(result.current.isUploading).toBe(true)
      await act(async () => {
        finish()
        await pending
      })
      expect(result.current.isSubmitting).toBe(false)
    })

    it('aborts in-flight uploads on unmount', async () => {
      mockPresign.mockResolvedValue(presigned(1))
      let signal: AbortSignal | undefined
      mockUpload.mockImplementation((_u, _f, _p, opts) => {
        signal = opts?.signal
        return new Promise<void>(() => {})
      })
      const { result, unmount } = setup()
      fillValid(result)
      act(() => result.current.addFiles([png()]))
      act(() => {
        void result.current.onSubmit(formEvent())
      })
      await act(async () => {
        await vi.waitFor(() => expect(mockUpload).toHaveBeenCalled())
      })
      unmount()
      expect(signal?.aborted).toBe(true)
    })

    it('aborts an in-flight upload when its attachment is removed', async () => {
      mockPresign.mockResolvedValue(presigned(1))
      mockUpload.mockImplementation(
        (_u, _f, _p, opts) =>
          new Promise<void>((_resolve, reject) => {
            opts?.signal?.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError'))
            )
          })
      )
      const { result } = setup()
      fillValid(result)
      act(() => result.current.addFiles([png()]))
      let pending!: Promise<void>
      act(() => {
        pending = result.current.onSubmit(formEvent())
      })
      await act(async () => {
        await vi.waitFor(() => expect(mockUpload).toHaveBeenCalled())
      })
      await act(async () => {
        result.current.removeAttachment(result.current.attachments[0].id)
        await pending
      })
      expect(result.current.attachments).toEqual([])
      // Removing a file mid-upload is reported as an upload failure.
      expect(result.current.submitError).toBe(
        'Some files failed to upload. Please remove failed files and try again.'
      )
      expect(mockCapture).toHaveBeenCalledWith(expect.any(DOMException), {
        source: 'support-api',
        tags: { 'upload.stage': 'presigned_put' },
      })
    })

    it('clearAllAttachments aborts in-flight uploads', async () => {
      mockPresign.mockResolvedValue(presigned(1))
      let signal: AbortSignal | undefined
      mockUpload.mockImplementation((_u, _f, _p, opts) => {
        signal = opts?.signal
        return new Promise<void>(() => {})
      })
      const { result } = setup()
      fillValid(result)
      act(() => result.current.addFiles([png()]))
      act(() => {
        void result.current.onSubmit(formEvent())
      })
      await act(async () => {
        await vi.waitFor(() => expect(mockUpload).toHaveBeenCalled())
      })
      act(() => result.current.clearAllAttachments())
      expect(signal?.aborted).toBe(true)
    })

    it('does not re-report FetchClientError failures to Sentry', async () => {
      mockCreate.mockRejectedValue(
        new FetchClientError({ status: 500, message: 'Server error' })
      )
      const { result } = setup()
      fillValid(result)
      await submit(result)
      expect(result.current.submitError).toBe('Server error')
      expect(mockCapture).not.toHaveBeenCalled()
    })

    it.each([
      ['a network failure', new TypeError('Failed to fetch')],
      ['an error without a message', new Error('')],
      ['a null rejection', null],
    ])('shows the outage copy for %s', async (_label, err) => {
      mockCreate.mockRejectedValue(err)
      const { result } = setup()
      fillValid(result)
      await submit(result)
      expect(result.current.submitError).toBe(
        'Our support system is temporarily unavailable. Please try again in a few minutes.'
      )
    })

    it('surfaces a presign failure', async () => {
      mockPresign.mockRejectedValue(new Error('Failed to get upload URLs'))
      const { result } = setup()
      fillValid(result)
      act(() => result.current.addFiles([png()]))
      await submit(result)
      expect(result.current.submitError).toBe('Failed to get upload URLs')
    })

    it('sends an empty domain when the hostname is unavailable', async () => {
      const { result } = setup()
      fillValid(result)
      const realWindow = globalThis.window
      // Only `location` is hidden; React still needs the rest of window.
      const noLocation = new Proxy(realWindow, {
        get: (target, prop) =>
          prop === 'location' ? undefined : Reflect.get(target, prop, target),
      })
      vi.stubGlobal('window', noLocation)
      try {
        await submit(result)
      } finally {
        vi.stubGlobal('window', realWindow)
      }
      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({ domain: '' })
      )
    })
  })
})
