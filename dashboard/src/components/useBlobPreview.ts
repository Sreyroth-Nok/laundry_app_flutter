// Show a private file (the business document) that needs the login token: download it as a Blob,
// show it through an object URL, and release that URL again when leaving the page.

import { useEffect, useRef, useState } from 'react'
import { errorMessage } from '../api/formErrors'

export function useBlobPreview(load: () => Promise<Blob>) {
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const current = useRef<string | null>(null)

  useEffect(() => () => {
    if (current.current) URL.revokeObjectURL(current.current)
  }, [])

  async function show() {
    setLoading(true)
    setError(null)
    try {
      const blob = await load()
      if (current.current) URL.revokeObjectURL(current.current)
      current.current = URL.createObjectURL(blob)
      setUrl(current.current)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  /** Stop showing it (e.g. a new file is being chosen). */
  function hide() {
    if (current.current) URL.revokeObjectURL(current.current)
    current.current = null
    setUrl(null)
  }

  return { url, error, loading, show, hide }
}
