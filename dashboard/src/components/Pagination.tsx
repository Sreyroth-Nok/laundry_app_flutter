// "Previous · Page 2 of 5 · 93 orders · Next", for any Page {items,total,page,page_size} list.
// Shows nothing when everything fits on one page.

import { Button } from './ui'

export function Pagination({ page, pageSize, total, noun, onPage }: {
  page: number
  pageSize: number
  total: number
  /** plural, e.g. "orders" */
  noun: string
  onPage: (page: number) => void
}) {
  if (total <= pageSize) return null
  const pages = Math.ceil(total / pageSize)
  return (
    <nav aria-label="Pages" className="mt-4 flex items-center justify-between text-sm">
      <Button variant="secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</Button>
      <span className="text-slate-600">Page {page} of {pages} · {total} {noun}</span>
      <Button variant="secondary" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</Button>
    </nav>
  )
}
