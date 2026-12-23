import type { RouteObject } from 'react-router'
import { RequireAuth, RequireRole } from '../auth/guards'
import { AppLayout } from '../layout/AppLayout'
import { HomeRedirect } from '../pages/HomeRedirect'
import { LoginPage } from '../pages/LoginPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { ForgotPasswordPage } from '../pages/password/ForgotPasswordPage'
import { ResetPasswordPage } from '../pages/password/ResetPasswordPage'
import { RegisterShopPage } from '../pages/register/RegisterShopPage'
import { PAGES } from './pages'

//   /login, /register      public
//   /forgot-password, /reset-password  public
//   (layout)               must be logged in -> sidebar + header
//     /                    -> /shop or /admin depending on the role
//     /shop/..., /admin/.. each page checks its roles (PAGES table)
//     *                    not found
export const routes: RouteObject[] = [
  { path: '/login', element: <LoginPage /> },
  { path: '/register', element: <RegisterShopPage /> },
  { path: '/forgot-password', element: <ForgotPasswordPage /> },
  { path: '/reset-password', element: <ResetPasswordPage /> },
  {
    element: (
      <RequireAuth>
        <AppLayout />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <HomeRedirect /> },
      ...PAGES.map((page) => ({
        path: page.path,
        element: <RequireRole roles={page.roles}>{page.element}</RequireRole>,
      })),
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]
