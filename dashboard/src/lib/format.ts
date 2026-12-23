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
