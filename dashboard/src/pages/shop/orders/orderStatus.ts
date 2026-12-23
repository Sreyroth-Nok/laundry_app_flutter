// What each order status means for the SHOP, and which actions the shop can take in it.
// This mirrors the backend's state machine (PRD 6.2, backend/app/services/order_workflow.py and
// order_actions.py). The backend still checks every action; this only decides which buttons to show.

import type { Order, OrderStatus } from '../../../api/types'

export const STATUS_LABEL: Record<OrderStatus, string> = {
  PENDING: 'New',
  CONFIRMED: 'Confirmed',
  CANCELLATION_REQUESTED: 'Cancellation requested',
  PICKED_UP: 'Picked up',
  PRICE_APPROVAL_PENDING: 'Waiting for price approval',
  PROCESSING: 'Processing',
  READY_FOR_DELIVERY: 'Ready for delivery',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  COMPLETED: 'Completed',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
}

export type StatusTone = 'blue' | 'green' | 'amber' | 'red' | 'gray'

export const STATUS_TONE: Record<OrderStatus, StatusTone> = {
  PENDING: 'blue',
  CONFIRMED: 'blue',
  CANCELLATION_REQUESTED: 'amber',
  PICKED_UP: 'blue',
  PRICE_APPROVAL_PENDING: 'amber',
  PROCESSING: 'blue',
  READY_FOR_DELIVERY: 'blue',
  OUT_FOR_DELIVERY: 'blue',
  DELIVERED: 'green',
  COMPLETED: 'green',
  REJECTED: 'red',
  CANCELLED: 'gray',
}

/** In the order the statuses happen, for the status filter. */
export const STATUS_ORDER: OrderStatus[] = [
  'PENDING',
  'CONFIRMED',
  'CANCELLATION_REQUESTED',
  'PICKED_UP',
  'PRICE_APPROVAL_PENDING',
  'PROCESSING',
  'READY_FOR_DELIVERY',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'COMPLETED',
  'REJECTED',
  'CANCELLED',
]

export type ShopAction =
  | 'confirm' // PENDING -> CONFIRMED
  | 'reject' // PENDING -> REJECTED (reason)
  | 'decideCancellation' // CANCELLATION_REQUESTED -> CANCELLED or back to CONFIRMED
  | 'pickUp' // CONFIRMED -> PICKED_UP
  | 'recordWeight' // PICKED_UP (or correct it while PRICE_APPROVAL_PENDING) -> PROCESSING / PRICE_APPROVAL_PENDING
  | 'recordPriceDecision' // PRICE_APPROVAL_PENDING: the customer's answer, given to the shop
  | 'setDeliverySlot' // PROCESSING / READY_FOR_DELIVERY
  | 'ready' // PROCESSING -> READY_FOR_DELIVERY (needs a delivery slot)
  | 'outForDelivery' // READY_FOR_DELIVERY -> OUT_FOR_DELIVERY
  | 'delivered' // OUT_FOR_DELIVERY -> DELIVERED
  | 'markPaid' // cash collected (COD)

export function shopActionsFor(order: Order): ShopAction[] {
  const cashDue = order.payment?.status === 'PENDING'
  switch (order.status) {
    case 'PENDING':
      return ['confirm', 'reject']
    case 'CANCELLATION_REQUESTED':
      return ['decideCancellation']
    case 'CONFIRMED':
      return ['pickUp']
    case 'PICKED_UP':
      return ['recordWeight']
    case 'PRICE_APPROVAL_PENDING':
      return ['recordPriceDecision', 'recordWeight']
    case 'PROCESSING':
      return ['setDeliverySlot', 'ready']
    case 'READY_FOR_DELIVERY':
      return ['outForDelivery', 'setDeliverySlot']
    case 'OUT_FOR_DELIVERY':
      return cashDue ? ['delivered', 'markPaid'] : ['delivered']
    case 'DELIVERED':
      return cashDue ? ['markPaid'] : []
    case 'CANCELLED':
      // A declined price increase: the laundry goes back unwashed and the delivery fee is still due.
      return cashDue && Number(order.payment?.amount ?? 0) > 0 ? ['markPaid'] : []
    default:
      return [] // COMPLETED, REJECTED: final
  }
}

/** One line telling the shop what happens next. */
export function nextStepText(order: Order): string {
  switch (order.status) {
    case 'PENDING':
      return 'Confirm the booking, or reject it with a reason.'
    case 'CONFIRMED':
      return 'Collect the laundry at the pickup time, then mark it as picked up.'
    case 'CANCELLATION_REQUESTED':
      return 'The customer asked to cancel. Approve the cancellation, or decline it to keep the order.'
    case 'PICKED_UP':
      return 'Weigh the laundry and record the actual weight. The final price follows from it.'
    case 'PRICE_APPROVAL_PENDING':
      return 'The final price is above what the customer agreed to. They can approve it in the app; if they told you their answer (e.g. by phone), record it here.'
    case 'PROCESSING':
      return 'Set the delivery time, then mark the order ready for delivery.'
    case 'READY_FOR_DELIVERY':
      return 'Mark the order out for delivery when it leaves the shop.'
    case 'OUT_FOR_DELIVERY':
      return 'Mark it delivered, and record the cash when you collect it.'
    case 'DELIVERED':
      return 'Record the cash payment to complete the order.'
    case 'COMPLETED':
      return 'Done: delivered and paid.'
    case 'REJECTED':
      return 'This order was rejected. Nothing more to do.'
    case 'CANCELLED':
      return shopActionsFor(order).includes('markPaid')
        ? 'Cancelled after pickup: return the laundry unwashed and collect the delivery fee.'
        : 'This order was cancelled. Nothing more to do.'
  }
}
