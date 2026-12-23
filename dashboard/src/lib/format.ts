// Display helpers. The API sends money and kg as strings ("1.50") and datetimes in Cambodia time
// with the offset; we show them as they are, without going through floating point or the
// browser's own time zone.

/** "1.5" -> "$1.50" (USD, PRD 5.2). */
export function formatMoney(amount: string): string {
  const [whole, fraction = ''] = amount.split('.')
  return `$${whole}.${fraction.padEnd(2, '0').slice(0, 2)}`
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "2026-12-23T09:05:00+07:00" -> "23 Dec 2026". Uses the date written in the string. */
export function formatDate(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number)
  return `${day} ${MONTHS[month - 1]} ${year}`
}

/** "08:00:00" -> "08:00" */
export function hhmm(time: string | null): string {
  return time ? time.slice(0, 5) : ''
}

/** Remove trailing zeros for editing: "5.00" -> "5", "1.50" -> "1.5". */
export function trimDecimal(value: string): string {
  return value.includes('.') ? value.replace(/\.?0+$/, '') : value
}

/** "12.30" -> 1230. Report totals are added up in whole cents, so no floating-point drift. */
export function toCents(amount: string): number {
  const [whole, fraction = ''] = amount.split('.')
  const sign = whole.startsWith('-') ? -1 : 1
  return sign * (Math.abs(Number(whole)) * 100 + Number(fraction.padEnd(2, '0').slice(0, 2)))
}

const USD = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
const USD_WHOLE = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })

/** 123456 -> "$1,234.56"; with { whole: true } (axis ticks) -> "$1,235". */
export function formatCents(cents: number, { whole = false } = {}): string {
  return (whole ? USD_WHOLE : USD).format(cents / 100)
}

/** 4.5 -> "4.5", 4 -> "4", "4.50" -> "4.5" (one decimal at most). */
export function formatRating(rating: number | string): string {
  return String(Math.round(Number(rating) * 10) / 10)
}
