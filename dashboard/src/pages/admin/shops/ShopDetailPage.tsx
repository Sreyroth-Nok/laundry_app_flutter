// One shop as the Super Admin sees it: everything the owner entered, the private document, the
// owner, and the decision that the shop's status allows (shopStatus.ts). Every change notifies the
// owner (the backend does that) and answers with the updated shop.

import { useCallback, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import { useAdminShop, useShopAction } from '../../../api/adminQueries'
import { fileUrl } from '../../../api/client'
import { adminApi } from '../../../api/endpoints'
import { errorMessage } from '../../../api/formErrors'
import type { AdminShop, ShopAction } from '../../../api/types'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { Stars } from '../../../components/Stars'
import { Alert, Badge, Button, Card, PageHeader, Spinner, TextArea } from '../../../components/ui'
import { useBlobPreview } from '../../../components/useBlobPreview'
import { formatDate, formatMoney, formatRating, hhmm, trimDecimal } from '../../../lib/format'
import { DAY_NAMES } from '../../shop/hours/hoursForm'
import { SHOP_STATUS_LABEL, SHOP_STATUS_TONE, shopActionsFor } from './shopStatus'

export function ShopDetailPage() {
  const shopId = Number(useParams().shopId)
  const { data: shop, isPending, error } = useAdminShop(shopId)

  const back = <Link to="/admin/shops" className="mb-4 inline-block text-sm font-medium text-brand-700 hover:underline">← All shops</Link>
  if (!Number.isInteger(shopId)) return <>{back}<Alert tone="danger">This shop link is not valid.</Alert></>
  if (isPending) return <>{back}<Spinner /></>
  if (error) return <>{back}<Alert tone="danger">{errorMessage(error)}</Alert></>

  return (
    <>
      {back}
      <PageHeader
        title={shop.name}
        description={`Registered ${formatDate(shop.created_at)}`}
        actions={<Badge tone={SHOP_STATUS_TONE[shop.status]}>{SHOP_STATUS_LABEL[shop.status]}</Badge>}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <DecisionCard shop={shop} />
          <DetailsCard shop={shop} />
          <HoursCard shop={shop} />
        </div>
        <div className="space-y-6">
          <OwnerCard shop={shop} />
          <Card title="Photo">
            {shop.image_url
              ? <img src={fileUrl(shop.image_url)} alt={`Photo of ${shop.name}`} className="w-full rounded-lg border border-slate-200" />
              : <p className="text-sm text-slate-500">No photo uploaded.</p>}
          </Card>
          <DocumentCard shop={shop} />
          <Card title="Activity">
            <ul className="space-y-1 text-sm">
              <li><Link to={`/admin/orders?shop_id=${shop.id}`} className="text-brand-700 hover:underline">Orders of this shop</Link></li>
              <li><Link to={`/admin/reviews?shop_id=${shop.id}`} className="text-brand-700 hover:underline">Reviews of this shop</Link></li>
            </ul>
          </Card>
        </div>
      </div>
    </>
  )
}

// ---------- Decision ----------

const ACTION_TEXT: Record<ShopAction, { button: string; confirm?: string; reasonLabel?: string; submit?: string }> = {
  approve: { button: 'Approve shop', confirm: 'The owner is told at once. The shop appears to customers as soon as it has an active service.' },
  reject: { button: 'Reject…', reasonLabel: 'Why is it rejected? (sent to the owner)', submit: 'Reject shop' },
  suspend: { button: 'Suspend…', reasonLabel: 'Why is it suspended? (sent to the owner)', submit: 'Suspend shop' },
  reactivate: { button: 'Reactivate shop', confirm: 'The owner is told at once and the shop can take orders again.' },
}

function DecisionCard({ shop }: { shop: AdminShop }) {
  const actions = shopActionsFor(shop.status)
  const change = useShopAction(shop.id)
  const [confirming, setConfirming] = useState<ShopAction | null>(null)
  const [withReason, setWithReason] = useState<ShopAction | null>(null)
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState<string>()
  const closeConfirm = useCallback(() => setConfirming(null), [])

  function run(action: ShopAction, why?: string) {
    change.mutate({ action, reason: why }, {
      onSuccess: () => {
        setConfirming(null)
        setWithReason(null)
        setReason('')
      },
    })
  }

  function submitReason(e: FormEvent) {
    e.preventDefault()
    if (reason.trim().length === 0) return setReasonError('Write the reason: the owner reads it.')
    setReasonError(undefined)
    run(withReason!, reason.trim())
  }

  const text = {
    PENDING: 'This shop is waiting for your decision. Check the details and the document before approving.',
    APPROVED: 'The shop is live. Suspend it to stop new orders (orders already booked go on).',
    REJECTED: 'Nothing to do: the owner corrects the details and resubmits, and the shop comes back here as waiting.',
    SUSPENDED: 'The shop cannot take new orders. Reactivate it when the problem is solved.',
  }[shop.status]

  return (
    <Card title="Decision">
      {shop.status_reason && (
        <div className="mb-3">
          <Alert tone={shop.status === 'REJECTED' ? 'danger' : 'warning'} title={shop.status === 'REJECTED' ? 'Rejection reason' : 'Suspension reason'}>
            {shop.status_reason}
          </Alert>
        </div>
      )}
      <p className="text-sm text-slate-600">{text}</p>
      {shop.status === 'PENDING' && shop.active_service_count === 0 && (
        <p className="mt-2 text-sm text-amber-700">It has no active service yet, so customers won’t see it until the owner adds one.</p>
      )}

      {actions.length > 0 && withReason === null && (
        <div className="mt-4 flex flex-wrap gap-3">
          {actions.map((action) => (
            <Button key={action} variant={action === 'approve' || action === 'reactivate' ? 'primary' : 'secondary'}
              onClick={() => { change.reset(); if (ACTION_TEXT[action].reasonLabel) setWithReason(action); else setConfirming(action) }}>
              {ACTION_TEXT[action].button}
            </Button>
          ))}
        </div>
      )}

      {withReason && (
        <form onSubmit={submitReason} className="mt-4 space-y-3" noValidate>
          <TextArea id="shop-reason" label={ACTION_TEXT[withReason].reasonLabel!} value={reason} maxLength={1000}
            onChange={(e) => setReason(e.target.value)} error={reasonError} />
          <div className="flex gap-3">
            <Button type="submit" disabled={change.isPending}>{change.isPending ? 'Saving…' : ACTION_TEXT[withReason].submit}</Button>
            <Button variant="ghost" onClick={() => { setWithReason(null); setReasonError(undefined); change.reset() }}>Cancel</Button>
          </div>
        </form>
      )}

      {change.isError && confirming === null && <div className="mt-3"><Alert tone="danger">{errorMessage(change.error)}</Alert></div>}

      <ConfirmDialog
        open={confirming !== null}
        title={confirming === 'approve' ? `Approve ${shop.name}?` : `Reactivate ${shop.name}?`}
        confirmLabel={confirming === 'approve' ? 'Approve' : 'Reactivate'}
        busy={change.isPending}
        error={change.isError ? errorMessage(change.error) : null}
        onConfirm={() => run(confirming!)}
        onCancel={closeConfirm}
      >
        {confirming && ACTION_TEXT[confirming].confirm}
      </ConfirmDialog>
    </Card>
  )
}

// ---------- Details ----------

function DetailsCard({ shop }: { shop: AdminShop }) {
  const map = `https://www.openstreetmap.org/?mlat=${shop.latitude}&mlon=${shop.longitude}#map=17/${shop.latitude}/${shop.longitude}`
  return (
    <Card title="Shop details">
      {shop.description && <p className="mb-4 text-sm text-slate-700">{shop.description}</p>}
      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
        <Item label="Phone"><a href={`tel:${shop.phone}`} className="text-brand-700 hover:underline">{shop.phone}</a></Item>
        <Item label="Email">{shop.email ?? '—'}</Item>
        <Item label="Address" wide>
          {shop.address}{' '}
          <a href={map} target="_blank" rel="noreferrer" className="whitespace-nowrap text-brand-700 hover:underline">Open map</a>
        </Item>
        <Item label="Service area">{trimDecimal(shop.service_radius_km)} km around the shop</Item>
        <Item label="Delivery fee">{formatMoney(shop.delivery_fee)}</Item>
        <Item label="Minimum weight">{trimDecimal(shop.min_weight_kg)} kg</Item>
        <Item label="Active services">
          {shop.active_service_count === 0 ? <span className="text-amber-700">None</span> : shop.active_service_count}
        </Item>
        <Item label="Rating">
          {shop.review_count === 0 ? 'No reviews yet' : (
            <span className="inline-flex items-center gap-2">
              <Stars rating={Number(shop.avg_rating)} /> {formatRating(shop.avg_rating)} ({shop.review_count})
            </span>
          )}
        </Item>
      </dl>
    </Card>
  )
}

function Item({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd className="text-slate-800">{children}</dd>
    </div>
  )
}

function HoursCard({ shop }: { shop: AdminShop }) {
  const days = [...shop.opening_hours].sort((a, b) => a.day_of_week - b.day_of_week)
  return (
    <Card title="Opening hours">
      {days.length === 0 ? (
        <p className="text-sm text-amber-700">Not set yet.</p>
      ) : (
        <>
          <p className="mb-2 text-sm text-slate-600">{shop.is_open_now ? 'Open now.' : 'Closed now.'} Cambodia time.</p>
          <table className="text-sm">
            <tbody>
              {days.map((d) => (
                <tr key={d.day_of_week}>
                  <th scope="row" className="py-0.5 pr-6 text-left font-normal text-slate-600">{DAY_NAMES[d.day_of_week]}</th>
                  <td className="py-0.5 tabular-nums">{d.is_closed ? 'Closed' : `${hhmm(d.open_time)}–${hhmm(d.close_time)}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </Card>
  )
}

function OwnerCard({ shop }: { shop: AdminShop }) {
  const { owner } = shop
  return (
    <Card title="Owner">
      <p className="flex items-center gap-2 font-medium text-slate-900">
        {owner.name}
        {owner.status === 'SUSPENDED' && <Badge tone="gray">Account suspended</Badge>}
      </p>
      <p><a href={`tel:${owner.phone}`} className="text-sm text-brand-700 hover:underline">{owner.phone}</a></p>
      {owner.email && <p className="text-sm text-slate-600">{owner.email}</p>}
      <Link to={`/admin/users?q=${encodeURIComponent(owner.phone)}`} className="mt-2 inline-block text-sm text-brand-700 hover:underline">
        Manage their account
      </Link>
    </Card>
  )
}

function DocumentCard({ shop }: { shop: AdminShop }) {
  const doc = useBlobPreview(() => adminApi.shopDocument(shop.id))
  return (
    <Card title="Business document">
      {!shop.has_document ? (
        <p className="text-sm text-slate-500">Not uploaded (it is optional).</p>
      ) : doc.url ? (
        <img src={doc.url} alt={`Business document of ${shop.name}`} className="w-full rounded-lg border border-slate-200" />
      ) : (
        <Button variant="secondary" onClick={doc.show} disabled={doc.loading}>{doc.loading ? 'Loading…' : 'Show document'}</Button>
      )}
      {doc.error && <div className="mt-3"><Alert tone="danger">{doc.error}</Alert></div>}
      <p className="mt-3 text-xs text-slate-500">Private: only the owner and WashMate staff can see it.</p>
    </Card>
  )
}
