import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  FrameConnector,
  renderDocument,
  selectTemplate,
  print as framePrint,
  FrameActions,
} from '@trustvc/decentralized-renderer-react-components'
import { QRCodeSVG } from 'qrcode.react'
import Spinner from '../../icons/Spinner'
import InlineTemplateRenderer, {
  InlineTemplateRendererHandle,
} from './InlineTemplateRenderer'
import {
  hasInlineTemplate,
  getTemplateSourceUrl,
  toSafeHttpUrl,
  getOpenAttestationData,
  getQRCodeLink,
  getAttachments,
  formatFileSize,
  DocumentAttachment,
} from '../../../utils/helper'
import {
  QRCodeIcon,
  PrinterIcon,
  DownloadIcon,
  FileIcon,
  ExclamationTriangle,
} from '../../common/Icons'

interface TemplateTab {
  id: string
  label: string
}

const SCROLLBAR_WIDTH = 20

interface DocumentRendererProps {
  rawDocument: unknown
  fileName: string
  invalidAttachments?: DocumentAttachment[]
}

const DEFAULT_TEMPLATE_SOURCE = 'https://generic-templates.tradetrust.io/'

const INLINE_TEMPLATE_TAB_ID = 'inline-template'

const DocumentRenderer: React.FC<DocumentRendererProps> = ({
  rawDocument,
  fileName,
  invalidAttachments = [],
}) => {
  const toFrame = useRef<any>()
  const [templates, setTemplates] = useState<TemplateTab[]>([])
  const [selectedTemplate, setSelectedTemplate] = useState<string>('')
  const [rendererHeight, setRendererHeight] = useState(250)
  const [isRendererReady, setIsRendererReady] = useState(false)
  const [qrCodePopover, setQrCodePopover] = useState(false)
  const qrWrapperRef = useRef<HTMLDivElement>(null)
  const inlineRef = useRef<InlineTemplateRendererHandle>(null)
  // Set when the INLINE_HTML_TEMPLATE entry fails to render, dropping back to the document's
  // URL-based renderMethod entry via the FrameConnector below.
  const [inlineTemplateFailed, setInlineTemplateFailed] = useState(false)
  const documentHasInlineTemplate = useMemo(
    () => hasInlineTemplate(rawDocument),
    [rawDocument]
  )
  const isInlineTemplate = documentHasInlineTemplate && !inlineTemplateFailed

  // Reset renderer state when document changes
  useEffect(() => {
    setIsRendererReady(false)
    setTemplates([])
    setSelectedTemplate('')
    setInlineTemplateFailed(false)
  }, [rawDocument])

  const onInlineTemplateRendered = useCallback(
    (templateName: string | undefined) => {
      // No FrameConnector is mounted while the inline template is shown.
      toFrame.current = undefined
      setTemplates([
        {
          id: INLINE_TEMPLATE_TAB_ID,
          label: templateName?.replace(/_/g, ' ') || 'Document',
        },
      ])
      setSelectedTemplate(INLINE_TEMPLATE_TAB_ID)
      setIsRendererReady(true)
    },
    []
  )
  const onInlineTemplateFailure = useCallback(
    () => setInlineTemplateFailed(true),
    []
  )

  const document = useMemo(
    () => (rawDocument ? getOpenAttestationData(rawDocument) : undefined),
    [rawDocument]
  )

  const templateSource = useMemo(
    () =>
      rawDocument
        ? (getTemplateSourceUrl(rawDocument) ?? DEFAULT_TEMPLATE_SOURCE)
        : undefined,
    [rawDocument]
  )
  const templateSourceHref = useMemo(
    () => toSafeHttpUrl(templateSource),
    [templateSource]
  )
  const qrCodeUrl = useMemo(
    () => (rawDocument ? getQRCodeLink(rawDocument) : undefined),
    [rawDocument]
  )
  const attachments = useMemo(
    () => (rawDocument ? getAttachments(rawDocument) : []),
    [rawDocument]
  )

  const invalidFilenames = useMemo(
    () => new Set(invalidAttachments.map(a => a.filename)),
    [invalidAttachments]
  )

  const onConnected = useCallback(
    (frame: any) => {
      toFrame.current = frame
      if (toFrame.current) {
        toFrame.current(
          renderDocument({ document, rawDocument: rawDocument as any })
        )
      }
    },
    [document, rawDocument]
  )

  const handleFrameDispatch = useCallback((action: FrameActions): void => {
    if (action.type === 'UPDATE_HEIGHT') {
      setRendererHeight((action as any).payload + SCROLLBAR_WIDTH)
    }
    if (action.type === 'UPDATE_TEMPLATES') {
      const newTemplates = (action as any).payload as TemplateTab[]
      const filtered = newTemplates.filter(
        (t: any) =>
          t.type === 'custom-template' ||
          t.type === 'application/pdf' ||
          !t.type
      )
      setTemplates(filtered)
      if (filtered.length > 0) {
        setSelectedTemplate(filtered[0].id)
      }
      setIsRendererReady(true)
    }
  }, [])

  useEffect(() => {
    if (toFrame.current && document) {
      toFrame.current(
        renderDocument({ document, rawDocument: rawDocument as any })
      )
    }
  }, [document, rawDocument])

  useEffect(() => {
    if (
      toFrame.current &&
      selectedTemplate &&
      selectedTemplate !== 'attachmentTab'
    ) {
      toFrame.current(selectTemplate(selectedTemplate))
    }
  }, [selectedTemplate])

  useEffect(() => {
    if (!qrCodePopover) return
    const handleClickOutside = (e: MouseEvent) => {
      if (
        qrWrapperRef.current &&
        !qrWrapperRef.current.contains(e.target as Node)
      ) {
        setQrCodePopover(false)
      }
    }
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setQrCodePopover(false)
      }
    }
    window.document.addEventListener('mousedown', handleClickOutside)
    window.document.addEventListener('keydown', handleEscape)
    return () => {
      window.document.removeEventListener('mousedown', handleClickOutside)
      window.document.removeEventListener('keydown', handleEscape)
    }
  }, [qrCodePopover])

  const handlePrint = () => {
    if (isInlineTemplate) {
      inlineRef.current?.print()
    } else if (toFrame.current) {
      toFrame.current(framePrint())
    }
  }

  const downloadHref = useMemo(
    () =>
      rawDocument
        ? `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(rawDocument, null, 2))}`
        : undefined,
    [rawDocument]
  )

  if (!templateSource) return null

  return (
    <div
      className="vr-renderer-wrapper"
      data-testid="document-renderer"
      data-renderer-ready={isRendererReady ? 'true' : 'false'}
    >
      {/* Template tabs — hidden until renderer is ready */}
      <div
        className="vr-template-tabs-wrapper"
        style={{ display: isRendererReady ? undefined : 'none' }}
      >
        <div className="vr-template-tabs" role="tablist">
          {templates.map(({ id, label }) => {
            const isInvalid = invalidFilenames.has(label)
            const isActive = id === selectedTemplate
            return (
              <button
                key={id}
                id={`tab-${id}`}
                role="tab"
                aria-selected={isActive}
                className={`vr-template-tab ${isActive ? 'vr-template-tab--active' : ''}${isInvalid ? ' vr-template-tab--invalid' : ''}`}
                onClick={() => setSelectedTemplate(id)}
              >
                {isInvalid && (
                  <ExclamationTriangle
                    color={isActive ? '#B83152' : '#5B6571'}
                  />
                )}
                <span>{label}</span>
              </button>
            )
          })}
          {attachments.length > 0 && (
            <button
              id="tab-attachments"
              role="tab"
              aria-selected={selectedTemplate === 'attachmentTab'}
              className={`vr-template-tab ${selectedTemplate === 'attachmentTab' ? 'vr-template-tab--active' : ''}`}
              onClick={() => setSelectedTemplate('attachmentTab')}
            >
              <span>Attachments</span>
              <span className="vr-attachment-count">{attachments.length}</span>
            </button>
          )}
        </div>
      </div>

      {/* Content card */}
      <div className="vr-renderer-section">
        {/* Attachments pane */}
        {selectedTemplate === 'attachmentTab' && (
          <div
            id="tabpanel-attachments"
            role="tabpanel"
            aria-labelledby="tab-attachments"
            tabIndex={0}
          >
            <AttachmentsPane attachments={attachments} />
          </div>
        )}

        {/* Document utility toolbar */}
        {templates.length > 0 && selectedTemplate !== 'attachmentTab' && (
          <div className="vr-doc-utility">
            <div className="vr-doc-utility-wrap">
              {selectedTemplate && selectedTemplate !== 'default-template' && (
                <div className="vr-doc-utility-info">
                  <div className="vr-doc-utility-label">Rendered View:</div>
                  <div
                    className="vr-doc-utility-detail"
                    data-testid="rendered-view"
                  >
                    {(
                      templates.find(t => t.id === selectedTemplate)?.label ??
                      selectedTemplate
                    )
                      .trim()
                      .toUpperCase()}{' '}
                    rendered from {isInlineTemplate && 'Inline Template'}
                    {!isInlineTemplate && !templateSourceHref && templateSource}
                    {!isInlineTemplate && templateSourceHref && (
                      <a
                        href={templateSourceHref}
                        className="vr-doc-utility-link"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {templateSource}
                      </a>
                    )}
                  </div>
                </div>
              )}
              <div className="vr-doc-utility-actions">
                {qrCodeUrl && (
                  <div className="vr-doc-utility-qr-wrapper" ref={qrWrapperRef}>
                    <button
                      type="button"
                      className="vr-doc-utility-btn"
                      aria-label="Show QR code"
                      aria-expanded={qrCodePopover}
                      onClick={() => setQrCodePopover(!qrCodePopover)}
                    >
                      <div className="vr-doc-utility-btn-boundary">
                        <QRCodeIcon />
                      </div>
                    </button>
                    {qrCodePopover && (
                      <div
                        className="vr-qr-popover"
                        role="tooltip"
                        aria-label="QR code"
                      >
                        <QRCodeSVG
                          value={qrCodeUrl}
                          level="H"
                          size={200}
                          bgColor="#FFFFFF"
                          fgColor="#000000"
                          imageSettings={{
                            src: '/icons/trustvc-logo.svg',
                            x: undefined,
                            y: undefined,
                            height: 24,
                            width: 58,
                            excavate: true,
                          }}
                        />
                      </div>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  className="vr-doc-utility-btn"
                  aria-label="Print document"
                  onClick={handlePrint}
                >
                  <div className="vr-doc-utility-btn-boundary">
                    <PrinterIcon />
                  </div>
                </button>
                {downloadHref && (
                  <a
                    download={fileName || 'document'}
                    href={downloadHref}
                    className="vr-doc-utility-btn"
                    aria-label="Download document"
                  >
                    <div className="vr-doc-utility-btn-boundary">
                      <DownloadIcon />
                    </div>
                  </a>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Loading spinner */}
        {!isRendererReady && selectedTemplate !== 'attachmentTab' && (
          <div className="vr-renderer-loading">
            <div className="flex flex-col items-center gap-2">
              <Spinner data-testid={'loader'} /> Loading document preview..
            </div>
          </div>
        )}

        {/* Renderer iframe */}
        <div
          id="tabpanel-renderer"
          role="tabpanel"
          aria-labelledby={
            selectedTemplate && selectedTemplate !== 'attachmentTab'
              ? `tab-${selectedTemplate}`
              : undefined
          }
          tabIndex={0}
          className="vr-renderer-frame"
          style={{
            display: selectedTemplate === 'attachmentTab' ? 'none' : undefined,
            opacity: isRendererReady ? 1 : 0,
            height: isRendererReady ? undefined : 0,
            overflow: isRendererReady ? undefined : 'hidden',
          }}
        >
          {isInlineTemplate ? (
            <InlineTemplateRenderer
              ref={inlineRef}
              rawDocument={rawDocument}
              onRendered={onInlineTemplateRendered}
              onFailure={onInlineTemplateFailure}
            />
          ) : (
            <FrameConnector
              style={{
                height: `${rendererHeight}px`,
                width: '100%',
                border: '0px',
              }}
              source={templateSource}
              dispatch={handleFrameDispatch}
              onConnected={onConnected}
              useFallbackRenderer={true}
            />
          )}
        </div>
      </div>
    </div>
  )
}

// ── Attachments sub-component ──

const SAFE_MIME_TYPES = new Set([
  'application/pdf',
  'application/json',
  'application/xml',
  'application/octet-stream',
  'image/png',
  'image/jpeg',
  'image/gif',
  'text/plain',
  'text/csv',
  'text/xml',
])

// Attachment bytes come from the (untrusted) document, so they are decoded into a Blob and
// served from an object URL rather than spliced into a `data:` URL string. Invalid base64
// yields no URL, which renders the download as unavailable.
const toDownloadBlob = (type: string, data: string): Blob | undefined => {
  if (!data) return undefined
  try {
    const binary = atob(data)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    const mimeType = SAFE_MIME_TYPES.has(type)
      ? type
      : 'application/octet-stream'
    return new Blob([bytes], { type: mimeType })
  } catch {
    return undefined
  }
}

const useAttachmentDownloadUrls = (
  attachments: DocumentAttachment[]
): (string | undefined)[] => {
  const urls = useMemo(
    () =>
      attachments.map(att => {
        const blob = toDownloadBlob(att.type, att.data)
        return blob ? URL.createObjectURL(blob) : undefined
      }),
    [attachments]
  )
  useEffect(
    () => () => {
      urls.forEach(url => url && URL.revokeObjectURL(url))
    },
    [urls]
  )
  return urls
}

const AttachmentsPane: React.FC<{ attachments: DocumentAttachment[] }> = ({
  attachments,
}) => {
  const downloadUrls = useAttachmentDownloadUrls(attachments)
  return (
    <div className="vr-attachments-pane">
      {attachments.map((att, idx) => {
        const href = downloadUrls[idx]
        return (
          <div
            key={`${idx}-${att.filename}-${att.type}`}
            className="vr-attachment-tile"
          >
            <div className="vr-attachment-icon">
              <FileIcon filename={att.filename} type={att.type} />
            </div>
            <div className="vr-attachment-info">
              <span className="vr-attachment-name">{att.filename}</span>
              <span className="vr-attachment-type">
                {att.type}
                {att.data ? ` · ${formatFileSize(att.data)}` : ''}
              </span>
            </div>
            {href ? (
              <a
                href={href}
                download={att.filename}
                className="vr-attachment-download"
                aria-label={`Download ${att.filename}`}
              >
                <DownloadIcon />
              </a>
            ) : (
              <span
                className="vr-attachment-download vr-attachment-download--disabled"
                aria-label={`Download unavailable for ${att.filename}`}
                aria-disabled="true"
              >
                <DownloadIcon />
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}

export default DocumentRenderer
