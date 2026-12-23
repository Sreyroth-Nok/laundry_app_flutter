// Shop statuses for the Super Admin, and the changes each one allows
// (backend/app/services/shop_service.py, _ADMIN_ACTIONS).

import type { ShopAction, ShopStatus } from '../../../api/types'

export const SHOP_STATUS_LABEL: Record<ShopStatus, string> = {
  PENDING: 'Waiting for approval',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  SUSPENDED: 'Suspended',
}

export const SHOP_STATUS_TONE: Record<ShopStatus, 'amber' | 'green' | 'red' | 'gray'> = {
  PENDING: 'amber',
  APPROVED: 'green',
  REJECTED: 'red',
  SUSPENDED: 'gray',
}

export const SHOP_STATUS_ORDER: ShopStatus[] = ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED']

/** A REJECTED shop has none: its owner corrects the details and resubmits, which makes it PENDING. */
export function shopActionsFor(status: ShopStatus): ShopAction[] {
  switch (status) {
    case 'PENDING':
      return ['approve', 'reject']
    case 'APPROVED':
      return ['suspend']
    case 'SUSPENDED':
      return ['reactivate']
    case 'REJECTED':
      return []
  }
}
