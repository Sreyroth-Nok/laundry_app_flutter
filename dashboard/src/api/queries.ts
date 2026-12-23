// TanStack Query hooks: each screen asks for data by key, and the cache shares it.
// Two components asking for the shop at the same time make ONE request.
//
// After a change (a mutation), the server's answer is written straight into the cache
// (setQueryData) when the API returns the updated object, so every screen shows it at once
// without another request. Lists are refetched (invalidateQueries) instead.

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { myShopApi, queryKeys, reportsApi, reviewsApi, servicesApi, staffApi } from './endpoints'
import type { DateRangeParams, OpeningHoursDay, ServiceInput, Shop, ShopUpdateInput, StaffInput } from './types'

/** The shop of the logged-in owner or staff member (GET /api/my-shop). */
export function useMyShop() {
  return useQuery({ queryKey: queryKeys.myShop, queryFn: myShopApi.get })
}

/** Any change that answers with the updated shop. */
function useShopMutation<TVariables>(fn: (vars: TVariables) => Promise<Shop>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: (shop) => queryClient.setQueryData(queryKeys.myShop, shop),
  })
}

export const useUpdateShop = () => useShopMutation((data: ShopUpdateInput) => myShopApi.update(data))
export const useSetOpeningHours = () => useShopMutation((days: OpeningHoursDay[]) => myShopApi.setOpeningHours(days))
export const useResubmitShop = () => useShopMutation(() => myShopApi.resubmit())
export const useUploadShopImage = () => useShopMutation((file: File) => myShopApi.uploadImage(file))
export const useUploadShopDocument = () => useShopMutation((file: File) => myShopApi.uploadDocument(file))

export function useServices() {
  return useQuery({ queryKey: queryKeys.services, queryFn: servicesApi.list })
}

export function useSaveService() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, data }: { id: number | null; data: ServiceInput }) =>
      id === null ? servicesApi.create(data) : servicesApi.update(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.services }),
  })
}

export function useSetServiceActive() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, isActive }: { id: number; isActive: boolean }) => servicesApi.setActive(id, isActive),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.services }),
  })
}

export function useStaff() {
  return useQuery({ queryKey: queryKeys.staff, queryFn: staffApi.list })
}

export function useAddStaff() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (data: StaffInput) => staffApi.add(data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.staff }),
  })
}

export function useRemoveStaff() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (userId: number) => staffApi.remove(userId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.staff }),
  })
}

export const REVIEWS_PAGE_SIZE = 20

/** The shop's reviews, newest first, hidden ones included (marked is_hidden). */
export function useShopReviews(page: number) {
  return useQuery({
    queryKey: queryKeys.shopReviews(page),
    queryFn: () => reviewsApi.listForShop(page, REVIEWS_PAGE_SIZE),
    placeholderData: keepPreviousData,
  })
}

/** FR-54. `range` is null while the chosen dates are invalid: nothing is fetched then. */
export function useShopReport(range: DateRangeParams | null) {
  return useQuery({
    queryKey: queryKeys.shopReport(range ?? { from: '', to: '' }),
    queryFn: () => reportsApi.shop(range!),
    enabled: range !== null,
    placeholderData: keepPreviousData, // keep the old report on screen (dimmed) while the new range loads
  })
}
