import { createContext, useContext } from 'react'
import type { User } from '../api/types'

export type AuthState =
  /** Page just loaded and a refresh token exists: asking the backend who we are. */
  | { status: 'loading' }
  /** The backend could not be reached while restoring the login. */
  | { status: 'unreachable' }
  | { status: 'anonymous'; notice?: string }
  | { status: 'authenticated'; user: User }

export interface AuthValue {
  state: AuthState
  /** The logged-in user, or null. */
  user: User | null
  /** Throws ApiError on failure (wrong password, customer account, rate limited...). */
  login: (identifier: string, password: string) => Promise<User>
  logout: () => Promise<void>
  /** Try restoring the login again after 'unreachable'. */
  retry: () => void
}

export const AuthContext = createContext<AuthValue | null>(null)

export function useAuth(): AuthValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>')
  return value
}

/** For screens that are only rendered behind <RequireAuth>. */
export function useUser(): User {
  const { user } = useAuth()
  if (!user) throw new Error('useUser called without a logged-in user')
  return user
}
