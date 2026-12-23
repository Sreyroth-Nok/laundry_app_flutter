// Cambodia time (UTC+7, no daylight saving) for orders and slots.
//
// The API sends datetimes as "2026-12-23T09:00:00+07:00". We show the date and time that are written
// in the string, and build new ones with an explicit "+07:00". We never let the browser convert to its
// own time zone, so a shop owner whose laptop is set to another zone still sees shop time.

export const CAMBODIA_TZ = 'Asia/Phnom_Penh'
export const CAMBODIA_OFFSET = '+07:00'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "2026-12-23T09:05:00+07:00" -> { date: "2026-12-23", time: "09:05" } */
export function splitIso(iso: string): { date: string; time: string } {
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) }
}

/** "2026-12-23" -> "Wed 23 Dec" (the weekday is computed from the date itself, not a time zone). */
export function formatDay(date: string, { year = false } = {}): string {
  const [y, m, d] = date.split('-').map(Number)
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
  return `${weekday} ${d} ${MONTHS[m - 1]}${year ? ` ${y}` : ''}`
}

/** "Wed 23 Dec, 09:05" */
export function formatDateTime(iso: string): string {
  const { date, time } = splitIso(iso)
  return `${formatDay(date)}, ${time}`
}

/** "Wed 23 Dec, 09:00–11:00" (the end's date is shown too if it differs). */
export function formatSlot(start: string, end: string): string {
  const a = splitIso(start)
  const b = splitIso(end)
  return a.date === b.date ? `${formatDay(a.date)}, ${a.time}–${b.time}` : `${formatDateTime(start)} – ${formatDateTime(end)}`
}

/** Today's date in Cambodia, "YYYY-MM-DD", whatever the browser's time zone. */
export function cambodiaToday(now: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone: CAMBODIA_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

/** "2026-12-23" + "09:00" -> "2026-12-23T09:00:00+07:00" */
export function cambodiaIso(date: string, time: string): string {
  return `${date}T${time}:00${CAMBODIA_OFFSET}`
}

/** "2026-12-23" + n days */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

/** Minutes between two "HH:MM" times on the same day. */
export function minutesBetween(from: string, to: string): number {
  const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
  return toMinutes(to) - toMinutes(from)
}
