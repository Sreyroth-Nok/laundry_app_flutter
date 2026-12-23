// Money per day (a count and an amount for each day), grouped by week when the range is long
// (see ValueChart).

import { weekStart } from '../../lib/dateRange'
import { toCents } from '../../lib/format'
import { formatDay } from '../../lib/time'

/** One day of a report: e.g. paid orders + revenue (shop), or orders + order value (platform). */
export interface ValuePoint {
  date: string
  count: number
  /** money as the API sends it, e.g. "12.50" */
  amount: string
}

export const DAILY_LIMIT = 62

export interface Bucket {
  start: string
  end: string
  count: number
  cents: number
}

/** Days as they come, or grouped by week when there are more than DAILY_LIMIT of them. */
export function bucketsOf(days: ValuePoint[]): { buckets: Bucket[]; weekly: boolean } {
  const daily = days.map((d) => ({ start: d.date, end: d.date, count: d.count, cents: toCents(d.amount) }))
  if (daily.length <= DAILY_LIMIT) return { buckets: daily, weekly: false }
  const weeks: Bucket[] = []
  for (const day of daily) {
    const last = weeks.at(-1)
    if (last && weekStart(day.start) === weekStart(last.start)) {
      last.end = day.start
      last.count += day.count
      last.cents += day.cents
    } else {
      weeks.push({ ...day })
    }
  }
  return { buckets: weeks, weekly: true }
}

export function bucketLabel(b: Bucket): string {
  return b.start === b.end ? formatDay(b.start) : `${formatDay(b.start)} – ${formatDay(b.end)}`
}
