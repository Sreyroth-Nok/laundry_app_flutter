// The frame around every logged-in page: sidebar menu (built from PAGES for the user's role),
// a top bar with the notification bell, the user and "Log out", and the shop status banner for shop users.

import { Suspense, useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, matchPath, useLocation, useNavigate } from 'react-router'
import { useAdminShopCount } from '../api/adminQueries'
import { useOrdersNeedingAttention } from '../api/orderQueries'
import { PAGES, pagesFor } from '../app/pages'
import { useDocumentTitle } from '../lib/documentTitle'
import { useAuth, useUser } from '../auth/context'
import { ROLE_LABELS, SHOP_ROLES } from '../auth/roles'
import { Brand } from '../components/Brand'
import { cx } from '../components/cx'
import { Alert, Button, Spinner } from '../components/ui'
import { readFlash } from './flash'
import { NotificationBell } from './NotificationBell'
import { ShopStatusBanner } from './ShopStatusBanner'

export function AppLayout() {
  const user = useUser()
  const { logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const flash = readFlash(location.state)
  const [menuOpen, setMenuOpen] = useState(false)
  const isShopUser = SHOP_ROLES.includes(user.role)
  // What needs acting on, checked every 30 s and shown on the menu and in the tab title:
  // for a shop, new bookings + cancellation requests (FR-30); for the Super Admin, shops waiting
  // for approval.
  const orders = useOrdersNeedingAttention({ enabled: isShopUser })
  const pendingShops = useAdminShopCount('PENDING', { enabled: user.role === 'SUPER_ADMIN' }).data ?? 0
  const attention = isShopUser
    ? { path: '/shop/orders', count: orders.total, text: 'need attention' }
    : { path: '/admin/shops', count: pendingShops, text: 'waiting for approval' }

  const current = PAGES.find((p) => matchPath({ path: p.path, end: true }, location.pathname))
  useDocumentTitle(current?.label ?? (location.pathname === '/' ? null : 'Page not found'), attention.count)

  // After moving to another page, put the keyboard focus at the start of the page (not left on the
  // menu link), so a screen reader reads the new page. Not on the first load: the browser starts there.
  const mainRef = useRef<HTMLElement>(null)
  const firstPath = useRef(location.pathname)
  useEffect(() => {
    if (location.pathname !== firstPath.current) {
      firstPath.current = ''
      mainRef.current?.focus({ preventScroll: true })
    }
  }, [location.pathname])

  async function handleLogout() {
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="min-h-svh bg-slate-50 lg:flex">
      <a href="#main" className="sr-only rounded-lg bg-white px-4 py-2 text-sm font-medium text-brand-800 shadow focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50">
        Skip to main content
      </a>
      <aside
        className="border-b border-slate-200 bg-white lg:sticky lg:top-0 lg:h-svh lg:w-60 lg:shrink-0 lg:border-r lg:border-b-0"
      >
        <div className="flex items-center justify-between px-5 py-4">
          <Brand subtitle={isShopUser ? 'Shop dashboard' : 'Platform admin'} />
          <Button
            variant="ghost"
            className="lg:hidden"
            aria-expanded={menuOpen}
            aria-controls="main-menu"
            onClick={() => setMenuOpen((open) => !open)}
          >
            Menu
          </Button>
        </div>
        <nav id="main-menu" aria-label="Main" className={cx('px-3 pb-4', !menuOpen && 'hidden lg:block')}>
          <ul className="space-y-1">
            {pagesFor(user.role).map((page) => (
              <li key={page.path}>
                <NavLink
                  to={page.path}
                  end={page.path === '/shop' || page.path === '/admin'} // so Orders stays lit on /shop/orders/12
                  onClick={() => setMenuOpen(false)}
                  className={({ isActive }) =>
                    cx(
                      'flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium',
                      isActive ? 'bg-brand-50 text-brand-800' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                    )
                  }
                >
                  {page.label}
                  {page.path === attention.path && attention.count > 0 && (
                    <span className="ml-2 rounded-full bg-red-600 px-2 py-0.5 text-xs font-semibold text-white">
                      <span aria-hidden>{attention.count}</span>
                      <span className="sr-only">, {attention.count} {attention.text}</span>
                    </span>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="flex items-center justify-end gap-4 border-b border-slate-200 bg-white px-6 py-3">
          <NotificationBell />
          <div className="text-right text-sm">
            <p className="font-medium text-slate-900">{user.name}</p>
            <p className="text-slate-500">{ROLE_LABELS[user.role]}</p>
          </div>
          <Button variant="secondary" onClick={handleLogout}>
            Log out
          </Button>
        </header>
        <main id="main" ref={mainRef} tabIndex={-1} className="mx-auto max-w-6xl px-4 py-6 outline-none sm:px-6 sm:py-8">
          {flash && (
            <div className="mb-6">
              <Alert tone={flash.tone} title={flash.title}>
                {flash.lines && (
                  <ul className="list-disc pl-5">
                    {flash.lines.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                )}
              </Alert>
            </div>
          )}
          {isShopUser && <ShopStatusBanner />}
          {/* Pages load on demand (app/pages.tsx): a spinner while one arrives. */}
          <Suspense fallback={<Spinner />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  )
}
