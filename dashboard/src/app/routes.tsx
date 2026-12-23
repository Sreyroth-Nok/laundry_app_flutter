import { Suspense, type ReactNode } from 'react'
import type { RouteObject } from 'react-router'
import { RequireAuth, RequireRole } from '../auth/guards'
import { FullPage, Spinner } from '../components/ui'
import { AppLayout } from '../layout/AppLayout'
import { HomeRedirect } from '../pages/HomeRedirect'
import { LoginPage } from '../pages/LoginPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { page, PAGES } from './pages'
import { RouteError } from './RouteError'

// Login is in the first download (most visits start there); the other public pages load on demand.
const RegisterShopPage = page(() => import('../pages/register/RegisterShopPage'), 'RegisterShopPage')
const ForgotPasswordPage = page(() => import('../pages/password/ForgotPasswordPage'), 'ForgotPasswordPage')
const ResetPasswordPage = page(() => import('../pages/password/ResetPasswordPage'), 'ResetPasswordPage')

const publicPage = (element: ReactNode) => (
  <Suspense fallback={<FullPage><Spinner /></FullPage>}>{element}</Suspense>
)

//   /login, /register      public
//   /forgot-password, /reset-password  public
//   (layout)               must be logged in -> sidebar + header
//     /                    -> /shop or /admin depending on the role
//     /shop/..., /admin/.. each page checks its roles (PAGES table)
//     *                    not found
// A page that crashes shows RouteError: inside the layout (menu still there) for logged-in pages,
// full screen for the public ones.
export const routes: RouteObject[] = [
  { path: '/login', element: <LoginPage />, errorElement: <RouteError /> },
  { path: '/register', element: publicPage(<RegisterShopPage />), errorElement: <RouteError /> },
  { path: '/forgot-password', element: publicPage(<ForgotPasswordPage />), errorElement: <RouteError /> },
  { path: '/reset-password', element: publicPage(<ResetPasswordPage />), errorElement: <RouteError /> },
  {
    errorElement: <RouteError />,
    element: (
      <RequireAuth>
        <AppLayout />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <HomeRedirect /> },
      ...PAGES.map((def) => ({
        path: def.path,
        element: <RequireRole roles={def.roles}>{def.element}</RequireRole>,
        errorElement: <RouteError />,
      })),
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]
