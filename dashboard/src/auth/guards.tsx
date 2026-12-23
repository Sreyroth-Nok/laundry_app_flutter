// Route guards. They decide what the browser SHOWS; the backend still checks every request
// (a staff member who types /shop/staff gets this page, and the API would refuse them anyway).

import type { ReactNode } from 'react'
import { Link, Navigate, useLocation } from 'react-router'
import type { Role } from '../api/types'
import { Button, FullPage, Spinner } from '../components/ui'
import { useAuth } from './context'
import { homePath } from './roles'

/** Logged in, or redirect to /login (remembering where the user wanted to go). */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { state, retry } = useAuth()
  const location = useLocation()

  if (state.status === 'loading') {
    return (
      <FullPage>
        <Spinner label="Signing you in…" />
      </FullPage>
    )
  }
  if (state.status === 'unreachable') {
    return (
      <FullPage>
        <div className="max-w-sm text-center">
          <p className="font-medium text-slate-900">Cannot reach the WashMate server.</p>
          <p className="mt-1 text-sm text-slate-500">Check your connection, then try again.</p>
          <Button className="mt-4" onClick={retry}>
            Try again
          </Button>
        </div>
      </FullPage>
    )
  }
  if (state.status === 'anonymous') {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  }
  return children
}

/** Only these roles may see the page. */
export function RequireRole({ roles, children }: { roles: readonly Role[]; children: ReactNode }) {
  const { user } = useAuth()
  if (!user) return <Navigate to="/login" replace />
  if (!roles.includes(user.role)) return <NotAllowed home={homePath(user.role)} />
  return children
}

function NotAllowed({ home }: { home: string }) {
  return (
    <div className="mx-auto mt-16 max-w-md text-center">
      <h1 className="text-xl font-semibold text-slate-900">You don’t have access to this page</h1>
      <p className="mt-2 text-sm text-slate-500">This page is for a different role.</p>
      <Link to={home} className="mt-4 inline-block text-sm font-medium text-brand-700 hover:underline">
        Go to your dashboard
      </Link>
    </div>
  )
}
