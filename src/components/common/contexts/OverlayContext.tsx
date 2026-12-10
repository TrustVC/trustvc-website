import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  ReactNode,
} from 'react'

interface OverlayContextType {
  overlayContent: ReactNode | null
  isOverlayVisible: boolean
  showOverlay: (content: ReactNode) => void
  closeOverlay: () => void
  setOverlayVisible: (visible: boolean) => void
}

export const OverlayContext = createContext<OverlayContextType | undefined>(
  undefined
)

export const useOverlayContext = (): OverlayContextType => {
  const context = useContext(OverlayContext)
  if (!context) {
    throw new Error('useOverlayContext must be used within an OverlayProvider')
  }
  return context
}

interface OverlayProviderProps {
  children: ReactNode
}

export const OverlayProvider: React.FC<OverlayProviderProps> = ({
  children,
}) => {
  const [overlayContent, setOverlayContent] = useState<ReactNode | null>(null)
  const [isOverlayVisible, setOverlayVisible] = useState(false)

  const showOverlay = useCallback((content: ReactNode) => {
    setOverlayContent(content)
    setOverlayVisible(true)
  }, [])

  const closeOverlay = useCallback(() => {
    setOverlayVisible(false)
    setOverlayContent(null)
  }, [])

  const value = useMemo(
    () => ({
      overlayContent,
      isOverlayVisible,
      showOverlay,
      closeOverlay,
      setOverlayVisible,
    }),
    [overlayContent, isOverlayVisible, showOverlay, closeOverlay]
  )

  return (
    <OverlayContext.Provider value={value}>
      {children}
      {isOverlayVisible && overlayContent && (
        <div className="overlay-container">{overlayContent}</div>
      )}
    </OverlayContext.Provider>
  )
}
