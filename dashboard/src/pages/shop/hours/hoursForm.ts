// The week as the form edits it. PUT /api/my-shop/opening-hours needs exactly one entry for each
// day 0-6 (0 = Monday), and an open day's closing time must be after its opening time
// (overnight hours are not supported by the backend).

import type { OpeningHoursDay } from '../../../api/types'
import { hhmm } from '../../../lib/format'

export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

export interface DayRow {
  day: number
  open: boolean
  from: string // "08:00"
  to: string
}

/** Days the shop has never set start as open 08:00-18:00, a common laundry day. */
const DEFAULT_ROW = { open: true, from: '08:00', to: '18:00' }

export function fromHours(hours: OpeningHoursDay[]): DayRow[] {
  return DAY_NAMES.map((_, day) => {
    const saved = hours.find((h) => h.day_of_week === day)
    if (!saved) return { day, ...DEFAULT_ROW }
    return {
      day,
      open: !saved.is_closed,
      from: hhmm(saved.open_time) || DEFAULT_ROW.from,
      to: hhmm(saved.close_time) || DEFAULT_ROW.to,
    }
  })
}

/** day number -> message, for days whose times don't make sense. */
export function validateHours(rows: DayRow[]): Record<number, string> {
  const errors: Record<number, string> = {}
  for (const row of rows) {
    if (!row.open) continue
    if (!row.from || !row.to) errors[row.day] = 'Enter both times.'
    else if (row.to <= row.from) errors[row.day] = 'Closing time must be after opening time.' // "HH:MM" sorts as text
  }
  return errors
}

export function toHours(rows: DayRow[]): OpeningHoursDay[] {
  return rows.map((row) =>
    row.open
      ? { day_of_week: row.day, is_closed: false, open_time: row.from, close_time: row.to }
      : { day_of_week: row.day, is_closed: true, open_time: null, close_time: null },
  )
}
