// One small function per backend endpoint. Screens call these, never fetch() directly.

import { api } from './client'
import type {
  OpeningHoursDay,
  Service,
  ServiceInput,
  Shop,
  ShopRegisterInput,
  ShopUpdateInput,
  StaffInput,
  StaffMember,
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
}
