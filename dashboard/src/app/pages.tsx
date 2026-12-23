// Every screen of the dashboard, in ONE table. The router and the sidebar are both built from it,
// so a page can't appear in the menu for a role that the router would refuse (or the other way round).
// The roles match the backend's permissions (PRD 3.2-3.4).

import { lazy, type ComponentType, type ReactNode } from 'react'
import { matchPath } from 'react-router'
import type { Role } from '../api/types'
import { ADMIN_ONLY, DASHBOARD_ROLES, OWNER_ONLY, SHOP_ROLES } from '../auth/roles'

// Each page is its own file that the browser downloads the first time the page is opened, so a
// shop user never downloads the Super Admin screens (and the other way round), and the first load
// stays small. AppLayout shows a spinner (Suspense) while a page arrives.
export function page<K extends string, P extends object>(load: () => Promise<Record<K, ComponentType<P>>>, name: K) {
  return lazy(async () => ({ default: (await load())[name] }))
}

const AdminHomePage = page(() => import('../pages/admin/AdminHomePage'), 'AdminHomePage')
const AdminOrdersPage = page(() => import('../pages/admin/orders/AdminOrdersPage'), 'AdminOrdersPage')
const AdminReviewsPage = page(() => import('../pages/admin/reviews/AdminReviewsPage'), 'AdminReviewsPage')
const ShopDetailPage = page(() => import('../pages/admin/shops/ShopDetailPage'), 'ShopDetailPage')
const SettingsPage = page(() => import('../pages/admin/settings/SettingsPage'), 'SettingsPage')
const ShopsPage = page(() => import('../pages/admin/shops/ShopsPage'), 'ShopsPage')
const UsersPage = page(() => import('../pages/admin/users/UsersPage'), 'UsersPage')
const NotificationsPage = page(() => import('../pages/notifications/NotificationsPage'), 'NotificationsPage')
const OpeningHoursPage = page(() => import('../pages/shop/hours/OpeningHoursPage'), 'OpeningHoursPage')
const OrderDetailPage = page(() => import('../pages/shop/orders/OrderDetailPage'), 'OrderDetailPage')
const OrdersPage = page(() => import('../pages/shop/orders/OrdersPage'), 'OrdersPage')
const ReportsPage = page(() => import('../pages/shop/reports/ReportsPage'), 'ReportsPage')
const ReviewsPage = page(() => import('../pages/shop/reviews/ReviewsPage'), 'ReviewsPage')
const ShopProfilePage = page(() => import('../pages/shop/profile/ShopProfilePage'), 'ShopProfilePage')
const ServicesPage = page(() => import('../pages/shop/services/ServicesPage'), 'ServicesPage')
const ShopOverviewPage = page(() => import('../pages/shop/ShopOverviewPage'), 'ShopOverviewPage')
const StaffPage = page(() => import('../pages/shop/staff/StaffPage'), 'StaffPage')

export interface PageDef {
  path: string
  label: string
  roles: readonly Role[]
  element: ReactNode
  /** false = a page you open from another page (e.g. one order), not a menu entry */
  menu?: boolean
}

export const PAGES: readonly PageDef[] = [
  // ---- Everyone (opened from the bell in the top bar) ----
  { path: '/notifications', label: 'Notifications', roles: DASHBOARD_ROLES, element: <NotificationsPage />, menu: false },
  // ---- Shop owner + staff ----
  { path: '/shop', label: 'Overview', roles: SHOP_ROLES, element: <ShopOverviewPage /> },
  { path: '/shop/orders', label: 'Orders', roles: SHOP_ROLES, element: <OrdersPage /> },
  { path: '/shop/orders/:orderId', label: 'Order', roles: SHOP_ROLES, element: <OrderDetailPage />, menu: false },
  { path: '/shop/reviews', label: 'Reviews', roles: SHOP_ROLES, element: <ReviewsPage /> },
  // ---- Shop owner only ----
  { path: '/shop/services', label: 'Services & prices', roles: OWNER_ONLY, element: <ServicesPage /> },
  { path: '/shop/profile', label: 'Shop profile', roles: OWNER_ONLY, element: <ShopProfilePage /> },
  { path: '/shop/hours', label: 'Opening hours', roles: OWNER_ONLY, element: <OpeningHoursPage /> },
  { path: '/shop/staff', label: 'Staff', roles: OWNER_ONLY, element: <StaffPage /> },
  { path: '/shop/reports', label: 'Reports', roles: OWNER_ONLY, element: <ReportsPage /> },
  // ---- Super Admin ----
  { path: '/admin', label: 'Dashboard', roles: ADMIN_ONLY, element: <AdminHomePage /> },
  { path: '/admin/shops', label: 'Shops', roles: ADMIN_ONLY, element: <ShopsPage /> },
  { path: '/admin/shops/:shopId', label: 'Shop', roles: ADMIN_ONLY, element: <ShopDetailPage />, menu: false },
  { path: '/admin/users', label: 'Users', roles: ADMIN_ONLY, element: <UsersPage /> },
  { path: '/admin/orders', label: 'Orders', roles: ADMIN_ONLY, element: <AdminOrdersPage /> },
  { path: '/admin/orders/:orderId', label: 'Order', roles: ADMIN_ONLY, element: <OrderDetailPage admin />, menu: false },
  { path: '/admin/reviews', label: 'Reviews', roles: ADMIN_ONLY, element: <AdminReviewsPage /> },
  { path: '/admin/settings', label: 'Settings', roles: ADMIN_ONLY, element: <SettingsPage /> },
]

/** The menu for one role, in table order. */
export function pagesFor(role: Role): PageDef[] {
  return PAGES.filter((p) => p.menu !== false && p.roles.includes(role))
}

/** May this role open this URL? Used to send the user back where they were after login. */
export function canOpen(pathname: string, role: Role): boolean {
  return PAGES.some((p) => p.roles.includes(role) && matchPath({ path: p.path, end: true }, pathname) !== null)
}
