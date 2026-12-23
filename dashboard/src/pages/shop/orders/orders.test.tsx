import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Order, OrderStatus } from '../../../api/types'
import { apiError } from '../../../test/fakeBackend'
import { fakeOrderBackend, makeOrder } from '../../../test/fakeOrderBackend'
import { renderApp } from '../../../test/renderApp'
import { addDays, cambodiaIso, cambodiaToday, formatSlot } from '../../../lib/time'
import { shopActionsFor } from './orderStatus'

afterEach(() => {
  vi.useRealTimers()
})

const panel = () => screen.getByRole('heading', { name: 'What to do now' }).closest('section')!
const card = (title: string) => screen.getByRole('heading', { name: title }).closest('section')!

async function openOrder(order: Order, extra: Order[] = []) {
  const backend = fakeOrderBackend([order, ...extra])
  const view = renderApp(`/shop/orders/${order.id}`)
  await screen.findByRole('heading', { name: `Order ${order.order_number}` })
  return { backend, ...view }
}

const statusCalls = (backend: ReturnType<typeof fakeOrderBackend>, id = 1) =>
  backend.callsTo(`PATCH /api/orders/${id}/status`).map((c) => c.body)

describe('which actions each status offers (PRD 6.2)', () => {
  const cases: Array<[OrderStatus, Partial<Order>, string[]]> = [
    ['PENDING', {}, ['confirm', 'reject']],
    ['CONFIRMED', {}, ['pickUp']],
    ['CANCELLATION_REQUESTED', {}, ['decideCancellation']],
    ['PICKED_UP', {}, ['recordWeight']],
    ['PRICE_APPROVAL_PENDING', {}, ['recordPriceDecision', 'recordWeight']],
    ['PROCESSING', {}, ['setDeliverySlot', 'ready']],
    ['READY_FOR_DELIVERY', {}, ['outForDelivery', 'setDeliverySlot']],
    ['OUT_FOR_DELIVERY', {}, ['delivered', 'markPaid']],
    ['DELIVERED', {}, ['markPaid']],
    ['COMPLETED', {}, []],
    ['REJECTED', {}, []],
    ['CANCELLED', { payment: { id: 1, method: 'COD', status: 'CANCELLED', amount: '0.00', paid_at: null } }, []],
    // declined price increase: the delivery fee is still owed
    ['CANCELLED', { payment: { id: 1, method: 'COD', status: 'PENDING', amount: '1.00', paid_at: null } }, ['markPaid']],
    ['DELIVERED', { payment: { id: 1, method: 'COD', status: 'PAID', amount: '5.00', paid_at: null } }, []],
  ]
  it.each(cases)('%s %o -> %o', (status, extra, expected) => {
    expect(shopActionsFor(makeOrder({ status, ...extra }))).toEqual(expected)
  })
})

describe('Cambodia time helpers', () => {
  it('shows the time written in the API string, whatever the browser zone', () => {
    expect(formatSlot('2026-12-24T09:00:00+07:00', '2026-12-24T11:00:00+07:00')).toBe('Thu 24 Dec, 09:00–11:00')
  })
  it('today is the Cambodian date even when it is still yesterday in UTC', () => {
    // 2026-12-23 18:30 UTC = 2026-12-24 01:30 in Phnom Penh
    expect(cambodiaToday(new Date('2026-12-23T18:30:00Z'))).toBe('2026-12-24')
    expect(cambodiaIso('2026-12-24', '14:00')).toBe('2026-12-24T14:00:00+07:00')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })
})

describe('orders list', () => {
  it('lists orders with status, pickup slot and the estimate until weighed', async () => {
    fakeOrderBackend([
      makeOrder({ id: 1 }),
      makeOrder({ id: 2, status: 'PROCESSING', customer: { id: 2, name: 'Bopha', phone: '+85510111222' }, final: makeOrder().estimate, actual_weight: '4.00' }),
    ])
    renderApp('/shop/orders')

    const rows = await screen.findAllByRole('row')
    expect(rows).toHaveLength(3) // header + 2
    expect(within(rows[1]).getByText('WM-2612-0001')).toBeInTheDocument()
    expect(within(rows[1]).getByText('New')).toBeInTheDocument()
    expect(within(rows[1]).getByText('~$5.00')).toBeInTheDocument() // estimate
    expect(within(rows[1]).getByText('Thu 24 Dec, 09:00–11:00')).toBeInTheDocument()
    expect(within(rows[2]).getByText('Processing')).toBeInTheDocument()
    expect(within(rows[2]).getByText('$5.00')).toBeInTheDocument() // final
  })

  it('filters go into the URL and the API request', async () => {
    const backend = fakeOrderBackend([makeOrder({ id: 1 }), makeOrder({ id: 2, status: 'CONFIRMED' })])
    const { user, router } = renderApp('/shop/orders')
    await screen.findByText('WM-2612-0002')

    await user.click(screen.getByRole('button', { name: /^New/ }))
    await waitFor(() => expect(screen.queryByText('WM-2612-0002')).not.toBeInTheDocument())
    expect(router.state.location.search).toBe('?status=PENDING')

    fireEvent.change(screen.getByLabelText('Booked from'), { target: { value: '2026-12-01' } })
    await waitFor(() => expect(router.state.location.search).toBe('?status=PENDING&from=2026-12-01'))
    const last = backend.callsTo('GET /api/my-shop/orders').at(-1)!
    expect(last.search).toContain('status=PENDING')
    expect(last.search).toContain('from=2026-12-01')
  })

  it('pages through long lists', async () => {
    const many = Array.from({ length: 25 }, (_, i) => makeOrder({ id: i + 1 }))
    const backend = fakeOrderBackend(many)
    const { user, router } = renderApp('/shop/orders')

    expect(await screen.findByText('Page 1 of 2 · 25 orders')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next' }))

    expect(await screen.findByText('Page 2 of 2 · 25 orders')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?page=2')
    expect(backend.callsTo('GET /api/my-shop/orders').at(-1)!.search).toContain('page=2')
  })

  it('clicking a row opens the order', async () => {
    fakeOrderBackend([makeOrder()])
    const { user, router } = renderApp('/shop/orders')

    await user.click(await screen.findByText('Dara'))
    expect(router.state.location.pathname).toBe('/shop/orders/1')
  })
})

describe('new-order badge (FR-30)', () => {
  it('counts new orders + cancellation requests on the menu and the tab title', async () => {
    fakeOrderBackend([makeOrder({ id: 1 }), makeOrder({ id: 2, status: 'CANCELLATION_REQUESTED' }), makeOrder({ id: 3, status: 'CONFIRMED' })])
    renderApp('/shop')

    const orders = within(await screen.findByRole('navigation', { name: 'Main' })).getByRole('link', { name: /Orders/ })
    await waitFor(() => expect(orders).toHaveTextContent('Orders2, 2 need attention'))
    expect(document.title).toBe('(2) Overview · WashMate')
    // the Overview page loads on demand: it can arrive after the menu badge
    expect(await screen.findByText('new order to confirm')).toBeInTheDocument()
  })

  it('checks again every 30 seconds, so a new booking appears without reloading', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const backend = fakeOrderBackend([makeOrder({ id: 1 })])
    renderApp('/shop')
    const orders = within(await screen.findByRole('navigation', { name: 'Main' })).getByRole('link', { name: /Orders/ })
    await waitFor(() => expect(orders).toHaveTextContent('1, 1 need attention'))

    backend.addOrder(makeOrder({ id: 2 })) // a customer books
    await act(() => vi.advanceTimersByTimeAsync(29_000))
    expect(orders).toHaveTextContent('1, 1 need attention')
    await act(() => vi.advanceTimersByTimeAsync(2_000))

    await waitFor(() => expect(orders).toHaveTextContent('2, 2 need attention'))
  })
})

describe('order detail actions', () => {
  it('confirms a new order; the history records who did it', async () => {
    const { backend, user } = await openOrder(makeOrder())

    await user.click(within(panel()).getByRole('button', { name: 'Confirm order' }))

    expect(await within(panel()).findByRole('button', { name: 'Mark as picked up' })).toBeInTheDocument()
    expect(statusCalls(backend)).toEqual([{ status: 'CONFIRMED' }])
    expect(await within(card('History')).findByText(/Sokha/)).toBeInTheDocument() // history row: "... · Sokha"
  })

  it('rejecting needs a reason, which is sent to the backend', async () => {
    const { backend, user } = await openOrder(makeOrder())

    await user.click(within(panel()).getByRole('button', { name: 'Reject…' }))
    await user.click(within(panel()).getByRole('button', { name: 'Reject order' }))
    expect(screen.getByLabelText(/Reason for rejecting/)).toHaveAccessibleDescription(/Tell the customer why/)
    expect(statusCalls(backend)).toEqual([])

    await user.type(screen.getByLabelText(/Reason for rejecting/), 'Fully booked tomorrow')
    await user.click(within(panel()).getByRole('button', { name: 'Reject order' }))

    expect(await screen.findByText('This order was rejected. Nothing more to do.')).toBeInTheDocument()
    expect(statusCalls(backend)).toEqual([{ status: 'REJECTED', reason: 'Fully booked tomorrow' }])
  })

  it('a cancellation request can be declined, keeping the order', async () => {
    const { backend, user } = await openOrder(makeOrder({ status: 'CANCELLATION_REQUESTED', cancel_reason: 'Plans changed' }))

    expect(within(panel()).getByText('Plans changed')).toBeInTheDocument()
    await user.click(within(panel()).getByRole('button', { name: 'Decline, keep the order' }))

    expect(await within(panel()).findByRole('button', { name: 'Mark as picked up' })).toBeInTheDocument()
    expect(backend.callsTo('POST /api/orders/1/cancellation-request/decision')[0].body).toEqual({ approve: false, note: null })
  })

  it('a whole order: pick up, weigh, delivery time, deliver, cash -> completed', async () => {
    const { backend, user } = await openOrder(makeOrder({ status: 'CONFIRMED' }))

    await user.click(within(panel()).getByRole('button', { name: 'Mark as picked up' }))
    await user.type(await screen.findByLabelText('Actual weight (kg)'), '4.4') // within 20%: no approval
    await user.click(screen.getByRole('button', { name: 'Save weight' }))

    // PROCESSING: "ready" needs a delivery time first
    const ready = await within(panel()).findByRole('button', { name: 'Mark ready for delivery' })
    expect(ready).toBeDisabled()
    expect(screen.getByText('Final (4.40 kg weighed)')).toBeInTheDocument()

    const day = addDays(cambodiaToday(), 1)
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: day } })
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '15:00' } })
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '17:00' } })
    await user.click(screen.getByRole('button', { name: 'Save delivery time' }))
    await waitFor(() => expect(ready).toBeEnabled())
    expect(backend.callsTo('PATCH /api/orders/1/delivery-slot')[0].body).toEqual({
      start: `${day}T15:00:00+07:00`,
      end: `${day}T17:00:00+07:00`,
    })

    await user.click(ready)
    await user.click(await within(panel()).findByRole('button', { name: 'Mark out for delivery' }))
    await user.click(await within(panel()).findByRole('button', { name: 'Mark as delivered' }))

    // Cash: asks first, because it can't be undone
    await user.click(await within(panel()).findByRole('button', { name: 'Cash collected ($5.40)' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Record $5.40 as paid?' })
    expect(within(dialog).getByText(/The order will be completed/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Yes, paid' }))

    expect(await screen.findByText('Done: delivered and paid.')).toBeInTheDocument()
    expect(within(panel()).queryAllByRole('button')).toHaveLength(0)
    expect(statusCalls(backend)).toEqual([
      { status: 'PICKED_UP' },
      { status: 'READY_FOR_DELIVERY' },
      { status: 'OUT_FOR_DELIVERY' },
      { status: 'DELIVERED' },
    ])
    expect(backend.callsTo('PATCH /api/orders/1/weight')[0].body).toEqual({ actual_weight: '4.4' })
    expect(backend.callsTo('PATCH /api/payments/501/status')[0].body).toEqual({ status: 'PAID' })
  })

  it('a big price increase waits for the customer; if they decline, only the delivery fee is collected', async () => {
    const { backend, user } = await openOrder(makeOrder({ status: 'PICKED_UP' }))

    await user.type(screen.getByLabelText('Actual weight (kg)'), '9')
    await user.click(screen.getByRole('button', { name: 'Save weight' }))

    expect(await screen.findByText(/above what the customer agreed to/)).toBeInTheDocument()
    expect(within(panel()).getByText('$10.00')).toBeInTheDocument() // 9 kg x $1 + $1 fee
    expect(within(panel()).getByRole('heading', { name: 'Correct the weight' })).toBeInTheDocument()

    await user.type(screen.getByLabelText(/How did they tell you/), 'Declined by phone')
    await user.click(within(panel()).getByRole('button', { name: 'Customer declined' }))

    expect(await within(panel()).findByRole('button', { name: 'Delivery fee collected ($1.00)' })).toBeInTheDocument()
    expect(backend.callsTo('POST /api/orders/1/price-approval')[0].body).toEqual({ approve: false, note: 'Declined by phone' })
  })

  it('checks the delivery window in the browser (at most 4 hours)', async () => {
    const { backend, user } = await openOrder(makeOrder({ status: 'PROCESSING' }))

    fireEvent.change(screen.getByLabelText('From'), { target: { value: '08:00' } })
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '13:00' } })
    await user.click(screen.getByRole('button', { name: 'Save delivery time' }))

    expect(screen.getByText('A delivery window can be at most 4 hours.')).toBeInTheDocument()
    expect(backend.callsTo('PATCH /api/orders/1/delivery-slot')).toHaveLength(0)
  })

  it('if the customer acted first (409), the message is shown and the order reloads', async () => {
    const { backend, user } = await openOrder(makeOrder())
    backend.setStatus(1, 'CANCELLED') // the customer cancelled a moment ago

    await user.click(within(panel()).getByRole('button', { name: 'Confirm order' }))

    expect(await screen.findByText('Order cannot move from CANCELLED to CONFIRMED.')).toBeInTheDocument()
    expect(await screen.findByText('This order was cancelled. Nothing more to do.')).toBeInTheDocument()
  })

  it('another shop’s order (404) shows the backend message', async () => {
    fakeOrderBackend([], {}, { 'GET /api/orders/99': apiError(404, 'ORDER_NOT_FOUND', 'Order not found.') })
    renderApp('/shop/orders/99')
    expect(await screen.findByText('Order not found.')).toBeInTheDocument()
  })
})
