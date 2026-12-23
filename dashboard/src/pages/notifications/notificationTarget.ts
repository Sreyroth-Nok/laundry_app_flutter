// FR-48: each notification opens the related order or shop. Where that is depends on who is looking.

import type { AppNotification, Role } from '../../api/types'

/** The dashboard page a notification leads to, or null if there is nothing to open. */
export function notificationTarget(n: AppNotification, role: Role): string | null {
  if (role === 'SUPER_ADMIN') {
    if (n.shop_id !== null) return '/admin/shops'
    if (n.order_id !== null) return '/admin/orders'
    return null
  }
  if (n.type === 'NEW_REVIEW') return '/shop/reviews'
  if (n.order_id !== null) return `/shop/orders/${n.order_id}`
  if (n.shop_id !== null) return '/shop' // shop approved / rejected / suspended / reactivated
  return null
}
