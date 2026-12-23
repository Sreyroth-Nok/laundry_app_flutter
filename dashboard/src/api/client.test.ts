import { describe, expect, it, vi } from 'vitest'
import { apiError, fakeBackend, makeShop, makeUser, tokens } from '../test/fakeBackend'
import { ApiError, api } from './client'
import { REFRESH_TOKEN_KEY, getAccessToken, getRefreshToken, saveSession, subscribe, type SessionEvent } from './session'

const owner = makeUser('SHOP_OWNER')

describe('api client', () => {
  it('sends the access token and returns the JSON body', async () => {
    const login = tokens(owner)
    saveSession(login)
    const backend = fakeBackend({ 'GET /api/my-shop': { status: 200, body: makeShop() } })

    const shop = await api<{ name: string }>('/api/my-shop')

    expect(shop.name).toBe('Fresh Laundry')
    expect(backend.calls[0].authorization).toBe(`Bearer ${login.access_token}`)
  })

  it('turns the backend error format into ApiError', async () => {
    saveSession(tokens(owner))
    fakeBackend({ 'PUT /api/my-shop': apiError(409, 'CONFLICT', 'Already taken.') })

    const err = await api('/api/my-shop', { method: 'PUT', body: {} }).catch((e: unknown) => e)

    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ status: 409, code: 'CONFLICT', message: 'Already taken.' })
  })

  it('public endpoints send no token', async () => {
    saveSession(tokens(owner))
    const backend = fakeBackend({ 'POST /api/auth/login': { status: 200, body: tokens(owner) } })

    await api('/api/auth/login', { method: 'POST', body: {}, auth: false })

    expect(backend.calls[0].authorization).toBeNull()
  })

  it('refreshes an expired token ONCE for parallel requests, then repeats them', async () => {
    const first = tokens(owner)
    saveSession(first)
    const second = tokens(owner)
    const backend = fakeBackend({
      'GET /api/my-shop': (req) =>
        req.authorization === `Bearer ${second.access_token}`
          ? { status: 200, body: makeShop() }
          : apiError(401, 'TOKEN_EXPIRED'),
      'POST /api/auth/refresh': { status: 200, body: second },
    })

    const results = await Promise.all([api('/api/my-shop'), api('/api/my-shop'), api('/api/my-shop')])

    expect(results).toHaveLength(3)
    const refreshes = backend.callsTo('POST /api/auth/refresh')
    expect(refreshes).toHaveLength(1) // reusing a rotated refresh token would log the user out everywhere
    expect(refreshes[0].body).toEqual({ refresh_token: first.refresh_token })
    expect(getAccessToken()).toBe(second.access_token)
    expect(getRefreshToken()).toBe(second.refresh_token)
  })

  it('after a page reload (no access token yet) it refreshes before the first request', async () => {
    const stored = tokens(owner)
    localStorage.setItem(REFRESH_TOKEN_KEY, stored.refresh_token)
    const fresh = tokens(owner)
    const backend = fakeBackend({
      'POST /api/auth/refresh': { status: 200, body: fresh },
      'GET /api/my-shop': { status: 200, body: makeShop() },
    })

    await api('/api/my-shop')

    expect(backend.calls.map((c) => c.path)).toEqual(['/api/auth/refresh', '/api/my-shop'])
    expect(backend.calls[1].authorization).toBe(`Bearer ${fresh.access_token}`)
  })

  it('ends the session when the refresh token is rejected', async () => {
    saveSession(tokens(owner))
    const events: SessionEvent[] = []
    const unsubscribe = subscribe((e) => events.push(e))
    fakeBackend({
      'GET /api/my-shop': apiError(401, 'TOKEN_EXPIRED'),
      'POST /api/auth/refresh': apiError(401, 'INVALID_REFRESH_TOKEN'),
    })

    const err = await api('/api/my-shop').catch((e: unknown) => e)
    unsubscribe()

    expect(err).toMatchObject({ status: 401, code: 'NOT_AUTHENTICATED' })
    expect(getRefreshToken()).toBeNull()
    expect(getAccessToken()).toBeNull()
    expect(events).toEqual([{ user: null, reason: 'Your session has ended. Please log in again.' }])
  })

  it('logs out with the backend message when the account was suspended', async () => {
    saveSession(tokens(owner))
    const events: SessionEvent[] = []
    const unsubscribe = subscribe((e) => events.push(e))
    fakeBackend({ 'GET /api/my-shop': apiError(403, 'ACCOUNT_SUSPENDED', 'This account has been suspended.') })

    await api('/api/my-shop').catch(() => {})
    unsubscribe()

    expect(getRefreshToken()).toBeNull()
    expect(events).toEqual([{ user: null, reason: 'This account has been suspended.' }])
  })

  it('a network error keeps the session', async () => {
    const login = tokens(owner)
    saveSession(login)
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))

    const err = await api('/api/my-shop').catch((e: unknown) => e)

    expect(err).toMatchObject({ status: 0, code: 'NETWORK_ERROR' })
    expect(getRefreshToken()).toBe(login.refresh_token)
  })

  it('other 403s (e.g. staff on an owner-only endpoint) keep the session', async () => {
    saveSession(tokens(makeUser('SHOP_STAFF')))
    fakeBackend({ 'GET /api/my-shop/staff': apiError(403, 'FORBIDDEN', 'Only the shop owner can do this.') })

    const err = await api('/api/my-shop/staff').catch((e: unknown) => e)

    expect(err).toMatchObject({ code: 'FORBIDDEN' })
    expect(getRefreshToken()).not.toBeNull()
  })
})
