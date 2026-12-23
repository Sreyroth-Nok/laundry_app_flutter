// The Super Admin's API WITH STATE: shops, users, orders and reviews, with a copy of the backend's
// rules (shop_service._ADMIN_ACTIONS, user_admin_service.change_status, review hiding), so a change
// shows up in lists, details and counts like the real thing.

import { REFRESH_TOKEN_KEY } from '../api/session'
import type {
  AdminDashboard,
  AdminReview,
  AdminShop,
  AdminUser,
  Order,
  PlatformSettings,
  OrderStatus,
  ShopAction,
  ShopStatus,
} from '../api/types'
import { STATUS_ORDER } from '../pages/shop/orders/orderStatus'
import { apiError, fakeBackend, makeShop, makeUser, tokens, type FakeRequest, type Route } from './fakeBackend'
import { summaryOf } from './fakeOrderBackend'

export function makeAdminShop(overrides: Partial<AdminShop> = {}): AdminShop {
  return {
    ...makeShop({ id: 1, status: 'PENDING', opening_hours: [] }),
    owner: { id: 2, name: 'Sokha', phone: '+85512345678', email: 'sokha@example.com', status: 'ACTIVE' },
    active_service_count: 1,
    ...overrides,
  }
}

export function makeAdminUser(overrides: Partial<AdminUser> = {}): AdminUser {
  return {
    id: 1,
    name: 'Dara',
    phone: '+85517555444',
    email: null,
    role: 'CUSTOMER',
    status: 'ACTIVE',
    shop_id: null,
    shop_name: null,
    created_at: '2026-12-20T09:00:00+07:00',
    ...overrides,
  }
}

export function makeAdminReview(overrides: Partial<AdminReview> = {}): AdminReview {
  return {
    id: 1,
    rating: 5,
    comment: 'Clean and on time.',
    shop_id: 1,
    shop_name: 'Fresh Laundry',
    customer_id: 1,
    customer_name: 'Dara K.',
    order_number: 'WM-2612-0003',
    is_hidden: false,
    created_at: '2026-12-22T18:00:00+07:00',
    ...overrides,
  }
}

const SHOP_RULES: Record<ShopAction, { from: ShopStatus; to: ShopStatus; reason: boolean }> = {
  approve: { from: 'PENDING', to: 'APPROVED', reason: false },
  reject: { from: 'PENDING', to: 'REJECTED', reason: true },
  suspend: { from: 'APPROVED', to: 'SUSPENDED', reason: true },
  reactivate: { from: 'SUSPENDED', to: 'APPROVED', reason: false },
}

function page<T>(req: FakeRequest, all: T[]) {
  const params = new URLSearchParams(req.search)
  const p = Number(params.get('page') ?? 1)
  const size = Number(params.get('page_size') ?? 20)
  return { status: 200, body: { items: all.slice((p - 1) * size, p * size), total: all.length, page: p, page_size: size } }
}

export function fakeAdminBackend(initial: {
  shops?: AdminShop[]
  users?: AdminUser[]
  orders?: Order[]
  reviews?: AdminReview[]
  settings?: PlatformSettings
} = {}) {
  const state = {
    shops: (initial.shops ?? []).map((s) => ({ ...s })),
    users: (initial.users ?? []).map((u) => ({ ...u })),
    orders: (initial.orders ?? []).map((o) => ({ ...o })),
    reviews: (initial.reviews ?? []).map((r) => ({ ...r })),
    settings: { ...(initial.settings ?? { price_approval_threshold_pct: '20.0', updated_at: null }) },
  }
  const params = (req: FakeRequest) => new URLSearchParams(req.search)

  const routes: Record<string, Route> = {
    'POST /api/auth/refresh': () => ({ status: 200, body: tokens(makeUser('SUPER_ADMIN')) }),
    'GET /api/admin/dashboard': (req) => {
      const from = params(req).get('from')!
      const to = params(req).get('to')!
      const shopsByStatus = { PENDING: 0, APPROVED: 0, REJECTED: 0, SUSPENDED: 0 }
      state.shops.forEach((s) => { shopsByStatus[s.status] += 1 })
      const ordersByStatus = Object.fromEntries(STATUS_ORDER.map((s) => [s, state.orders.filter((o) => o.status === s).length])) as Record<OrderStatus, number>
      const body: AdminDashboard = {
        date_from: from,
        date_to: to,
        shops_by_status: shopsByStatus,
        customers_total: state.users.filter((u) => u.role === 'CUSTOMER').length,
        new_customers: 1,
        orders_total: state.orders.length,
        orders_by_status: ordersByStatus,
        order_value: '15.00',
        paid_revenue: '5.00',
        value_per_day: [{ date: to, orders: state.orders.length, value: '15.00' }],
      }
      return { status: 200, body }
    },
    'GET /api/admin/shops': (req) => {
      const status = params(req).get('status')
      const q = params(req).get('q')?.toLowerCase()
      const shops = state.shops
        .filter((s) => (!status || s.status === status) && (!q || s.name.toLowerCase().includes(q)))
        .sort((a, b) => Number(b.status === 'PENDING') - Number(a.status === 'PENDING'))
      return page(req, shops.map((s) => ({
        id: s.id, name: s.name, address: s.address, status: s.status, owner_name: s.owner.name, owner_phone: s.owner.phone, created_at: s.created_at,
      })))
    },
    'GET /api/admin/users': (req) => {
      const role = params(req).get('role')
      const status = params(req).get('status')
      const q = params(req).get('q')?.toLowerCase()
      return page(req, state.users.filter((u) =>
        (!role || u.role === role) && (!status || u.status === status)
        && (!q || u.name.toLowerCase().includes(q) || u.phone.includes(q) || (u.email ?? '').includes(q))))
    },
    'GET /api/admin/orders': (req) => {
      const status = params(req).get('status')
      const shopId = Number(params(req).get('shop_id') ?? 0)
      const q = params(req).get('q')?.toUpperCase()
      return page(req, state.orders
        .filter((o) => (!status || o.status === status) && (!shopId || o.shop.id === shopId) && (!q || o.order_number.includes(q)))
        .map(summaryOf))
    },
    'GET /api/admin/reviews': (req) => {
      const hidden = params(req).get('hidden')
      const maxRating = Number(params(req).get('max_rating') ?? 5)
      const shopId = Number(params(req).get('shop_id') ?? 0)
      return page(req, state.reviews.filter((r) =>
        (hidden === null || String(r.is_hidden) === hidden) && r.rating <= maxRating && (!shopId || r.shop_id === shopId)))
    },
    'GET /api/admin/settings': () => ({ status: 200, body: state.settings }),
    // like schemas/settings.py: 0-100, rounded to one decimal; a 422 points at the field
    'PUT /api/admin/settings': (req) => {
      const raw = (req.body as { price_approval_threshold_pct?: unknown }).price_approval_threshold_pct
      const pct = Number(raw)
      if (raw === null || raw === '' || Number.isNaN(pct) || pct < 0 || pct > 100) {
        return {
          status: 422,
          body: { error: { code: 'VALIDATION_ERROR', message: 'Some fields are invalid.', details: [
            { loc: ['body', 'price_approval_threshold_pct'], msg: 'Input should be less than or equal to 100' },
          ] } },
        }
      }
      state.settings = { price_approval_threshold_pct: (Math.round(pct * 10) / 10).toFixed(1), updated_at: '2026-12-23T12:00:00+07:00' }
      return { status: 200, body: state.settings }
    },
  }

  for (const shop of state.shops) {
    const find = () => state.shops.find((s) => s.id === shop.id)!
    routes[`GET /api/admin/shops/${shop.id}`] = () => ({ status: 200, body: find() })
    routes[`GET /api/admin/shops/${shop.id}/document`] = () => ({ status: 200, raw: 'jpeg-bytes', contentType: 'image/jpeg' })
    routes[`PATCH /api/admin/shops/${shop.id}/status`] = (req) => {
      const s = find()
      const { action, reason } = req.body as { action: ShopAction; reason: string | null }
      const rule = SHOP_RULES[action]
      if (s.status !== rule.from) return apiError(409, 'INVALID_SHOP_STATUS_CHANGE', `Cannot ${action} a shop that is ${s.status}.`)
      if (rule.reason && !reason?.trim()) return apiError(422, 'REASON_REQUIRED', `A reason is required to ${action} a shop.`)
      s.status = rule.to
      s.status_reason = rule.reason ? reason!.trim() : null
      return { status: 200, body: s }
    }
  }
  for (const user of state.users) {
    routes[`PATCH /api/admin/users/${user.id}/status`] = (req) => {
      const u = state.users.find((x) => x.id === user.id)!
      const { action } = req.body as { action: 'suspend' | 'reactivate' }
      if (u.role === 'SUPER_ADMIN') return apiError(409, 'CANNOT_CHANGE_ADMIN', 'Super Admin accounts cannot be suspended here.')
      if (action === 'suspend' && u.status === 'SUSPENDED') return apiError(409, 'ALREADY_SUSPENDED', 'This user is already suspended.')
      if (action === 'reactivate' && u.status === 'ACTIVE') return apiError(409, 'ALREADY_ACTIVE', 'This user is already active.')
      u.status = action === 'suspend' ? 'SUSPENDED' : 'ACTIVE'
      return { status: 200, body: u }
    }
  }
  for (const order of state.orders) {
    routes[`GET /api/orders/${order.id}`] = () => ({ status: 200, body: order })
    routes[`GET /api/orders/${order.id}/history`] = () => ({
      status: 200,
      body: [{ from_status: null, to_status: 'PENDING', changed_by: order.customer.name, note: null, created_at: order.created_at }],
    })
  }
  for (const review of state.reviews) {
    routes[`PATCH /api/admin/reviews/${review.id}/hidden`] = (req) => {
      const r = state.reviews.find((x) => x.id === review.id)!
      r.is_hidden = (req.body as { hidden: boolean }).hidden
      return { status: 200, body: r }
    }
  }

  localStorage.setItem(REFRESH_TOKEN_KEY, 'stored-refresh-token-xxxxxxxxxxxx')
  return {
    state,
    routes,
    ...fakeBackend(routes),
  }
}
