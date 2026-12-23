// Orders on top of the stateful shop fake: a small copy of the backend's order rules
// (backend/app/services/order_actions.py) so screens can be tested through a whole order's life.

import type { Order, OrderStatus, OrderSummary, PriceBreakdown, StatusHistoryEntry } from '../api/types'
import { apiError, type FakeRequest, type Route } from './fakeBackend'
import { fakeShopBackend, type ShopState } from './fakeShopBackend'

const money = (n: number) => (Math.round(n * 100) / 100).toFixed(2)

function price(weight: number, perKg: number, minKg: number, fee: number): PriceBreakdown {
  const billable = Math.max(weight, minKg)
  const subtotal = Math.round(billable * perKg * 100) / 100
  return {
    weight_kg: weight.toFixed(2),
    billable_weight_kg: billable.toFixed(2),
    price_per_kg: perKg.toFixed(2),
    subtotal: money(subtotal),
    delivery_fee: money(fee),
    total: money(subtotal + fee),
  }
}

/** A PENDING order: 4 kg estimated at $1.00/kg, minimum 3 kg, delivery fee $1.00 -> $5.00. */
export function makeOrder(overrides: Partial<Order> = {}): Order {
  const id = overrides.id ?? 1
  return {
    id,
    order_number: `WM-2612-${String(id).padStart(4, '0')}`,
    status: 'PENDING',
    shop: { id: 10, name: 'Fresh Laundry', phone: '+85512000111' },
    customer: { id: 1, name: 'Dara', phone: '+85517555444' },
    service_id: 1,
    service_name: 'Normal washing',
    estimated_weight: '4.00',
    actual_weight: null,
    estimate: price(4, 1, 3, 1),
    final: null,
    price_difference: null,
    pickup: { address: 'House 5, Street 63', latitude: '11.5500000', longitude: '104.9200000' },
    delivery: { address: 'House 5, Street 63', latitude: '11.5500000', longitude: '104.9200000' },
    pickup_slot_start: '2026-12-24T09:00:00+07:00',
    pickup_slot_end: '2026-12-24T11:00:00+07:00',
    delivery_slot_start: null,
    delivery_slot_end: null,
    notes: null,
    reject_reason: null,
    cancel_reason: null,
    payment: { id: 500 + id, method: 'COD', status: 'PENDING', amount: '5.00', paid_at: null },
    can_review: false,
    created_at: '2026-12-23T08:15:00+07:00',
    updated_at: '2026-12-23T08:15:00+07:00',
    ...overrides,
  }
}

export function summaryOf(o: Order): OrderSummary {
  return {
    id: o.id,
    order_number: o.order_number,
    status: o.status,
    shop_name: o.shop.name,
    customer_name: o.customer.name,
    service_name: o.service_name,
    estimated_weight: o.estimated_weight,
    estimated_total: o.estimate.total,
    final_total: o.final?.total ?? null,
    pickup_slot_start: o.pickup_slot_start,
    pickup_slot_end: o.pickup_slot_end,
    created_at: o.created_at,
  }
}

const SHOP_MOVES: Partial<Record<OrderStatus, OrderStatus[]>> = {
  PENDING: ['CONFIRMED', 'REJECTED'],
  CONFIRMED: ['PICKED_UP'],
  PROCESSING: ['READY_FOR_DELIVERY'],
  READY_FOR_DELIVERY: ['OUT_FOR_DELIVERY'],
  OUT_FOR_DELIVERY: ['DELIVERED'],
}

export function fakeOrderBackend(orders: Order[], shopState: Partial<ShopState> = {}, extraRoutes: Record<string, Route> = {}) {
  const state = { orders: orders.map((o) => ({ ...o })), history: new Map<number, StatusHistoryEntry[]>() }
  const minKg = 3
  for (const o of state.orders) {
    state.history.set(o.id, [{ from_status: null, to_status: 'PENDING', changed_by: o.customer.name, note: null, created_at: o.created_at }])
  }
  const find = (id: number) => state.orders.find((o) => o.id === id)!
  const move = (o: Order, to: OrderStatus, by: string | null, note: string | null = null) => {
    state.history.get(o.id)!.push({ from_status: o.status, to_status: to, changed_by: by, note, created_at: '2026-12-23T10:00:00+07:00' })
    o.status = to
  }
  const conflict = (o: Order, to: string) => apiError(409, 'INVALID_TRANSITION', `Order cannot move from ${o.status} to ${to}.`)
  const ok = (o: Order) => ({ status: 200, body: o })

  const routes: Record<string, Route> = {
    'GET /api/my-shop/orders': (req) => {
      const url = new URL(`http://x${req.path}${req.search}`)
      const status = url.searchParams.get('status')
      const page = Number(url.searchParams.get('page') ?? 1)
      const size = Number(url.searchParams.get('page_size') ?? 20)
      const all = state.orders.filter((o) => !status || o.status === status)
      return { status: 200, body: { items: all.slice((page - 1) * size, page * size).map(summaryOf), total: all.length, page, page_size: size } }
    },
    ...extraRoutes,
  }

  function register(o: Order) {
    const base = `/api/orders/${o.id}`
    routes[`GET ${base}`] ??= () => ok(find(o.id))
    routes[`GET ${base}/history`] ??= () => ({ status: 200, body: state.history.get(o.id) })
    routes[`PATCH ${base}/status`] ??= (req: FakeRequest) => {
      const order = find(o.id)
      const { status: to, reason } = req.body as { status: OrderStatus; reason?: string }
      if (!SHOP_MOVES[order.status]?.includes(to)) return conflict(order, to)
      if (to === 'REJECTED' && !reason?.trim()) return apiError(422, 'REASON_REQUIRED', 'A reason is required to reject an order.')
      if (to === 'READY_FOR_DELIVERY' && !order.delivery_slot_start) return apiError(409, 'DELIVERY_SLOT_REQUIRED', 'Set the delivery slot first.')
      if (to === 'REJECTED') {
        order.reject_reason = reason!
        order.payment = { ...order.payment!, status: 'CANCELLED' }
      }
      move(order, to, 'Sokha', reason ?? null)
      if (to === 'DELIVERED' && order.payment?.status === 'PAID') move(order, 'COMPLETED', null)
      return ok(order)
    }
    routes[`POST ${base}/cancellation-request/decision`] ??= (req) => {
      const order = find(o.id)
      if (order.status !== 'CANCELLATION_REQUESTED') return apiError(409, 'INVALID_TRANSITION', 'There is no cancellation request on this order.')
      const { approve } = req.body as { approve: boolean }
      move(order, approve ? 'CANCELLED' : 'CONFIRMED', 'Sokha')
      if (approve) order.payment = { ...order.payment!, status: 'CANCELLED', amount: '0.00' }
      return ok(order)
    }
    routes[`PATCH ${base}/weight`] ??= (req) => {
      const order = find(o.id)
      if (order.status !== 'PICKED_UP' && order.status !== 'PRICE_APPROVAL_PENDING') {
        return apiError(409, 'WEIGHT_NOT_ALLOWED', 'Weight can only be recorded after pickup and before processing.')
      }
      const kg = Math.round(Number((req.body as { actual_weight: string }).actual_weight) * 10) / 10
      const est = order.estimate
      const final = price(kg, Number(est.price_per_kg), minKg, Number(est.delivery_fee))
      order.actual_weight = kg.toFixed(2)
      order.final = final
      order.price_difference = money(Number(final.total) - Number(est.total))
      order.payment = { ...order.payment!, amount: final.total }
      const needsApproval = Number(final.total) > Number(est.total) * 1.2
      if (needsApproval) {
        if (order.status === 'PICKED_UP') move(order, 'PRICE_APPROVAL_PENDING', null, `Weighed ${kg} kg.`)
      } else {
        move(order, 'PROCESSING', null, `Weighed ${kg} kg.`)
      }
      return ok(order)
    }
    routes[`POST ${base}/price-approval`] ??= (req) => {
      const order = find(o.id)
      if (order.status !== 'PRICE_APPROVAL_PENDING') return apiError(409, 'INVALID_TRANSITION', 'This order is not waiting for price approval.')
      const { approve } = req.body as { approve: boolean }
      if (approve) {
        move(order, 'PROCESSING', 'Sokha')
      } else {
        move(order, 'CANCELLED', 'Sokha', 'Shop (for customer) declined')
        order.payment = { ...order.payment!, amount: order.estimate.delivery_fee }
      }
      return ok(order)
    }
    routes[`PATCH ${base}/delivery-slot`] ??= (req) => {
      const order = find(o.id)
      if (order.status !== 'PROCESSING' && order.status !== 'READY_FOR_DELIVERY') {
        return apiError(409, 'DELIVERY_SLOT_NOT_ALLOWED', 'The delivery slot is set while the laundry is processed or ready.')
      }
      const { start, end } = req.body as { start: string; end: string }
      order.delivery_slot_start = start
      order.delivery_slot_end = end
      return ok(order)
    }
    routes[`PATCH /api/payments/${o.payment!.id}/status`] ??= () => {
      const order = find(o.id)
      if (order.payment!.status !== 'PENDING') return apiError(409, 'PAYMENT_ALREADY_SETTLED', 'This payment is already settled.')
      const due = order.status === 'OUT_FOR_DELIVERY' || order.status === 'DELIVERED' || (order.status === 'CANCELLED' && Number(order.payment!.amount) > 0)
      if (!due) return apiError(409, 'PAYMENT_NOT_DUE', 'Cash is collected at delivery.')
      order.payment = { ...order.payment!, status: 'PAID', paid_at: '2026-12-23T16:00:00+07:00' }
      if (order.status === 'DELIVERED') move(order, 'COMPLETED', null)
      return ok(order)
    }
  }
  state.orders.forEach(register)

  const shop = fakeShopBackend(shopState, routes)
  return {
    ...shop,
    orders: state,
    /** Simulate something happening on the customer's side (or another staff member's). */
    addOrder(order: Order) {
      state.orders.unshift({ ...order })
      state.history.set(order.id, [{ from_status: null, to_status: 'PENDING', changed_by: order.customer.name, note: null, created_at: order.created_at }])
      register(order)
    },
    setStatus(id: number, status: OrderStatus) {
      const order = find(id)
      move(order, status, 'Dara')
      // As the backend does when a customer cancels before pickup: nothing is charged.
      if (status === 'CANCELLED') order.payment = { ...order.payment!, status: 'CANCELLED', amount: '0.00' }
    },
  }
}
