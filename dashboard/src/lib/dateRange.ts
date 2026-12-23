// Date ranges for the report, as Cambodia calendar days "YYYY-MM-DD" (both ends included).
// Presets are computed from "today in Cambodia", never from the browser's time zone.

import type { DateRangeParams } from '../api/types'
import { addDays, formatDay } from './time'

/** The backend refuses longer ranges (report_service.MAX_DAYS). */
export const MAX_REPORT_DAYS = 366

export interface Preset {
  id: string
  label: string
  range: (today: string) => DateRangeParams
}

const firstOfMonth = (date: string) => `${date.slice(0, 7)}-01`

export const PRESETS: readonly Preset[] = [
  { id: '7d', label: 'Last 7 days', range: (today) => ({ from: addDays(today, -6), to: today }) },
  { id: '30d', label: 'Last 30 days', range: (today) => ({ from: addDays(today, -29), to: today }) },
  { id: '90d', label: 'Last 90 days', range: (today) => ({ from: addDays(today, -89), to: today }) },
  { id: 'month', label: 'This month', range: (today) => ({ from: firstOfMonth(today), to: today }) },
  {
    id: 'last-month',
    label: 'Last month',
    range: (today) => {
      const lastDay = addDays(firstOfMonth(today), -1)
      return { from: firstOfMonth(lastDay), to: lastDay }
    },
  },
]

/** The range shown when the URL has none: the last 30 days, like the backend's default. */
export const defaultRange = (today: string) => PRESETS[1].range(today)

const toUtc = (date: string) => {
  const [y, m, d] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

/** Number of days from `from` to `to`, both included. */
export function daysInclusive(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / 86_400_000) + 1
}

const DATE = /^\d{4}-\d{2}-\d{2}$/

/** What is wrong with this range, in words, or null if the backend will accept it. */
export function rangeProblem(from: string, to: string): string | null {
  if (!DATE.test(from) || !DATE.test(to)) return 'Choose both dates.'
  if (from > to) return 'The start date must be on or before the end date.'
  if (daysInclusive(from, to) > MAX_REPORT_DAYS) return `A report can cover at most ${MAX_REPORT_DAYS} days.`
  return null
}

/** Monday on or before this day (weeks start on Monday). */
export function weekStart(date: string): string {
  const weekday = new Date(toUtc(date)).getUTCDay() // 0 = Sunday
  return addDays(date, -((weekday + 6) % 7))
}

/** "Tue 24 Nov 2026 – Wed 23 Dec 2026 (30 days)" */
export function periodText(from: string, to: string): string {
  const days = daysInclusive(from, to)
  return `${formatDay(from, { year: true })} – ${formatDay(to, { year: true })} (${days} ${days === 1 ? 'day' : 'days'})`
}
