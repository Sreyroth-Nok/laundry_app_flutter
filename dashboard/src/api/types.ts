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

// ---------- Orders (backend/app/schemas/order.py) ----------

export type OrderStatus =
  | 'PENDING'
  | 'CONFIRMED'
  | 'CANCELLATION_REQUESTED'
  | 'PICKED_UP'
  | 'PRICE_APPROVAL_PENDING'
  | 'PROCESSING'
  | 'READY_FOR_DELIVERY'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'COMPLETED'
  | 'REJECTED'
  | 'CANCELLED'

export type PaymentStatus = 'PENDING' | 'PAID' | 'CANCELLED' | 'REFUNDED'

export interface Page<T> {
  items: T[]
  total: number
  page: number
  page_size: number
}

export interface OrderSummary {
  id: number
  order_number: string
  status: OrderStatus
  shop_name: string
  customer_name: string
  service_name: string
  estimated_weight: string
  estimated_total: string
  final_total: string | null
  pickup_slot_start: string
  pickup_slot_end: string
  created_at: string
}

/** PRD 5.2: total = max(weight, minimum) x price per kg + delivery fee. */
export interface PriceBreakdown {
  weight_kg: string
  billable_weight_kg: string
  price_per_kg: string
  subtotal: string
  delivery_fee: string
  total: string
}

export interface Party {
  id: number
  name: string
  phone: string
}

export interface OrderAddress {
  address: string
  latitude: string
  longitude: string
}

export interface Payment {
  id: number
  method: 'COD'
  status: PaymentStatus
  amount: string
  paid_at: string | null
}

export interface Order {
  id: number
  order_number: string
  status: OrderStatus
  shop: Party
  customer: Party
  service_id: number
  service_name: string
  estimated_weight: string
  actual_weight: string | null
  estimate: PriceBreakdown
  final: PriceBreakdown | null
  /** final total - estimated total; can be negative */
  price_difference: string | null
  pickup: OrderAddress
  delivery: OrderAddress
  pickup_slot_start: string
  pickup_slot_end: string
  delivery_slot_start: string | null
  delivery_slot_end: string | null
  notes: string | null
  reject_reason: string | null
  cancel_reason: string | null
  payment: Payment | null
  can_review: boolean
  created_at: string
  updated_at: string
}

export interface StatusHistoryEntry {
  from_status: OrderStatus | null
  to_status: OrderStatus
  /** who made the change; null = the system */
  changed_by: string | null
  note: string | null
  created_at: string
}

export interface OrderListParams {
  status?: OrderStatus
  /** booking day (Cambodia), YYYY-MM-DD, both included */
  from?: string
  to?: string
  page?: number
  page_size?: number
}

// ---------- Reviews (FR-49..53) ----------

/** GET /my-shop/reviews: the shop sees every review, including the ones the Super Admin hid. */
export interface ShopReview {
  id: number
  rating: number
  comment: string | null
  /** short form only, e.g. "Sok D." */
  customer_name: string
  order_number: string
  /** hidden by the Super Admin: not shown to customers, not counted in the average */
  is_hidden: boolean
  created_at: string
}

// ---------- Notifications (FR-45..48) ----------

/** Called AppNotification so it doesn't clash with the browser's own Notification type. */
export interface AppNotification {
  id: number
  /** NEW_ORDER, CANCELLATION_REQUESTED, PRICE_APPROVED, NEW_REVIEW, SHOP_APPROVED, ... */
  type: string
  title: string
  message: string
  order_id: number | null
  shop_id: number | null
  is_read: boolean
  created_at: string
}

export interface NotificationListParams {
  unread?: boolean
  page?: number
  page_size?: number
}

// ---------- Shop report (FR-54) ----------

export interface RevenueDay {
  date: string
  paid_orders: number
  revenue: string
}

/**
 * Orders are counted on the day they were BOOKED; money and kg on the day the cash was
 * COLLECTED. revenue_per_day has every day of the range, with "0.00" on quiet days.
 */
export interface ShopReport {
  date_from: string
  date_to: string
  orders_total: number
  /** every status is present, 0 when there were none */
  orders_by_status: Record<OrderStatus, number>
  paid_revenue: string
  completed_orders: number
  kg_processed: string
  revenue_per_day: RevenueDay[]
}

export interface DateRangeParams {
  from: string
  to: string
}

// ---------- Super Admin (PRD 3.4, /api/admin) ----------

/** GET/PUT /admin/settings. Percent as a string with one decimal ("20.0"), like money. */
export interface PlatformSettings {
  /** A final price MORE than this % above the estimate needs the customer's approval (PRD 5.3). */
  price_approval_threshold_pct: string
  /** null while every value is still the default */
  updated_at: string | null
}

export interface ShopOwner {
  id: number
  name: string
  phone: string
  email: string | null
  status: UserStatus
}

/** GET /admin/shops/{id}: the shop, its owner and how many services are on. */
export interface AdminShop extends Shop {
  owner: ShopOwner
  active_service_count: number
}

export interface AdminShopSummary {
  id: number
  name: string
  address: string
  status: ShopStatus
  owner_name: string
  owner_phone: string
  created_at: string
}

/** approve / reject (reason) a PENDING shop; suspend (reason) an APPROVED one; reactivate a SUSPENDED one. */
export type ShopAction = 'approve' | 'reject' | 'suspend' | 'reactivate'

export interface AdminShopListParams {
  status?: ShopStatus
  /** part of the shop name */
  q?: string
  page?: number
  page_size?: number
}

export interface AdminUser {
  id: number
  name: string
  phone: string
  email: string | null
  role: Role
  status: UserStatus
  /** the shop they own or work for */
  shop_id: number | null
  shop_name: string | null
  created_at: string
}

export interface AdminUserListParams {
  role?: Role
  status?: UserStatus
  /** name, email or phone */
  q?: string
  page?: number
  page_size?: number
}

export interface AdminOrderListParams extends OrderListParams {
  shop_id?: number
  /** part of an order number */
  q?: string
}

export interface AdminReview {
  id: number
  rating: number
  comment: string | null
  shop_id: number
  shop_name: string
  customer_id: number
  customer_name: string
  order_number: string
  is_hidden: boolean
  created_at: string
}

export interface AdminReviewListParams {
  shop_id?: number
  hidden?: boolean
  /** e.g. 2 = only 1- and 2-star reviews */
  max_rating?: number
  page?: number
  page_size?: number
}

/**
 * FR-55. Orders and order value count on the booking day; order value = final price if weighed,
 * else the estimate, without rejected and cancelled orders. Paid revenue counts on the cash day.
 * Shop counts and customers_total are for all time; new_customers is within the range.
 */
export interface AdminDashboard {
  date_from: string
  date_to: string
  shops_by_status: Record<ShopStatus, number>
  customers_total: number
  new_customers: number
  orders_total: number
  orders_by_status: Record<OrderStatus, number>
  order_value: string
  paid_revenue: string
  value_per_day: { date: string; orders: number; value: string }[]
}
