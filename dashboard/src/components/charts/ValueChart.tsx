// Money per day as a column chart (SVG, no chart library): the shop's paid revenue (FR-54) and the
// platform's order value (FR-55).
//
// - One series, one colour (brand-600, checked against the white card: contrast, lightness and
//   chroma all pass), so no legend: the card title says what is plotted.
// - Up to 62 days: one column per day. Longer ranges are grouped into weeks (Monday to Sunday) so
//   columns never shrink to hairlines.
// - Hover a column, or focus the chart and use ←/→, to read its value. Every value is also in the
//   table view ("Show as table"), so nothing depends on the hover.

import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { daysInclusive } from '../../lib/dateRange'
import { formatCents } from '../../lib/format'
import { formatDay } from '../../lib/time'
import { bucketLabel, bucketsOf, type Bucket, type ValuePoint } from './buckets'

/** 0, step, 2·step … covering max, with step = 1, 2 or 5 × 10ⁿ (in cents, at least $1). */
function ticksFor(maxCents: number): number[] {
  const raw = Math.max(maxCents / 4, 100)
  const pow = 10 ** Math.floor(Math.log10(raw))
  const f = raw / pow
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * pow
  const ticks = []
  for (let v = 0; v < maxCents + step; v += step) ticks.push(v)
  return ticks
}

// Geometry (px). The fixed height includes the x-axis band, so the card never scrolls.
const LEFT = 56
const RIGHT = 8
const TOP = 20 // room for the label on the highest column
const PLOT_H = 180
const AXIS_H = 24
const MAX_BAR = 24

export function ValueChart({ points, label, countNoun }: {
  points: ValuePoint[]
  /** what the amount is, e.g. "Paid revenue" */
  label: string
  /** what is counted, singular, e.g. "paid order" */
  countNoun: string
}) {
  const { buckets, weekly } = bucketsOf(points)
  const ordersText = (n: number) => `${n} ${countNoun}${n === 1 ? '' : 's'}`
  const countHeader = `${countNoun[0].toUpperCase()}${countNoun.slice(1)}s`
  const [ref, width] = useElementWidth<HTMLDivElement>()
  const [active, setActive] = useState<number | null>(null)
  const [showTable, setShowTable] = useState(false)
  const hintId = useId()
  const tableId = useId()

  const maxCents = Math.max(...buckets.map((b) => b.cents))
  const ticks = ticksFor(maxCents)
  const top = ticks.at(-1)!
  const plotW = Math.max(width - LEFT - RIGHT, 50)
  const band = plotW / buckets.length
  const barW = Math.max(Math.min(MAX_BAR, band - 2), 1) // at least the 2px surface gap between columns
  const x = (i: number) => LEFT + i * band + (band - barW) / 2
  const y = (cents: number) => TOP + PLOT_H - (cents / top) * PLOT_H
  const highest = buckets.findIndex((b) => b.cents === maxCents)
  // A handful of evenly spaced date labels, always including the first and the last column.
  const labelEvery = Math.max(1, Math.ceil(buckets.length / Math.max(2, Math.floor(plotW / 90))))
  const showLabel = (i: number) => i === 0 || i === buckets.length - 1 || (i % labelEvery === 0 && buckets.length - 1 - i >= labelEvery / 2)

  function onPointerMove(e: PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    const i = Math.floor((e.clientX - box.left - LEFT) / band) // the whole band is the hit target, not just the bar
    setActive(i >= 0 && i < buckets.length ? i : null)
  }

  function onKeyDown(e: KeyboardEvent) {
    const last = buckets.length - 1
    const moves: Record<string, number> = {
      ArrowLeft: Math.max(0, (active ?? last + 1) - 1),
      ArrowRight: Math.min(last, (active ?? -1) + 1),
      Home: 0,
      End: last,
    }
    if (e.key in moves) {
      e.preventDefault()
      setActive(moves[e.key])
    }
  }

  const current = active !== null ? buckets[active] : null
  const short = (b: Bucket) => daysInclusive(b.start, b.end) < 7
  const partial = weekly && (short(buckets[0]) || short(buckets.at(-1)!))

  return (
    <div>
      <div
        ref={ref}
        tabIndex={0}
        role="group"
        aria-label={`${label} per ${weekly ? 'week' : 'day'}`}
        aria-describedby={hintId}
        onKeyDown={onKeyDown}
        onFocus={() => setActive((a) => a ?? highest)}
        onBlur={() => setActive(null)}
        className="relative rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-600"
      >
        <p id={hintId} className="sr-only">Use the left and right arrow keys to read each {weekly ? 'week' : 'day'}.</p>
        <svg width={width} height={TOP + PLOT_H + AXIS_H} className="block touch-none" aria-hidden
          onPointerMove={onPointerMove} onPointerLeave={() => setActive(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={LEFT} x2={width - RIGHT} y1={y(t)} y2={y(t)} className={t === 0 ? 'stroke-slate-300' : 'stroke-slate-200'} strokeWidth={1} />
              <text x={LEFT - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-slate-500 text-xs tabular-nums">
                {formatCents(t, { whole: top >= 500 })}
              </text>
            </g>
          ))}
          {buckets.map((b, i) => (
            b.cents > 0 && (
              <path key={b.start} d={columnPath(x(i), y(b.cents), barW, y(0))}
                className={i === active ? 'fill-brand-700' : 'fill-brand-600'} />
            )
          ))}
          {/* One direct label: the highest column. The tooltip and the table carry the rest. */}
          {maxCents > 0 && active !== highest && (
            <text x={x(highest) + barW / 2} y={y(maxCents) - 6} textAnchor="middle" className="fill-slate-700 text-xs font-medium tabular-nums">
              {formatCents(maxCents)}
            </text>
          )}
          {buckets.map((b, i) => showLabel(i) && (
            <text key={b.start} x={LEFT + i * band + band / 2} y={TOP + PLOT_H + 16}
              textAnchor={i === 0 ? 'start' : i === buckets.length - 1 ? 'end' : 'middle'}
              className="fill-slate-500 text-xs">
              {shortDay(b.start)}
            </text>
          ))}
        </svg>

        {current && active !== null && (
          <div
            className="pointer-events-none absolute z-10 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs whitespace-nowrap shadow-md"
            // Beside the column, at the top of the plot: it never leaves the chart or covers the column.
            // Right of the column in the left half, left of it in the right half.
            style={
              x(active) + barW / 2 < width / 2
                ? { left: x(active) + barW + 8, top: TOP }
                : { left: x(active) - 8, top: TOP, transform: 'translate(-100%, 0)' }
            }
          >
            <p className="text-sm font-semibold text-slate-900 tabular-nums">{formatCents(current.cents)}</p>
            <p className="text-slate-600">{bucketLabel(current)}</p>
            <p className="text-slate-600">{ordersText(current.count)}</p>
          </div>
        )}
        <p className="sr-only" aria-live="polite">
          {current ? `${bucketLabel(current)}: ${formatCents(current.cents)}, ${ordersText(current.count)}` : ''}
        </p>
      </div>

      <div className="mt-3 flex items-center justify-between gap-4 text-xs text-slate-500">
        <span>
          {weekly ? 'Grouped by week (Monday to Sunday) because the range is longer than 62 days.' : 'One column per day.'}
          {partial && ' The first or last week has fewer days, so its column is shorter.'}
        </span>
        <button type="button" aria-expanded={showTable} aria-controls={tableId} onClick={() => setShowTable((s) => !s)}
          className="font-medium text-brand-700 hover:underline">
          {showTable ? 'Hide table' : 'Show as table'}
        </button>
      </div>
      {showTable && (
        <div id={tableId} className="mt-3 max-h-80 overflow-y-auto rounded-lg border border-slate-200">
          <table className="w-full text-sm">
            <caption className="sr-only">{label} per {weekly ? 'week' : 'day'}</caption>
            <thead className="sticky top-0 bg-slate-50">
              <tr className="text-left text-xs text-slate-500">
                <th scope="col" className="px-3 py-2 font-medium">{weekly ? 'Week' : 'Day'}</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">{countHeader}</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">{label}</th>
              </tr>
            </thead>
            <tbody>
              {buckets.map((b) => (
                <tr key={b.start} className="border-t border-slate-100">
                  <th scope="row" className="px-3 py-1.5 text-left font-normal">{bucketLabel(b)}</th>
                  <td className="px-3 py-1.5 text-right tabular-nums">{b.count}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{formatCents(b.cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/** A column with a 4px rounded top and a square foot on the baseline. */
function columnPath(left: number, top: number, w: number, base: number): string {
  const r = Math.min(4, w / 2, base - top)
  return `M${left},${base} V${top + r} Q${left},${top} ${left + r},${top} H${left + w - r} Q${left + w},${top} ${left + w},${top + r} V${base} Z`
}

/** "2026-12-23" -> "23 Dec" for the x axis. */
function shortDay(date: string): string {
  return formatDay(date).split(' ').slice(1).join(' ')
}

/** The element's width, updated when it resizes (640 where ResizeObserver doesn't exist, e.g. tests). */
function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(640)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return [ref, width] as const
}
