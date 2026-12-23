// A fake backend WITH STATE for the shop-setup screens: a logged-in owner, their shop, its
// services and staff. Changes made through the API are kept, so lists update like the real thing.
// The rules copied here are the ones the screens rely on (backend/app/services/*).

import { REFRESH_TOKEN_KEY } from '../api/session'
import type { Service, Shop, StaffMember } from '../api/types'
import { apiError, fakeBackend, makeShop, makeUser, tokens, type FakeRequest, type Route } from './fakeBackend'

export interface ShopState {
  shop: Shop
  services: Service[]
  staff: StaffMember[]
}

export function fakeShopBackend(initial: Partial<ShopState> = {}, extraRoutes: Record<string, Route> = {}) {
  const state: ShopState = {
    shop: initial.shop ?? makeShop(),
    services: initial.services ?? [],
    staff: initial.staff ?? [],
  }
  let nextId = 100

  const service = (req: FakeRequest) => state.services.find((s) => req.path.includes(`/services/${s.id}`))

  const routes: Record<string, Route> = {
    'POST /api/auth/refresh': () => ({ status: 200, body: tokens(makeUser('SHOP_OWNER')) }),
    'GET /api/my-shop': () => ({ status: 200, body: state.shop }),
    'PUT /api/my-shop': (req) => {
      state.shop = { ...state.shop, ...(req.body as object) }
      return { status: 200, body: state.shop }
    },
    'PUT /api/my-shop/opening-hours': (req) => {
      const { days } = req.body as { days: Shop['opening_hours'] }
      state.shop = {
        ...state.shop,
        opening_hours: days.map((d) => ({
          ...d,
          open_time: d.open_time && `${d.open_time}:00`,
          close_time: d.close_time && `${d.close_time}:00`,
        })),
      }
      return { status: 200, body: state.shop }
    },
    'POST /api/my-shop/resubmit': () => {
      if (state.shop.status !== 'REJECTED') return apiError(409, 'INVALID_SHOP_STATUS_CHANGE')
      state.shop = { ...state.shop, status: 'PENDING', status_reason: null }
      return { status: 200, body: state.shop }
    },
    'POST /api/my-shop/image': () => {
      state.shop = { ...state.shop, image_url: `/uploads/shops/10/photo-${nextId++}.jpg` }
      return { status: 200, body: state.shop }
    },
    'POST /api/my-shop/document': () => {
      state.shop = { ...state.shop, has_document: true }
      return { status: 200, body: state.shop }
    },
    'GET /api/my-shop/document': () => ({ status: 200, raw: 'jpeg-bytes', contentType: 'image/jpeg' }),

    'GET /api/my-shop/services': () => ({ status: 200, body: state.services }),
    'POST /api/my-shop/services': (req) => {
      const body = req.body as Omit<Service, 'id' | 'is_active'>
      if (state.services.some((s) => s.name.toLowerCase() === body.name.toLowerCase())) {
        return apiError(409, 'SERVICE_NAME_TAKEN', 'This shop already has a service with that name.')
      }
      const created: Service = { id: nextId++, is_active: true, ...body }
      state.services = [...state.services, created]
      registerService(created)
      return { status: 201, body: created }
    },
    'GET /api/my-shop/staff': () => ({ status: 200, body: state.staff }),
    'POST /api/my-shop/staff': (req) => {
      const body = req.body as { name: string; phone: string; email: string | null }
      const member: StaffMember = {
        user_id: nextId++,
        name: body.name,
        phone: '+855' + body.phone.replace(/\D/g, '').replace(/^0/, ''),
        email: body.email,
        status: 'ACTIVE',
        added_at: '2026-12-22T10:00:00+07:00',
      }
      state.staff = [...state.staff, member]
      registerStaff(member)
      return { status: 201, body: member }
    },
  }

  // Routes with an id in the path (/services/{id}, /staff/{id}), for every item, also ones created
  // during the test. fakeBackend reads `routes` at call time, so routes added later work.
  function registerService(s: Service) {
    routes[`PUT /api/my-shop/services/${s.id}`] ??= (req) => {
      const found = service(req)!
      Object.assign(found, req.body as object)
      return { status: 200, body: found }
    }
    routes[`PATCH /api/my-shop/services/${s.id}/active`] ??= (req) => {
      const found = service(req)!
      found.is_active = (req.body as { is_active: boolean }).is_active
      return { status: 200, body: found }
    }
  }
  function registerStaff(m: StaffMember) {
    routes[`DELETE /api/my-shop/staff/${m.user_id}`] ??= () => {
      state.staff = state.staff.filter((x) => x.user_id !== m.user_id)
      return { status: 204 }
    }
  }
  state.services.forEach(registerService)
  state.staff.forEach(registerStaff)

  // Pretend the owner logged in earlier.
  localStorage.setItem(REFRESH_TOKEN_KEY, 'stored-refresh-token-xxxxxxxxxxxx')
  // extraRoutes is passed by reference (not copied), so routes its owner adds later still work.
  return { state, ...fakeBackend(routes, extraRoutes) }
}

export function makeService(overrides: Partial<Service> = {}): Service {
  return { id: 1, name: 'Normal washing', description: null, price_per_kg: '1.00', is_active: true, ...overrides }
}

export function makeStaff(overrides: Partial<StaffMember> = {}): StaffMember {
  return {
    user_id: 3,
    name: 'Vanna',
    phone: '+85511222333',
    email: null,
    status: 'ACTIVE',
    added_at: '2026-12-20T09:00:00+07:00',
    ...overrides,
  }
}

export const WEEK_OPEN_8_TO_18: Shop['opening_hours'] = Array.from({ length: 7 }, (_, day) => ({
  day_of_week: day,
  is_closed: false,
  open_time: '08:00:00',
  close_time: '18:00:00',
}))
