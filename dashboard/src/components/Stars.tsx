// ★★★★☆ with a text equivalent for screen readers ("4 out of 5 stars").

import { formatRating } from '../lib/format'
import { cx } from './cx'

export function Stars({ rating, className }: { rating: number; className?: string }) {
  // Five grey stars with gold ones on top, cut to rating/5 of the width: 4.5 shows four and a half.
  const percent = (Math.min(Math.max(rating, 0), 5) / 5) * 100
  return (
    <span role="img" aria-label={`${formatRating(rating)} out of 5 stars`}
      className={cx('relative inline-block tracking-wider whitespace-nowrap', className)}>
      <span className="text-slate-300" aria-hidden>★★★★★</span>
      <span className="absolute inset-y-0 left-0 overflow-hidden text-amber-500" style={{ width: `${percent}%` }} aria-hidden>★★★★★</span>
    </span>
  )
}
