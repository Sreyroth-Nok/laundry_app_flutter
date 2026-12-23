// Every screen names itself in the browser tab (WCAG 2.4.2), e.g. "(2) Orders · WashMate".
// The number in front is what needs acting on (new orders, or shops waiting for approval).

import { useEffect } from 'react'

export function documentTitle(page: string | null, count = 0): string {
  return `${count > 0 ? `(${count}) ` : ''}${page ? `${page} · WashMate` : 'WashMate Dashboard'}`
}

export function useDocumentTitle(page: string | null, count = 0) {
  useEffect(() => {
    document.title = documentTitle(page, count)
  }, [page, count])
}
