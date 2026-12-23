// TanStack Query hooks for the Super Admin screens (/api/admin).
//
// - The number of PENDING shops is polled every 30 s (also in a background tab): it is the badge on
//   the Shops menu item and in the tab title, like new orders for a shop.
// - A change answers with the updated item. It replaces that item wherever it is cached (the detail
//   and every list page), and the lists and the dashboard are marked stale so filters and counts
//   catch up. On a 409 (someone else changed it first) the item is reloaded.

import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { ApiError } from './client'
import { adminApi, queryKeys } from './endpoints'
import { POLL_MS } from './orderQueries'
import type {
  AdminOrderListParams,
  AdminReviewListParams,
  AdminShopListParams,
  AdminUserListParams,
  DateRangeParams,
  Page,
  ShopAction,
  ShopStatus,
} from './types'

export function useAdminDashboard(range: DateRangeParams | null) {
  return useQuery({
    queryKey: queryKeys.adminDashboard(range ?? { from: '', to: '' }),
    queryFn: () => adminApi.dashboard(range!),
    enabled: range !== null,
    placeholderData: keepPreviousData,
  })
}

export function useAdminShops(params: AdminShopListParams) {
  return useQuery({
    queryKey: queryKeys.adminShopList(params),
    queryFn: () => adminApi.shops(params),
    placeholderData: keepPreviousData,
  })
}

/** How many shops have this status (page_size=1, read `total`); PENDING is polled for the badge. */
export function useAdminShopCount(status: ShopStatus, { enabled = true } = {}) {
  return useQuery({
    queryKey: queryKeys.adminShopCount(status),
    queryFn: async () => (await adminApi.shops({ status, page_size: 1 })).total,
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: true,
    enabled,
  })
}

export function useAdminShop(id: number) {
  return useQuery({ queryKey: queryKeys.adminShop(id), queryFn: () => adminApi.shop(id), enabled: Number.isInteger(id) })
}

export function useShopAction(shopId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ action, reason }: { action: ShopAction; reason?: string }) => adminApi.changeShopStatus(shopId, action, reason),
    onSuccess: (shop) => {
      queryClient.setQueryData(queryKeys.adminShop(shopId), shop)
      queryClient.invalidateQueries({ queryKey: queryKeys.adminShops, predicate: (q) => q.queryKey[2] !== shopId })
      queryClient.invalidateQueries({ queryKey: ['admin', 'dashboard'] })
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 409) queryClient.invalidateQueries({ queryKey: queryKeys.adminShop(shopId) })
    },
  })
}

export function useAdminUsers(params: AdminUserListParams) {
  return useQuery({
    queryKey: queryKeys.adminUserList(params),
    queryFn: () => adminApi.users(params),
    placeholderData: keepPreviousData,
  })
}

export function useUserAction() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, action }: { id: number; action: 'suspend' | 'reactivate' }) => adminApi.changeUserStatus(id, action),
    onSuccess: (user) => {
      replaceInLists(queryClient, queryKeys.adminUsers, user)
      queryClient.invalidateQueries({ queryKey: queryKeys.adminUsers })
      queryClient.invalidateQueries({ queryKey: queryKeys.adminShops }) // a shop page shows its owner's status
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 409) queryClient.invalidateQueries({ queryKey: queryKeys.adminUsers })
    },
  })
}

export function useAdminOrders(params: AdminOrderListParams) {
  return useQuery({
    queryKey: queryKeys.adminOrderList(params),
    queryFn: () => adminApi.orders(params),
    placeholderData: keepPreviousData,
  })
}

export function useAdminReviews(params: AdminReviewListParams) {
  return useQuery({
    queryKey: queryKeys.adminReviewList(params),
    queryFn: () => adminApi.reviews(params),
    placeholderData: keepPreviousData,
  })
}

export function useSetReviewHidden() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, hidden }: { id: number; hidden: boolean }) => adminApi.setReviewHidden(id, hidden),
    onSuccess: (review) => {
      replaceInLists(queryClient, queryKeys.adminReviews, review)
      queryClient.invalidateQueries({ queryKey: queryKeys.adminReviews })
      queryClient.invalidateQueries({ queryKey: queryKeys.adminShop(review.shop_id) }) // its rating changed
    },
  })
}

/** Put the updated item into every cached page under `key` that contains it (same id). */
function replaceInLists<T extends { id: number }>(queryClient: QueryClient, key: readonly unknown[], item: T) {
  queryClient.setQueriesData<Page<T>>({ queryKey: [...key, 'list'] }, (page) =>
    page && { ...page, items: page.items.map((x) => (x.id === item.id ? item : x)) },
  )
}

/** Platform settings (PRD 5.3). Saving writes the answer straight into the cache. */
export function useAdminSettings() {
  return useQuery({ queryKey: queryKeys.adminSettings, queryFn: adminApi.settings })
}

export function useUpdateAdminSettings() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (pct: string) => adminApi.updateSettings(pct),
    onSuccess: (settings) => queryClient.setQueryData(queryKeys.adminSettings, settings),
  })
}
