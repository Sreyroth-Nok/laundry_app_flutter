// Reading and writing list parameters (filters, page) in the URL.

import { useSearchParams } from 'react-router'

/** Read ?page= from the URL: a whole number from 1, anything else is page 1. */
export function pageFrom(search: URLSearchParams): number {
  const page = Number(search.get('page') ?? '1')
  return Number.isInteger(page) && page > 0 ? page : 1
}

/**
 * List filters kept in the URL. `set` changes some of them; any change other than the page itself
 * goes back to page 1 (page 3 of the old filter may not exist in the new one).
 */
export function useFilterParams() {
  const [search, setSearch] = useSearchParams()
  function set(changes: Record<string, string | number | undefined>) {
    const next = new URLSearchParams(search)
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined || value === '') next.delete(key)
      else next.set(key, String(value))
    }
    if (!('page' in changes)) next.delete('page')
    if (next.get('page') === '1') next.delete('page')
    setSearch(next)
  }
  return { search, set, page: pageFrom(search), clear: () => setSearch(new URLSearchParams()) }
}

/** ?shop_id=12 -> 12, anything else -> undefined */
export function idFrom(search: URLSearchParams, key: string): number | undefined {
  const value = Number(search.get(key))
  return Number.isInteger(value) && value > 0 ? value : undefined
}
