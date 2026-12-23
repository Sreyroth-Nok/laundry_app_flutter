// Keeps React's idea of "who is logged in" in step with the session (src/api/session.ts).
//
// Page load:   refresh token in localStorage? -> POST /auth/refresh -> logged in again (or not).
// Login:       POST /auth/login -> refuse customers -> save the session.
// Logout:      forget the session here first, then revoke the refresh token on the server.
// Other tabs:  logging out in one tab logs out all tabs (the "storage" event).
//
// Whenever the user changes (logout, or a different account), the query cache is cleared so one
// user's data is never shown to the next.

import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ApiError, refreshSession } from '../api/client'
import { authApi } from '../api/endpoints'
import { REFRESH_TOKEN_KEY, clearSession, getRefreshToken, saveSession, subscribe } from '../api/session'
import type { User } from '../api/types'
import { AuthContext, type AuthState, type AuthValue } from './context'
import { isDashboardRole } from './roles'

export const CUSTOMER_MESSAGE = 'Customer accounts use the WashMate mobile app. This dashboard is for shops.'

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [state, setState] = useState<AuthState>(() =>
    getRefreshToken() ? { status: 'loading' } : { status: 'anonymous' },
  )
  const userIdRef = useRef<number | null>(null)

  // Session changes (login, refresh, logout, expiry, suspension) -> React state.
  useEffect(
    () =>
      subscribe((event) => {
        const newId = event.user?.id ?? null
        if (newId !== userIdRef.current) queryClient.clear()
        userIdRef.current = newId
        setState(event.user ? { status: 'authenticated', user: event.user } : { status: 'anonymous', notice: event.reason })
      }),
    [queryClient],
  )

  /** Ask the backend who we are, using the stored refresh token. The answer arrives via subscribe(). */
  const startRestore = useCallback(() => {
    refreshSession()
      .then((res) => {
        // res === null: clearSession() already moved us to 'anonymous' (or there was no token).
        if (!res) setState((s) => (s.status === 'loading' ? { status: 'anonymous' } : s))
      })
      .catch(() => setState({ status: 'unreachable' }))
  }, [])

  const restore = useCallback(() => {
    setState({ status: 'loading' })
    startRestore()
  }, [startRestore])

  // Restore the login once on page load. The state already starts as 'loading' when a token exists.
  // (StrictMode runs this twice in development; both calls share one refresh request.)
  useEffect(() => {
    if (getRefreshToken()) startRestore()
  }, [startRestore])

  // Another tab logged out (token removed) or logged in (token added while we are logged out).
  useEffect(() => {
    function onStorage(e: StorageEvent) {
      if (e.key !== REFRESH_TOKEN_KEY && e.key !== null) return
      if (e.newValue === null) clearSession()
      else if (userIdRef.current === null) restore()
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [restore])

  const login = useCallback(async (identifier: string, password: string): Promise<User> => {
    const res = await authApi.login(identifier, password)
    if (!isDashboardRole(res.user.role)) {
      // Don't leave a valid refresh token behind for an account that can't use the dashboard.
      authApi.logout(res.refresh_token).catch(() => {})
      throw new ApiError(403, 'WRONG_APP', CUSTOMER_MESSAGE)
    }
    saveSession(res)
    return res.user
  }, [])

  const logout = useCallback(async () => {
    const refreshToken = getRefreshToken()
    clearSession()
    if (refreshToken) await authApi.logout(refreshToken).catch(() => {}) // best effort
  }, [])

  const value = useMemo<AuthValue>(
    () => ({
      state,
      user: state.status === 'authenticated' ? state.user : null,
      login,
      logout,
      retry: restore,
    }),
    [state, login, logout, restore],
  )

  return <AuthContext value={value}>{children}</AuthContext>
}
