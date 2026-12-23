// The frame around every logged-in page: sidebar menu (built from PAGES for the user's role),
// a top bar with the user and "Log out", and the shop status banner for shop users.

import { useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { pagesFor } from '../app/pages'
import { useAuth, useUser } from '../auth/context'
import { ROLE_LABELS, SHOP_ROLES } from '../auth/roles'
import { Brand } from '../components/Brand'
import { cx } from '../components/cx'
import { Alert, Button } from '../components/ui'
import { readFlash } from './flash'
import { ShopStatusBanner } from './ShopStatusBanner'

export function AppLayout() {
  const user = useUser()
  const { logout } = useAuth()
  const navigate = useNavigate()
  const flash = readFlash(useLocation().state)
  const [menuOpen, setMenuOpen] = useState(false)
  const isShopUser = SHOP_ROLES.includes(user.role)

  async function handleLogout() {
    await logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="min-h-svh bg-slate-50 lg:flex">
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
                  end
                  onClick={() => setMenuOpen(false)}
                  className={({ isActive }) =>
                    cx(
                      'block rounded-lg px-3 py-2 text-sm font-medium',
                      isActive ? 'bg-brand-50 text-brand-800' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                    )
                  }
                >
                  {page.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="flex items-center justify-end gap-4 border-b border-slate-200 bg-white px-6 py-3">
          <div className="text-right text-sm">
            <p className="font-medium text-slate-900">{user.name}</p>
            <p className="text-slate-500">{ROLE_LABELS[user.role]}</p>
          </div>
          <Button variant="secondary" onClick={handleLogout}>
            Log out
          </Button>
        </header>
        <main className="mx-auto max-w-6xl px-6 py-8">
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
          <Outlet />
        </main>
      </div>
    </div>
  )
}
