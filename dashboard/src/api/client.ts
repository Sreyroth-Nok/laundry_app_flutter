// The one place that talks HTTP to the backend.
//
//   api('/api/my-shop')                      GET with the access token
//   api('/api/x', { method: 'PUT', body })   JSON body
//   api('/api/x', { body: formData })        file upload (multipart)
//   api('/api/auth/login', { auth: false })  public endpoint, no token
//
// Every error becomes an ApiError with the backend's code and message
// ({"error": {"code", "message"}}), so screens can show `error.message` directly.
//
// When the access token has expired (401 TOKEN_EXPIRED), the client gets a new one with the refresh
// token and repeats the request once. The page never notices.

import { clearSession, getAccessToken, getRefreshToken, saveSession } from './session'
import type { TokenResponse } from './types'

const BASE_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')

/**
 * A file the API serves, e.g. a shop photo "/uploads/shops/1/a.jpg". With VITE_API_URL set (the
 * dashboard and the API on different domains) the path must point at the API, not at the dashboard.
 */
export function fileUrl(path: string, base: string = BASE_URL): string {
  return /^https?:\/\//.test(path) ? path : base + path
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details?: unknown

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  /** A plain object is sent as JSON; FormData is sent as multipart. */
  body?: unknown
  /** false = public endpoint: no token, no refresh. Default true. */
  auth?: boolean
  signal?: AbortSignal
  headers?: Record<string, string>
  /** 'blob' for file downloads (e.g. the private business document). Default 'json'. */
  responseType?: 'json' | 'blob'
}

const SESSION_ENDED = 'Your session has ended. Please log in again.'

async function send<T>(path: string, opts: RequestOptions, token: string | null): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json', ...opts.headers }
  let body: BodyInit | undefined
  if (opts.body instanceof FormData) {
    body = opts.body // the browser sets the multipart Content-Type with its boundary
  } else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(opts.body)
  }
  if (token) headers.Authorization = `Bearer ${token}`

  let res: Response
  try {
    res = await fetch(BASE_URL + path, {
      method: opts.method ?? (body === undefined ? 'GET' : 'POST'),
      headers,
      body,
      signal: opts.signal,
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server. Check your connection and try again.')
  }

  if (res.status === 204) return undefined as T
  if (res.ok && opts.responseType === 'blob') return (await res.blob()) as T
  const data: unknown = await res.json().catch(() => null)
  if (!res.ok) {
    const error = (data as { error?: { code?: string; message?: string; details?: unknown } } | null)?.error
    throw new ApiError(
      res.status,
      error?.code ?? `HTTP_${res.status}`,
      error?.message ?? `Request failed (${res.status}).`,
      error?.details,
    )
  }
  return data as T
}

// ---------- Refreshing the access token ----------
//
// The backend rotates the refresh token on every use, and if an OLD one is used again it assumes
// the token was stolen and logs the user out everywhere. So two refreshes must never use the same
// token at the same time:
//   - in one tab, every caller shares the same in-flight promise;
//   - across tabs, a Web Lock makes tabs take turns, and each reads the newest token from
//     localStorage inside the lock.

let inflight: Promise<TokenResponse | null> | null = null

/** Get a new access token. Resolves to null when there is no valid login (the session is cleared). */
export function refreshSession(): Promise<TokenResponse | null> {
  inflight ??= withCrossTabLock(doRefresh).finally(() => {
    inflight = null
  })
  return inflight
}

async function doRefresh(): Promise<TokenResponse | null> {
  const refreshToken = getRefreshToken()
  if (!refreshToken) return null
  try {
    const res = await send<TokenResponse>(
      '/api/auth/refresh',
      { method: 'POST', body: { refresh_token: refreshToken } },
      null,
    )
    saveSession(res)
    return res
  } catch (err) {
    // 4xx: the token is expired, revoked or the account is suspended -> logged out.
    // Network or 5xx errors keep the session; the caller may try again later.
    if (err instanceof ApiError && err.status >= 400 && err.status < 500) {
      clearSession(err.code === 'ACCOUNT_SUSPENDED' ? err.message : SESSION_ENDED)
      return null
    }
    throw err
  }
}

function withCrossTabLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
  return locks ? locks.request('washmate-token-refresh', fn) : fn()
}

// ---------- Requests ----------

export async function api<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  if (opts.auth === false) return send<T>(path, opts, null)

  if (!getAccessToken() && !(await refreshSession())) {
    throw new ApiError(401, 'NOT_AUTHENTICATED', SESSION_ENDED)
  }

  try {
    return await send<T>(path, opts, getAccessToken())
  } catch (err) {
    if (!(err instanceof ApiError)) throw err
    if (err.status === 401 && err.code === 'TOKEN_EXPIRED') {
      if (await refreshSession()) return send<T>(path, opts, getAccessToken())
      throw new ApiError(401, 'NOT_AUTHENTICATED', SESSION_ENDED)
    }
    if (err.status === 401) clearSession(SESSION_ENDED)
    if (err.code === 'ACCOUNT_SUSPENDED') clearSession(err.message)
    throw err
  }
}
