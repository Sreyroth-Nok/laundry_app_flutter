// TanStack Query hooks for the logged-in user's notifications (FR-45..48).
//
// - The unread count is tiny and polled every 30 s, also in a background tab, for the bell.
// - The list is polled while its page is open, so a new notification appears without a reload.
// - Marking as read refreshes the count and the lists. The callbacks sit on useMutation itself
//   (not on mutate()), so they still run after a click on a notification has left the page.

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { notificationsApi, queryKeys } from './endpoints'
import { POLL_MS } from './orderQueries'
import type { NotificationListParams } from './types'

export function useUnreadCount({ enabled = true } = {}) {
  return useQuery({
    queryKey: queryKeys.unreadCount,
    queryFn: notificationsApi.unreadCount,
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: true,
    enabled,
  })
}

export function useNotifications(params: NotificationListParams) {
  return useQuery({
    queryKey: queryKeys.notificationList(params),
    queryFn: () => notificationsApi.list(params),
    refetchInterval: POLL_MS,
    placeholderData: keepPreviousData,
  })
}

export function useMarkRead() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: notificationsApi.markRead,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.notifications }),
  })
}

export function useMarkAllRead() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: notificationsApi.markAllRead,
    onSuccess: ({ unread }) => {
      queryClient.setQueryData(queryKeys.unreadCount, unread)
      queryClient.invalidateQueries({ queryKey: queryKeys.notifications })
    },
  })
}
