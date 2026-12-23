// Where the login lives in the browser.
//
// - The access token (15 minutes) is kept only in memory. A page reload forgets it, and that's fine:
//   the refresh token gets a new one.
// - The refresh token (30 days) is kept in localStorage so the user stays logged in across reloads
//   and tabs. The backend rotates it on every refresh and detects reuse.
//
// Other code never touches localStorage directly: it calls these functions, and the AuthProvider
// listens with subscribe() to keep React in step.

import type { TokenResponse, User } from './types'

export const REFRESH_TOKEN_KEY = 'washmate.refreshToken'

export type SessionEvent = { user: User } | { user: null; reason?: string }
type Listener = (event: SessionEvent) => void

let accessToken: string | null = null
const listeners = new Set<Listener>()

function emit(event: SessionEvent): void {
  for (const listener of listeners) listener(event)
}

function storage(): Storage | null {
  try {
    return window.localStorage
  } catch {
    return null // storage disabled: the login then lasts only until the page is reloaded
  }
}

export function getAccessToken(): string | null {
  return accessToken
}

export function getRefreshToken(): string | null {
  return storage()?.getItem(REFRESH_TOKEN_KEY) ?? null
}

/** Called after login and after every refresh. */
export function saveSession(res: TokenResponse): void {
  accessToken = res.access_token
  storage()?.setItem(REFRESH_TOKEN_KEY, res.refresh_token)
  emit({ user: res.user })
}

/** Forget the login. `reason` is shown on the login page (e.g. "This account has been suspended."). */
export function clearSession(reason?: string): void {
  const hadSession = accessToken !== null || getRefreshToken() !== null
  accessToken = null
  storage()?.removeItem(REFRESH_TOKEN_KEY)
  if (hadSession) emit({ user: null, reason })
}

export function subscribe(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
