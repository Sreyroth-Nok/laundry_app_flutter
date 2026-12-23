import type { Role } from '../api/types'

/** The roles that use this dashboard. Customers use the mobile app (PRD 2.1). */
export const DASHBOARD_ROLES: readonly Role[] = ['SHOP_OWNER', 'SHOP_STAFF', 'SUPER_ADMIN']
export const SHOP_ROLES: readonly Role[] = ['SHOP_OWNER', 'SHOP_STAFF']
export const OWNER_ONLY: readonly Role[] = ['SHOP_OWNER']
export const ADMIN_ONLY: readonly Role[] = ['SUPER_ADMIN']

export const ROLE_LABELS: Record<Role, string> = {
  CUSTOMER: 'Customer',
  SHOP_OWNER: 'Shop owner',
  SHOP_STAFF: 'Shop staff',
  SUPER_ADMIN: 'Super Admin',
}

export function isDashboardRole(role: Role): boolean {
  return DASHBOARD_ROLES.includes(role)
}

/** The first page a user sees after logging in. */
export function homePath(role: Role): string {
  return role === 'SUPER_ADMIN' ? '/admin' : '/shop'
}
