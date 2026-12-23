// The report period from the URL (?from=&to=, Cambodia days), the last 30 days when absent.
// Used by the shop's Reports page and the Super Admin dashboard.

import { useSearchParams } from 'react-router'
import type { DateRangeParams } from '../api/types'
import { defaultRange, rangeProblem } from './dateRange'
import { cambodiaToday } from './time'

export function useDateRangeParams() {
  const [search, setSearch] = useSearchParams()
  const today = cambodiaToday()
  const fallback = defaultRange(today)
  const from = search.get('from') ?? fallback.from
  const to = search.get('to') ?? fallback.to
  const problem = rangeProblem(from, to)
  return {
    today,
    from,
    to,
    /** what is wrong with the range in words, or null */
    problem,
    /** null while the range is invalid: don't fetch then */
    range: problem ? null : ({ from, to } satisfies DateRangeParams),
    choose: (next: Partial<DateRangeParams>) => setSearch({ from, to, ...next }),
  }
}
