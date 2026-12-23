// Rules for the price approval threshold, the same as the backend's (schemas/settings.py):
// 0 to 100, at most one decimal place.

import { formatCents } from '../../../lib/format'

const PCT = /^\d{1,3}(\.\d)?$/

/** The problem with what was typed, or null when it can be saved. */
export function thresholdProblem(text: string): string | null {
  const value = text.trim()
  if (value === '') return 'Enter a percentage.'
  if (!PCT.test(value) || Number(value) > 100) return 'Enter a number from 0 to 100, with at most one decimal (for example 20 or 12.5).'
  return null
}

/** "20.0" -> "20", "12.5" -> "12.5": how the value is shown and edited. */
export function showPct(pct: string): string {
  return pct.includes('.') ? pct.replace(/\.?0+$/, '') : pct
}

/**
 * A worked example for one estimate: above which final price the customer must approve.
 * In whole cents, so 12.5 % of $10.00 is exactly $11.25.
 */
export function exampleText(pct: string, estimateCents = 1000): string {
  const estimate = formatCents(estimateCents)
  if (Number(pct) === 0) return `With 0 %, any final price above the estimate needs the customer’s approval: even ${estimate} → ${formatCents(estimateCents + 1)}.`
  const limit = formatCents(Math.round(estimateCents + (estimateCents * Number(pct)) / 100))
  return `With ${showPct(pct)} %, an order estimated at ${estimate} needs the customer’s approval when its final price is more than ${limit}. Up to ${limit}, washing starts straight away.`
}
