// One small function per backend endpoint. Screens call these, never fetch() directly.

import { api } from './client'
import type {
  AdminDashboard,
  AdminOrderListParams,
  AdminReview,
  AdminReviewListParams,
  AdminShop,
  AdminShopListParams,
  AdminShopSummary,
  AdminUser,
  AdminUserListParams,
  AppNotification,
  DateRangeParams,
  NotificationListParams,
  OpeningHoursDay,
  Order,
  OrderListParams,
  OrderStatus,
  OrderSummary,
  Page,
  PlatformSettings,
  Service,
  ServiceInput,
  Shop,
  ShopAction,
  ShopRegisterInput,
  ShopReport,
  ShopReview,
  ShopUpdateInput,
  StaffInput,
  StaffMember,
  StatusHistoryEntry,
  TokenResponse,
  User,
} from './types'

export const authApi = {
  login: (identifier: string, password: string) =>
    api<TokenResponse>('/api/auth/login', { method: 'POST', body: { identifier, password }, auth: false }),
  logout: (refreshToken: string) =>
    api<void>('/api/auth/logout', { method: 'POST', body: { refresh_token: refreshToken }, auth: false }),
  me: () => api<User>('/api/auth/me'),
  registerShop: (data: ShopRegisterInput) =>
    api<TokenResponse>('/api/auth/register-shop', { method: 'POST', body: data, auth: false }),
  forgotPassword: (email: string) =>
    api<{ message: string }>('/api/auth/password/forgot', { method: 'POST', body: { email }, auth: false }),
  resetPassword: (email: string, code: string, newPassword: string) =>
    api<void>('/api/auth/password/reset', {
      method: 'POST',
      body: { email, code, new_password: newPassword },
      auth: false,
    }),
}

function fileForm(file: File): FormData {
  const form = new FormData()
  form.append('file', file)
  return form
}

export const myShopApi = {
  get: () => api<Shop>('/api/my-shop'),
  update: (data: ShopUpdateInput) => api<Shop>('/api/my-shop', { method: 'PUT', body: data }),
  setOpeningHours: (days: OpeningHoursDay[]) =>
    api<Shop>('/api/my-shop/opening-hours', { method: 'PUT', body: { days } }),
  resubmit: () => api<Shop>('/api/my-shop/resubmit', { method: 'POST' }),
  uploadImage: (file: File) => api<Shop>('/api/my-shop/image', { method: 'POST', body: fileForm(file) }),
  uploadDocument: (file: File) => api<Shop>('/api/my-shop/document', { method: 'POST', body: fileForm(file) }),
  /** The private document needs the login token, so it is downloaded rather than linked. */
  downloadDocument: () => api<Blob>('/api/my-shop/document', { responseType: 'blob' }),
}

export const servicesApi = {
  list: () => api<Service[]>('/api/my-shop/services'),
  create: (data: ServiceInput) => api<Service>('/api/my-shop/services', { method: 'POST', body: data }),
  update: (id: number, data: ServiceInput) =>
    api<Service>(`/api/my-shop/services/${id}`, { method: 'PUT', body: data }),
  setActive: (id: number, isActive: boolean) =>
    api<Service>(`/api/my-shop/services/${id}/active`, { method: 'PATCH', body: { is_active: isActive } }),
}

export const staffApi = {
  list: () => api<StaffMember[]>('/api/my-shop/staff'),
  add: (data: StaffInput) => api<StaffMember>('/api/my-shop/staff', { method: 'POST', body: data }),
  remove: (userId: number) => api<void>(`/api/my-shop/staff/${userId}`, { method: 'DELETE' }),
}

/** TanStack Query cache keys, kept together so invalidation is easy to find. */
export const queryKeys = {
  myShop: ['my-shop'] as const,
  services: ['my-shop', 'services'] as const,
  staff: ['my-shop', 'staff'] as const,
  /** every order list and count of the shop (invalidate this after any order change) */
  shopOrders: ['my-shop', 'orders'] as const,
  shopOrderList: (params: OrderListParams) => ['my-shop', 'orders', 'list', params] as const,
  shopOrderCount: (status: OrderStatus) => ['my-shop', 'orders', 'count', status] as const,
  order: (id: number) => ['orders', id] as const,
  orderHistory: (id: number) => ['orders', id, 'history'] as const,
  shopReviews: (page: number) => ['my-shop', 'reviews', page] as const,
  shopReport: (range: DateRangeParams) => ['my-shop', 'report', range] as const,
  /** the list pages and the unread count (invalidate this after marking as read) */
  notifications: ['notifications'] as const,
  notificationList: (params: NotificationListParams) => ['notifications', 'list', params] as const,
  unreadCount: ['notifications', 'unread-count'] as const,
  /** everything under /api/admin (invalidate a part of it after a change) */
  admin: ['admin'] as const,
  adminDashboard: (range: DateRangeParams) => ['admin', 'dashboard', range] as const,
  adminShops: ['admin', 'shops'] as const,
  adminShopList: (params: AdminShopListParams) => ['admin', 'shops', 'list', params] as const,
  adminShopCount: (status: string) => ['admin', 'shops', 'count', status] as const,
  adminShop: (id: number) => ['admin', 'shops', id] as const,
  adminUsers: ['admin', 'users'] as const,
  adminUserList: (params: AdminUserListParams) => ['admin', 'users', 'list', params] as const,
  adminOrderList: (params: AdminOrderListParams) => ['admin', 'orders', 'list', params] as const,
  adminReviews: ['admin', 'reviews'] as const,
  adminReviewList: (params: AdminReviewListParams) => ['admin', 'reviews', 'list', params] as const,
  adminSettings: ['admin', 'settings'] as const,
}

function query(params: object): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value))
  }
  const text = search.toString()
  return text ? `?${text}` : ''
}

/** Orders as a shop user sees them. Every action answers with the updated order. */
export const ordersApi = {
  listForShop: (params: OrderListParams) => api<Page<OrderSummary>>(`/api/my-shop/orders${query(params)}`),
  get: (id: number) => api<Order>(`/api/orders/${id}`),
  history: (id: number) => api<StatusHistoryEntry[]>(`/api/orders/${id}/history`),
  /** CONFIRMED, REJECTED (reason), PICKED_UP, READY_FOR_DELIVERY, OUT_FOR_DELIVERY, DELIVERED */
  setStatus: (id: number, status: OrderStatus, extra: { reason?: string; note?: string } = {}) =>
    api<Order>(`/api/orders/${id}/status`, { method: 'PATCH', body: { status, ...extra } }),
  decideCancellation: (id: number, approve: boolean, note?: string) =>
    api<Order>(`/api/orders/${id}/cancellation-request/decision`, { method: 'POST', body: { approve, note: note || null } }),
  recordWeight: (id: number, actualWeight: string) =>
    api<Order>(`/api/orders/${id}/weight`, { method: 'PATCH', body: { actual_weight: actualWeight } }),
  /** The shop records what the customer said (e.g. on the phone). */
  decidePrice: (id: number, approve: boolean, note?: string) =>
    api<Order>(`/api/orders/${id}/price-approval`, { method: 'POST', body: { approve, note: note || null } }),
  setDeliverySlot: (id: number, start: string, end: string) =>
    api<Order>(`/api/orders/${id}/delivery-slot`, { method: 'PATCH', body: { start, end } }),
  markPaid: (paymentId: number) =>
    api<Order>(`/api/payments/${paymentId}/status`, { method: 'PATCH', body: { status: 'PAID' } }),
}

export const reviewsApi = {
  listForShop: (page: number, pageSize: number) =>
    api<Page<ShopReview>>(`/api/my-shop/reviews${query({ page, page_size: pageSize })}`),
}

/** FR-54, owner only. */
export const reportsApi = {
  shop: (range: DateRangeParams) => api<ShopReport>(`/api/my-shop/reports${query(range)}`),
}

/** The logged-in user's own notifications (any role). */
export const notificationsApi = {
  list: (params: NotificationListParams) => api<Page<AppNotification>>(`/api/notifications${query(params)}`),
  unreadCount: async () => (await api<{ unread: number }>('/api/notifications/unread-count')).unread,
  markRead: (id: number) => api<AppNotification>(`/api/notifications/${id}/read`, { method: 'PATCH' }),
  markAllRead: () => api<{ unread: number }>('/api/notifications/read-all', { method: 'PATCH' }),
}

/** Super Admin only. Every list is a Page; every change answers with the updated item. */
export const adminApi = {
  dashboard: (range: DateRangeParams) => api<AdminDashboard>(`/api/admin/dashboard${query(range)}`),
  shops: (params: AdminShopListParams) => api<Page<AdminShopSummary>>(`/api/admin/shops${query(params)}`),
  shop: (id: number) => api<AdminShop>(`/api/admin/shops/${id}`),
  /** The private business document: downloaded with the token, never linked. */
  shopDocument: (id: number) => api<Blob>(`/api/admin/shops/${id}/document`, { responseType: 'blob' }),
  changeShopStatus: (id: number, action: ShopAction, reason?: string) =>
    api<AdminShop>(`/api/admin/shops/${id}/status`, { method: 'PATCH', body: { action, reason: reason || null } }),
  users: (params: AdminUserListParams) => api<Page<AdminUser>>(`/api/admin/users${query(params)}`),
  changeUserStatus: (id: number, action: 'suspend' | 'reactivate') =>
    api<AdminUser>(`/api/admin/users/${id}/status`, { method: 'PATCH', body: { action } }),
  orders: (params: AdminOrderListParams) => api<Page<OrderSummary>>(`/api/admin/orders${query(params)}`),
  reviews: (params: AdminReviewListParams) => api<Page<AdminReview>>(`/api/admin/reviews${query(params)}`),
  setReviewHidden: (id: number, hidden: boolean) =>
    api<AdminReview>(`/api/admin/reviews/${id}/hidden`, { method: 'PATCH', body: { hidden } }),
  settings: () => api<PlatformSettings>('/api/admin/settings'),
  /** pct as typed ("12.5"): sent as a string so no floating point gets in the way */
  updateSettings: (pct: string) =>
    api<PlatformSettings>('/api/admin/settings', { method: 'PUT', body: { price_approval_threshold_pct: pct } }),
}
