// Notifications WITH STATE (backend/app/services/notification_service.py): newest first, ?unread=true,
// paging, and marking as read changes the list and the unread count. Pass `routes` as extra routes
// to fakeShopBackend / fakeOrderBackend.

import type { AppNotification } from '../api/types'
import { apiError, type Route } from './fakeBackend'

export function makeNotification(overrides: Partial<AppNotification> = {}): AppNotification {
  return {
    id: 1,
    type: 'NEW_ORDER',
    title: 'New order',
    message: 'WM-2612-0012: Normal washing, about 4 kg. Pickup Thu 24 Dec, 09:00–11:00.',
    order_id: 12,
    shop_id: 10,
    is_read: false,
    created_at: '2026-12-23T08:15:00+07:00',
    ...overrides,
  }
}

export function fakeNotifications(initial: AppNotification[]) {
  const items = initial.map((n) => ({ ...n }))
  const routes: Record<string, Route> = {
    'GET /api/notifications/unread-count': () => ({ status: 200, body: { unread: items.filter((n) => !n.is_read).length } }),
    'GET /api/notifications': (req) => {
      const params = new URLSearchParams(req.search)
      const page = Number(params.get('page') ?? 1)
      const size = Number(params.get('page_size') ?? 20)
      const shown = params.get('unread') === 'true' ? items.filter((n) => !n.is_read) : items
      return { status: 200, body: { items: shown.slice((page - 1) * size, page * size), total: shown.length, page, page_size: size } }
    },
    'PATCH /api/notifications/read-all': () => {
      items.forEach((n) => { n.is_read = true })
      return { status: 200, body: { unread: 0 } }
    },
  }
  function register(n: AppNotification) {
    routes[`PATCH /api/notifications/${n.id}/read`] = () => {
      const found = items.find((x) => x.id === n.id)
      if (!found) return apiError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found.')
      found.is_read = true
      return { status: 200, body: found }
    }
  }
  items.forEach(register)
  return {
    routes,
    items,
    /** Something happened elsewhere: a new notification arrives. */
    add(n: AppNotification) {
      items.unshift({ ...n })
      register(n)
    },
  }
}
