// Every screen of the dashboard, in ONE table. The router and the sidebar are both built from it,
// so a page can't appear in the menu for a role that the router would refuse (or the other way round).
// The roles match the backend's permissions (PRD 3.2-3.4).

import type { ReactNode } from 'react'
import { matchPath } from 'react-router'
import type { Role } from '../api/types'
import { ADMIN_ONLY, OWNER_ONLY, SHOP_ROLES } from '../auth/roles'
import { AdminHomePage } from '../pages/admin/AdminHomePage'
import { ComingSoon } from '../pages/ComingSoon'
import { OpeningHoursPage } from '../pages/shop/hours/OpeningHoursPage'
import { ShopProfilePage } from '../pages/shop/profile/ShopProfilePage'
import { ServicesPage } from '../pages/shop/services/ServicesPage'
import { ShopOverviewPage } from '../pages/shop/ShopOverviewPage'
import { StaffPage } from '../pages/shop/staff/StaffPage'

export interface PageDef {
  path: string
  label: string
  roles: readonly Role[]
  element: ReactNode
}

export const PAGES: readonly PageDef[] = [
  // ---- Shop owner + staff ----
  { path: '/shop', label: 'Overview', roles: SHOP_ROLES, element: <ShopOverviewPage /> },
  {
    path: '/shop/orders',
    label: 'Orders',
    roles: SHOP_ROLES,
    element: <ComingSoon title="Orders" text="Incoming orders: confirm or reject, record the weight, update status and payment." />,
  },
  {
    path: '/shop/reviews',
    label: 'Reviews',
    roles: SHOP_ROLES,
    element: <ComingSoon title="Reviews" text="What customers said about your shop." />,
  },
  // ---- Shop owner only ----
  { path: '/shop/services', label: 'Services & prices', roles: OWNER_ONLY, element: <ServicesPage /> },
  { path: '/shop/profile', label: 'Shop profile', roles: OWNER_ONLY, element: <ShopProfilePage /> },
  { path: '/shop/hours', label: 'Opening hours', roles: OWNER_ONLY, element: <OpeningHoursPage /> },
  { path: '/shop/staff', label: 'Staff', roles: OWNER_ONLY, element: <StaffPage /> },
  {
    path: '/shop/reports',
    label: 'Reports',
    roles: OWNER_ONLY,
    element: <ComingSoon title="Reports" text="Orders, revenue and kilograms per day." />,
  },
  // ---- Super Admin ----
  { path: '/admin', label: 'Dashboard', roles: ADMIN_ONLY, element: <AdminHomePage /> },
  {
    path: '/admin/shops',
    label: 'Shops',
    roles: ADMIN_ONLY,
    element: <ComingSoon title="Shops" text="Approve or reject registrations; suspend or reactivate shops." />,
  },
  {
    path: '/admin/users',
    label: 'Users',
    roles: ADMIN_ONLY,
    element: <ComingSoon title="Users" text="Find users; suspend or reactivate accounts." />,
  },
  {
    path: '/admin/orders',
    label: 'Orders',
    roles: ADMIN_ONLY,
    element: <ComingSoon title="All orders" text="Every order on the platform (read-only)." />,
  },
  {
    path: '/admin/reviews',
    label: 'Reviews',
    roles: ADMIN_ONLY,
    element: <ComingSoon title="Reviews" text="Hide inappropriate reviews." />,
  },
]

/** The menu for one role, in table order. */
export function pagesFor(role: Role): PageDef[] {
  return PAGES.filter((p) => p.roles.includes(role))
}

/** May this role open this URL? Used to send the user back where they were after login. */
export function canOpen(pathname: string, role: Role): boolean {
  return PAGES.some((p) => p.roles.includes(role) && matchPath({ path: p.path, end: true }, pathname) !== null)
}
