import { Link } from 'react-router'
import { useMyShop, useServices } from '../../api/queries'
import type { Shop, ShopStatus } from '../../api/types'
import { useUser } from '../../auth/context'
import { cx } from '../../components/cx'
import { Badge, Card, PageHeader, Spinner } from '../../components/ui'

const STATUS_TONE: Record<ShopStatus, 'blue' | 'green' | 'amber' | 'red'> = {
  PENDING: 'blue',
  APPROVED: 'green',
  REJECTED: 'amber',
  SUSPENDED: 'red',
}

export function ShopOverviewPage() {
  const user = useUser()
  const { data: shop, isPending, error } = useMyShop()

  if (isPending) return <Spinner />
  if (error) return null // the status banner above already shows the error

  return (
    <>
      <PageHeader title={shop.name} description={`Welcome back, ${user.name}.`} />
      {user.role === 'SHOP_OWNER' && <SetupChecklist shop={shop} />}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card title="Status">
          <Badge tone={STATUS_TONE[shop.status]}>{shop.status}</Badge>
        </Card>
        <Card title="Right now">
          <p className="text-sm text-slate-700">{shop.is_open_now ? 'Open' : 'Closed'}</p>
        </Card>
        <Card title="Rating">
          <p className="text-sm text-slate-700">
            {shop.review_count > 0
              ? `${shop.avg_rating} ★ from ${shop.review_count} ${shop.review_count === 1 ? 'review' : 'reviews'}`
              : 'No reviews yet'}
          </p>
        </Card>
      </div>
      <p className="mt-6 text-sm text-slate-500">Today’s orders will appear here in a later step.</p>
    </>
  )
}

/**
 * What an owner still has to do before customers can book (FR-08, FR-11).
 * Hidden once everything required is done.
 */
function SetupChecklist({ shop }: { shop: Shop }) {
  const { data: services } = useServices()
  if (!services) return null

  const items = [
    { done: services.some((s) => s.is_active), label: 'Add at least one active service with its price', to: '/shop/services', required: true },
    { done: shop.opening_hours.length === 7, label: 'Set your opening hours', to: '/shop/hours', required: true },
    { done: shop.image_url !== null, label: 'Add a shop photo', to: '/shop/profile', required: true },
    { done: shop.has_document, label: 'Upload your business document (optional, helps approval)', to: '/shop/profile', required: false },
  ]
  if (items.every((item) => item.done || !item.required)) return null

  return (
    <Card title="Finish setting up your shop" className="mb-6">
      <ul className="space-y-2">
        {items.map((item) => (
          <li key={item.label} className="flex items-center gap-3 text-sm">
            <span
              aria-hidden
              className={cx(
                'flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                item.done ? 'bg-emerald-100 text-emerald-700' : 'border border-slate-300 text-transparent',
              )}
            >
              ✓
            </span>
            {item.done ? (
              <span className="text-slate-500 line-through">{item.label}</span>
            ) : (
              <Link to={item.to} className="font-medium text-brand-700 hover:underline">
                {item.label}
              </Link>
            )}
            <span className="sr-only">{item.done ? '(done)' : '(to do)'}</span>
          </li>
        ))}
      </ul>
    </Card>
  )
}
