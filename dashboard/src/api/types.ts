// Shapes returned by the WashMate API (backend/app/schemas). Keep them in step with the backend.
// Money, kilograms and coordinates arrive as strings ("1.50") so no precision is lost.
// Datetimes arrive in Cambodia time with the offset ("2026-12-23T09:00:00+07:00").

export type Role = 'CUSTOMER' | 'SHOP_OWNER' | 'SHOP_STAFF' | 'SUPER_ADMIN'
export type UserStatus = 'ACTIVE' | 'SUSPENDED'

export interface User {
  id: number
  name: string
  email: string | null
  phone: string
  role: Role
  status: UserStatus
  created_at: string
}

export interface TokenResponse {
  access_token: string
  refresh_token: string
  token_type: 'bearer'
  /** Access token lifetime in seconds. */
  expires_in: number
  user: User
}

export type ShopStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED'

export interface OpeningHoursDay {
  /** 0 = Monday ... 6 = Sunday */
  day_of_week: number
  is_closed: boolean
  /** "08:00:00", or null when closed */
  open_time: string | null
  close_time: string | null
}

/** GET /api/my-shop: the shop as its owner, its staff and the Super Admin see it. */
export interface Shop {
  id: number
  name: string
  description: string | null
  phone: string
  email: string | null
  address: string
  latitude: string
  longitude: string
  image_url: string | null
  has_document: boolean
  service_radius_km: string
  delivery_fee: string
  min_weight_kg: string
  avg_rating: string
  review_count: number
  status: ShopStatus
  status_reason: string | null
  is_open_now: boolean
  opening_hours: OpeningHoursDay[]
  created_at: string
}

/** POST /api/auth/register-shop (FR-07). Creates the SHOP_OWNER account and a PENDING shop. */
export interface ShopRegisterInput {
  owner: { name: string; phone: string; email: string | null; password: string }
  shop: {
    name: string
    /** null = use the owner's phone */
    phone: string | null
    email: string | null
    description: string | null
    address: string
    latitude: string
    longitude: string
  }
}

/** PUT /api/my-shop: the whole profile form. */
export interface ShopUpdateInput {
  name: string
  description: string | null
  phone: string
  email: string | null
  address: string
  latitude: string
  longitude: string
  service_radius_km: string
  delivery_fee: string
  min_weight_kg: string
}

export interface Service {
  id: number
  name: string
  description: string | null
  price_per_kg: string
  is_active: boolean
}

export interface ServiceInput {
  name: string
  description: string | null
  price_per_kg: string
}

export interface StaffMember {
  user_id: number
  name: string
  phone: string
  email: string | null
  status: UserStatus
  added_at: string
}

export interface StaffInput {
  name: string
  phone: string
  email: string | null
  password: string
}
