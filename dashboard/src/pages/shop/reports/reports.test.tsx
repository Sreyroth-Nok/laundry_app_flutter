import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { OrderStatus, ShopReport } from '../../../api/types'
import { formatCents, toCents } from '../../../lib/format'
import { addDays } from '../../../lib/time'
import { STATUS_ORDER } from '../orders/orderStatus'
import { makeUser, tokens, type FakeRequest } from '../../../test/fakeBackend'
import { fakeShopBackend } from '../../../test/fakeShopBackend'
import { renderApp } from '../../../test/renderApp'
import { bucketsOf } from '../../../components/charts/buckets'
import { daysInclusive, PRESETS, rangeProblem, weekStart } from '../../../lib/dateRange'

// "Now" is Wed 23 Dec 2026, 12:00 in Cambodia (05:00 UTC). Only Date is faked; timers stay real.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T05:00:00Z') })
})
afterEach(() => {
  vi.useRealTimers()
})

/** A report like the backend's for any range: every day present, the given days with cash. */
function reportFor(from: string, to: string, cash: Record<string, [orders: number, amount: string]> = {}, byStatus: Partial<Record<OrderStatus, number>> = {}): ShopReport {
  const days = []
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const [orders, amount] = cash[d] ?? [0, '0.00']
    days.push({ date: d, paid_orders: orders, revenue: amount })
  }
  const counts = Object.fromEntries(STATUS_ORDER.map((s) => [s, byStatus[s] ?? 0])) as Record<OrderStatus, number>
  const paid = days.reduce((sum, d) => sum + toCents(d.revenue), 0)
  return {
    date_from: from,
    date_to: to,
    orders_total: Object.values(counts).reduce((a, b) => a + b, 0),
    orders_by_status: counts,
    paid_revenue: (paid / 100).toFixed(2),
    completed_orders: 3,
    kg_processed: '9.50',
    revenue_per_day: days,
  }
}

const CASH = { '2026-12-20': [1, '5.00'], '2026-12-22': [2, '7.50'] } as Record<string, [number, string]>
const STATUSES = { COMPLETED: 3, PENDING: 1, CANCELLED: 1 }

function setup(path = '/shop/reports', role: 'SHOP_OWNER' | 'SHOP_STAFF' = 'SHOP_OWNER') {
  const backend = fakeShopBackend({}, {
    'POST /api/auth/refresh': () => ({ status: 200, body: tokens(makeUser(role)) }),
    'GET /api/my-shop/reports': (req: FakeRequest) => {
      const params = new URLSearchParams(req.search)
      return { status: 200, body: reportFor(params.get('from')!, params.get('to')!, CASH, STATUSES) }
    },
  })
  return { backend, ...renderApp(path) }
}

const reportCalls = (backend: ReturnType<typeof setup>['backend']) =>
  backend.callsTo('GET /api/my-shop/reports').map((c) => c.search)

describe('shop report (FR-54)', () => {
  it('opens on the last 30 days and shows the totals', async () => {
    const { backend } = setup()

    expect(await screen.findByText('Tue 24 Nov 2026 – Wed 23 Dec 2026 (30 days)')).toBeInTheDocument()
    expect(reportCalls(backend)).toEqual(['?from=2026-11-24&to=2026-12-23'])
    expect(screen.getByRole('button', { name: 'Last 30 days' })).toHaveAttribute('aria-pressed', 'true')

    const tile = (label: string) => screen.getByText(label).closest('div')!
    expect(tile('Paid revenue')).toHaveTextContent('$12.50')
    expect(tile('Orders booked')).toHaveTextContent('5')
    expect(tile('Completed orders')).toHaveTextContent('3')
    expect(tile('Kilograms processed')).toHaveTextContent('9.5 kg')
  })

  it('orders by status: only the statuses that have orders, each with its count', async () => {
    setup()
    const card = (await screen.findByRole('heading', { name: 'Orders by status' })).closest('section')!
    const rows = within(card).getAllByRole('row').slice(1) // skip the (hidden) header row
    expect(rows.map((r) => r.textContent)).toEqual(['New1', 'Completed3', 'Cancelled1'])
  })

  it('revenue per day: the highest day is labelled, every day is in the table view', async () => {
    const { user } = setup()
    const card = (await screen.findByRole('heading', { name: 'Paid revenue per day' })).closest('section')!
    expect(within(card).getByRole('group', { name: 'Paid revenue per day' })).toBeInTheDocument()
    expect(within(card).getByText('$7.50')).toBeInTheDocument() // the direct label on the highest column

    await user.click(within(card).getByRole('button', { name: 'Show as table' }))

    const table = within(card).getByRole('table', { name: 'Paid revenue per day' })
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(30)
    expect(within(table).getByRole('row', { name: 'Tue 22 Dec 2 $7.50' })).toBeInTheDocument()
    expect(within(table).getByRole('row', { name: 'Sun 20 Dec 1 $5.00' })).toBeInTheDocument()
  })

  it('the chart can be read with the keyboard', async () => {
    const { user } = setup()
    const chart = await screen.findByRole('group', { name: 'Paid revenue per day' })

    chart.focus() // starts on the highest day
    await waitFor(() => expect(screen.getByText('Tue 22 Dec: $7.50, 2 paid orders')).toBeInTheDocument())
    await user.keyboard('{ArrowRight}')
    expect(screen.getByText('Wed 23 Dec: $0.00, 0 paid orders')).toBeInTheDocument()
    await user.keyboard('{Home}')
    expect(screen.getByText('Tue 24 Nov: $0.00, 0 paid orders')).toBeInTheDocument()
  })

  it('a preset changes the range for everything on the page, and the URL', async () => {
    const { user, backend, router } = setup()
    await screen.findByText(/30 days/)

    await user.click(screen.getByRole('button', { name: 'Last 7 days' }))

    expect(await screen.findByText('Thu 17 Dec 2026 – Wed 23 Dec 2026 (7 days)')).toBeInTheDocument()
    expect(reportCalls(backend).at(-1)).toBe('?from=2026-12-17&to=2026-12-23')
    expect(router.state.location.search).toBe('?from=2026-12-17&to=2026-12-23')
    expect(screen.getByRole('button', { name: 'Last 7 days' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('more than 62 days are grouped by week', async () => {
    setup('/shop/reports?from=2026-09-25&to=2026-12-23')
    const card = (await screen.findByRole('heading', { name: 'Paid revenue per week' })).closest('section')!
    expect(within(card).getByText(/Grouped by week/)).toHaveTextContent('The first or last week has fewer days')
    fireEvent.click(within(card).getByRole('button', { name: 'Show as table' }))
    expect(within(card).getByRole('row', { name: 'Mon 21 Dec – Wed 23 Dec 2 $7.50' })).toBeInTheDocument()
    expect(within(card).getByRole('row', { name: 'Mon 14 Dec – Sun 20 Dec 1 $5.00' })).toBeInTheDocument()
  })

  it('a range the backend would refuse is explained, and not sent', async () => {
    const { backend } = setup('/shop/reports?from=2026-12-23&to=2026-12-01')
    expect(await screen.findByText('The start date must be on or before the end date.')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2025-01-01' } })
    expect(await screen.findByText('A report can cover at most 366 days.')).toBeInTheDocument()
    expect(reportCalls(backend)).toEqual([])
  })

  it('quiet period: says so instead of drawing empty charts', async () => {
    setup('/shop/reports?from=2026-12-01&to=2026-12-05')
    expect(await screen.findByText('No cash was collected in this period.')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: /Paid revenue/ })).not.toBeInTheDocument()
  })

  it('staff cannot open reports', async () => {
    const { backend } = setup('/shop/reports', 'SHOP_STAFF')
    expect(await screen.findByRole('heading', { name: 'You don’t have access to this page' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Reports' })).not.toBeInTheDocument()
    expect(reportCalls(backend)).toEqual([])
  })
})

describe('report ranges and buckets', () => {
  it('presets are computed from today in Cambodia', () => {
    const range = (id: string, today: string) => PRESETS.find((p) => p.id === id)!.range(today)
    expect(range('month', '2026-12-23')).toEqual({ from: '2026-12-01', to: '2026-12-23' })
    expect(range('last-month', '2026-01-15')).toEqual({ from: '2025-12-01', to: '2025-12-31' })
    expect(range('last-month', '2026-03-31')).toEqual({ from: '2026-02-01', to: '2026-02-28' })
    expect(range('90d', '2026-12-23')).toEqual({ from: '2026-09-25', to: '2026-12-23' })
  })

  it('counts days with both ends included; 366 is the most', () => {
    expect(daysInclusive('2026-12-23', '2026-12-23')).toBe(1)
    expect(daysInclusive('2024-01-01', '2024-12-31')).toBe(366)
    expect(rangeProblem('2024-01-01', '2024-12-31')).toBeNull()
    expect(rangeProblem('2024-01-01', '2025-01-01')).toBe('A report can cover at most 366 days.')
    expect(rangeProblem('', '2025-01-01')).toBe('Choose both dates.')
  })

  it('weeks start on Monday', () => {
    expect(weekStart('2026-12-23')).toBe('2026-12-21') // Wednesday
    expect(weekStart('2026-12-21')).toBe('2026-12-21') // Monday
    expect(weekStart('2026-12-27')).toBe('2026-12-21') // Sunday
  })

  it('groups days into weeks and adds up cents exactly', () => {
    const days = reportFor('2026-09-25', '2026-12-23', { '2026-12-21': [1, '0.10'], '2026-12-22': [1, '0.20'] }).revenue_per_day
    const { buckets, weekly } = bucketsOf(days.map((d) => ({ date: d.date, count: d.paid_orders, amount: d.revenue })))
    expect(weekly).toBe(true)
    expect(buckets[0]).toMatchObject({ start: '2026-09-25', end: '2026-09-27' }) // a partial first week (Fri-Sun)
    expect(buckets.at(-1)).toMatchObject({ start: '2026-12-21', end: '2026-12-23', count: 2, cents: 30 })
    expect(formatCents(30)).toBe('$0.30') // 0.1 + 0.2, no floating-point 0.30000000000000004
    expect(buckets.reduce((n, b) => n + daysInclusive(b.start, b.end), 0)).toBe(90)
  })
})
