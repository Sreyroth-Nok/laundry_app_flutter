// TanStack Query hooks for orders.
//
// - The "needs attention" counts are polled every 30 seconds (FR-30), also in a background tab.
//   The order list is polled too, so a new booking appears without a reload, but only while the
//   tab is visible (TanStack's default).
// - Every action answers with the updated order. We put it straight into the cache, refetch the
//   history (a new row was added) and mark every list and count stale.

import { keepPreviousData, useMutation, useMutationState, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError } from './client'
import { ordersApi, queryKeys } from './endpoints'
import type { Order, OrderListParams, OrderStatus } from './types'

export const POLL_MS = 30_000

export function useShopOrders(params: OrderListParams) {
  return useQuery({
    queryKey: queryKeys.shopOrderList(params),
    queryFn: () => ordersApi.listForShop(params),
    refetchInterval: POLL_MS,
    placeholderData: keepPreviousData, // keep the old page on screen while the next one loads
  })
}

/**
 * How many orders are in this status (one tiny request: page_size=1, read `total`).
 * These keep polling while the tab is in the background: a shop often leaves the dashboard open
 * behind other windows, and the tab title shows the count (see AppLayout).
 */
export function useShopOrderCount(status: OrderStatus, { enabled = true } = {}) {
  return useQuery({
    queryKey: queryKeys.shopOrderCount(status),
    queryFn: async () => (await ordersApi.listForShop({ status, page_size: 1 })).total,
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: true,
    enabled,
  })
}

/** Orders the shop must act on: new bookings + cancellation requests. */
export function useOrdersNeedingAttention({ enabled = true } = {}) {
  const pending = useShopOrderCount('PENDING', { enabled })
  const cancellations = useShopOrderCount('CANCELLATION_REQUESTED', { enabled })
  return {
    pending: pending.data ?? 0,
    cancellations: cancellations.data ?? 0,
    total: (pending.data ?? 0) + (cancellations.data ?? 0),
  }
}

export function useOrder(id: number) {
  return useQuery({ queryKey: queryKeys.order(id), queryFn: () => ordersApi.get(id) })
}

export function useOrderHistory(id: number) {
  return useQuery({ queryKey: queryKeys.orderHistory(id), queryFn: () => ordersApi.history(id) })
}

/**
 * Wrap one order action. On success: the new order goes into the cache. On a 409 (someone else
 * changed the order first, e.g. the customer cancelled), the order is reloaded so the screen shows
 * what really happened, and the error message explains it.
 */
const orderActionKey = (orderId: number) => ['order-action', orderId] as const

export function isConflict(err: unknown): err is ApiError {
  return err instanceof ApiError && err.status === 409
}

/**
 * The message of the LATEST action on this order, if it failed with a 409 conflict.
 * It is read from TanStack's mutation cache, not from the button's component, because after a
 * conflict the order reloads and that button usually disappears (e.g. the customer cancelled),
 * taking its own error message with it.
 */
export function useOrderConflict(orderId: number): string | null {
  const states = useMutationState({
    filters: { mutationKey: orderActionKey(orderId) },
    select: (m) => ({ at: m.state.submittedAt, error: m.state.error }),
  })
  const latest = states.reduce<(typeof states)[number] | null>((a, b) => (!a || b.at >= a.at ? b : a), null)
  return latest && isConflict(latest.error) ? latest.error.message : null
}

export function useOrderAction<TVars>(orderId: number, action: (vars: TVars) => Promise<Order>) {
  const queryClient = useQueryClient()
  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.orderHistory(orderId) })
    queryClient.invalidateQueries({ queryKey: queryKeys.shopOrders })
  }
  return useMutation({
    mutationKey: orderActionKey(orderId),
    mutationFn: action,
    onSuccess: (order) => {
      queryClient.setQueryData(queryKeys.order(orderId), order)
      refreshAll()
    },
    onError: (err) => {
      if (isConflict(err)) {
        queryClient.invalidateQueries({ queryKey: queryKeys.order(orderId) })
        refreshAll()
      }
    },
  })
}
