// Shop users always see where their shop stands (PRD 4.2, 5.5). Customers only see APPROVED shops,
// so an owner must know when theirs is pending, rejected or suspended.

import { Link, useLocation } from 'react-router'
import { useMyShop } from '../api/queries'
import type { Shop } from '../api/types'
import { useUser } from '../auth/context'
import { Alert } from '../components/ui'

export function ShopStatusBanner() {
  const { data: shop, error } = useMyShop()
  const isOwner = useUser().role === 'SHOP_OWNER'
  const { pathname } = useLocation()

  if (error) {
    return (
      <div className="mb-6">
        <Alert tone="danger" title="Couldn’t load your shop">
          {error.message}
        </Alert>
      </div>
    )
  }
  if (!shop || shop.status === 'APPROVED') return null

  const { tone, title, text } = STATUS_MESSAGES[shop.status]
  return (
    <div className="mb-6">
      <Alert tone={tone} title={title}>
        <p>{text}</p>
        {shop.status_reason && (
          <p className="mt-1">
            <span className="font-medium">Reason:</span> {shop.status_reason}
          </p>
        )}
        {shop.status === 'REJECTED' && isOwner && pathname !== '/shop/profile' && (
          <Link to="/shop/profile" className="mt-2 inline-block font-medium underline">
            Correct your details and resubmit
          </Link>
        )}
      </Alert>
    </div>
  )
}

const STATUS_MESSAGES: Record<
  Exclude<Shop['status'], 'APPROVED'>,
  { tone: 'info' | 'warning' | 'danger'; title: string; text: string }
> = {
  PENDING: {
    tone: 'info',
    title: 'Your shop is waiting for approval',
    text: 'Customers can’t see your shop yet. Meanwhile you can set up your services, prices and opening hours.',
  },
  REJECTED: {
    tone: 'warning',
    title: 'Your shop registration was not approved',
    text: 'Correct your shop details and submit them again for review.',
  },
  SUSPENDED: {
    tone: 'danger',
    title: 'Your shop is suspended',
    text: 'Customers can’t find or book your shop. Contact WashMate support to resolve this.',
  },
}
