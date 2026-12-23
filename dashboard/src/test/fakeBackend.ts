// A tiny fake of the WashMate API for tests: replaces global fetch, records every call,
// and answers from a table of "METHOD /path" -> response (or a function computing one).

import { vi } from 'vitest'
import type { Role, Shop, TokenResponse, User } from '../api/types'

export interface FakeRequest {
  method: string
  path: string
  /** "?status=PENDING&page=2", or "" */
  search: string
  body: unknown
  authorization: string | null
}

export interface FakeResponse {
  status: number
  body?: unknown
  /** A non-JSON body (e.g. a file download), sent as-is with `contentType`. */
  raw?: BodyInit
  contentType?: string
}

export type Route = FakeResponse | ((req: FakeRequest) => FakeResponse)

export function apiError(status: number, code: string, message = code): FakeResponse {
  return { status, body: { error: { code, message } } }
}

/** Answers every test gets unless a table overrides them (the layout asks for these on every page). */
const DEFAULT_ROUTES: Record<string, Route> = {
  'GET /api/notifications/unread-count': { status: 200, body: { unread: 0 } },
}

/**
 * `tables` are read at request time, so routes added later (e.g. for an order created during the
 * test) work. When several tables have the same route, the LAST one wins (overrides).
 */
export function fakeBackend(...tables: Array<Record<string, Route>>) {
  const calls: FakeRequest[] = []
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost')
    const headers = new Headers(init?.headers)
    const req: FakeRequest = {
      method: init?.method ?? 'GET',
      path: url.pathname,
      search: url.search,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body,
      authorization: headers.get('Authorization'),
    }
    calls.push(req)
    const key = `${req.method} ${req.path}`
    const route = [DEFAULT_ROUTES, ...tables].reverse().find((table) => key in table)?.[key]
    const res: FakeResponse = !route
      ? apiError(404, 'NOT_FOUND', `No fake route for ${req.method} ${req.path}`)
      : typeof route === 'function'
        ? route(req)
        : route
    if (res.status === 204) return new Response(null, { status: 204 })
    if (res.raw !== undefined) {
      return new Response(res.raw, { status: res.status, headers: { 'Content-Type': res.contentType ?? 'application/octet-stream' } })
    }
    return new Response(JSON.stringify(res.body ?? null), {
      status: res.status,
      headers: { 'Content-Type': 'application/json' },
    })
  })
  vi.stubGlobal('fetch', fetchMock)
  return {
    calls,
    /** Calls to one endpoint, e.g. callsTo('POST /api/auth/refresh'). */
    callsTo: (key: string) => calls.filter((c) => `${c.method} ${c.path}` === key),
  }
}

// ---------- Sample data ----------

export function makeUser(role: Role, overrides: Partial<User> = {}): User {
  return {
    id: { CUSTOMER: 1, SHOP_OWNER: 2, SHOP_STAFF: 3, SUPER_ADMIN: 4 }[role],
    name: { CUSTOMER: 'Dara', SHOP_OWNER: 'Sokha', SHOP_STAFF: 'Vanna', SUPER_ADMIN: 'Admin' }[role],
    email: null,
    phone: '+85512345678',
    role,
    status: 'ACTIVE',
    created_at: '2026-12-22T09:00:00+07:00',
    ...overrides,
  }
}

let tokenCounter = 0

export function tokens(user: User): TokenResponse {
  tokenCounter += 1
  return {
    access_token: `access-${tokenCounter}`,
    refresh_token: `refresh-${tokenCounter}-${'x'.repeat(20)}`,
    token_type: 'bearer',
    expires_in: 900,
    user,
  }
}

export function makeShop(overrides: Partial<Shop> = {}): Shop {
  return {
    id: 10,
    name: 'Fresh Laundry',
    description: null,
    phone: '+85512000111',
    email: null,
    address: 'Street 271, Phnom Penh',
    latitude: '11.5564000',
    longitude: '104.9282000',
    image_url: null,
    has_document: true,
    service_radius_km: '5.00',
    delivery_fee: '1.00',
    min_weight_kg: '3.00',
    avg_rating: '0.00',
    review_count: 0,
    status: 'APPROVED',
    status_reason: null,
    is_open_now: true,
    opening_hours: [],
    created_at: '2026-12-22T09:00:00+07:00',
    ...overrides,
  }
}
