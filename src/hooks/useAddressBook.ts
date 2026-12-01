import { useState, useCallback, useEffect } from 'react'

// Ethereum address validation regex
const isValidEthereumAddress = (address: string): boolean => {
  return /^0x[a-fA-F0-9]{40}$/.test(address)
}

export interface AddressBookEntry {
  name: string
  address: string
  source: string
}

const ADDRESS_BOOK_KEY = 'ADDRESS_BOOK'
export interface ResolverEntry {
  name: string
  endpoint: string
  apiHeader: string
  apiKey: string
}

const getStoredAddressBook = (): AddressBookEntry[] => {
  try {
    const stored = localStorage.getItem(ADDRESS_BOOK_KEY)
    return stored ? JSON.parse(stored) : []
  } catch {
    return []
  }
}

const saveAddressBook = (entries: AddressBookEntry[]) => {
  localStorage.setItem(ADDRESS_BOOK_KEY, JSON.stringify(entries))
}

export const useAddressBook = () => {
  const [addressBook, setAddressBook] = useState<AddressBookEntry[]>([])

  useEffect(() => {
    setAddressBook(getStoredAddressBook())
  }, [])

  const addEntry = useCallback((entry: AddressBookEntry): boolean => {
    // Read fresh from localStorage to avoid stale state
    const current = getStoredAddressBook()
    const exists = current.some(
      e =>
        e.address.toLowerCase() === entry.address.toLowerCase() &&
        e.source === entry.source
    )
    if (exists) return false
    const updated = [...current, entry]
    saveAddressBook(updated)
    setAddressBook(updated)
    return true
  }, [])

  const addEntries = useCallback(
    (entries: AddressBookEntry[]): { success: number; failed: number } => {
      // Read fresh from localStorage to avoid stale state
      const current = getStoredAddressBook()
      const newEntries = entries.filter(
        entry =>
          !current.some(
            e =>
              e.address.toLowerCase() === entry.address.toLowerCase() &&
              e.source === entry.source
          )
      )
      const failed = entries.length - newEntries.length
      if (newEntries.length > 0) {
        const updated = [...current, ...newEntries]
        saveAddressBook(updated)
        setAddressBook(updated)
      }
      return { success: newEntries.length, failed }
    },
    []
  )

  const removeEntry = useCallback(
    (address: string) => {
      const updated = addressBook.filter(
        e => e.address.toLowerCase() !== address.toLowerCase()
      )
      setAddressBook(updated)
      saveAddressBook(updated)
    },
    [addressBook]
  )

  const importFromCsv = useCallback(
    async (file: File): Promise<{ success: number; failed: number }> => {
      let text: string
      try {
        text = await file.text()
      } catch {
        throw new Error('Failed to read file')
      }

      // Handle both LF and CRLF line endings
      const lines = text.split(/\r?\n/).filter(line => line.trim())

      if (lines.length < 2) {
        throw new Error('CSV file is empty or has no data rows')
      }

      const header = lines[0].toLowerCase().trim()
      if (!header.includes('name') || !header.includes('address')) {
        throw new Error(
          'Invalid CSV format. Header must contain "Name" and "Address" columns.'
        )
      }

      try {
        const headers = lines[0].split(',').map(h => h.trim().toLowerCase())
        const nameIdx = headers.indexOf('name')
        const addressIdx = headers.indexOf('address')

        let success = 0
        let failed = 0
        // Read fresh from localStorage to avoid stale state
        const newEntries: AddressBookEntry[] = [...getStoredAddressBook()]

        for (let i = 1; i < lines.length; i++) {
          const values = lines[i].split(',').map(v => v.trim())
          const name = values[nameIdx]
          const address = values[addressIdx]

          // Validate that address is a valid Ethereum address
          if (name && address && isValidEthereumAddress(address)) {
            const exists = newEntries.some(
              e =>
                e.address.toLowerCase() === address.toLowerCase() &&
                e.source === 'Local'
            )
            if (!exists) {
              newEntries.push({ name, address, source: 'Local' })
              success++
            } else {
              failed++
            }
          } else {
            failed++
          }
        }

        setAddressBook(newEntries)
        saveAddressBook(newEntries)
        return { success, failed }
      } catch {
        throw new Error('Failed to parse CSV file')
      }
    },
    []
  )

  const downloadTemplate = useCallback(() => {
    const csvContent = 'Name,Address\n'
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'address-book-template.csv'
    link.click()
    // Defer revoke to allow browser to read the blob
    setTimeout(() => {
      URL.revokeObjectURL(url)
    }, 100)
  }, [])

  // Returns a Promise so callers can treat it like a remote resolver; the lookup
  // itself is local and synchronous. Any failure (e.g. a malformed stored entry)
  // must reject rather than throw, so callers' .catch() handlers still see it.
  const resolveAddress = useCallback(
    (address: string): Promise<{ name: string; source: string } | null> => {
      try {
        // Get selected source from settings dropdown
        const selectedSource =
          localStorage.getItem('ADDRESS_BOOK_SOURCE') || 'local'
        const sourceName = selectedSource === 'local' ? 'Local' : selectedSource

        // Only check entries matching the selected source
        const match = addressBook.find(
          e =>
            e.address.toLowerCase() === address.toLowerCase() &&
            e.source === sourceName
        )
        return Promise.resolve(
          match ? { name: match.name, source: match.source } : null
        )
      } catch (error) {
        return Promise.reject(
          error instanceof Error ? error : new Error(String(error))
        )
      }
    },
    [addressBook]
  )

  return {
    addressBook,
    addEntry,
    addEntries,
    removeEntry,
    importFromCsv,
    downloadTemplate,
    resolveAddress,
  }
}
