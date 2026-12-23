import { Link, useParams } from 'react-router'
import { errorMessage } from '../../../api/formErrors'
import { useOrder, useOrderHistory } from '../../../api/orderQueries'
import type { Order, OrderAddress, PriceBreakdown } from '../../../api/types'
import { Alert, Badge, Card, PageHeader, Spinner } from '../../../components/ui'
import { formatMoney } from '../../../lib/format'
import { formatDateTime, formatSlot } from '../../../lib/time'
import { OrderActionsPanel } from './OrderActionsPanel'
import { STATUS_LABEL, STATUS_TONE } from './orderStatus'

/**
 * One order. `admin`: the Super Admin's read-only view (PRD 3.4): no actions, plus the shop's card.
 */
export function OrderDetailPage({ admin = false }: { admin?: boolean }) {
  const orderId = Number(useParams().orderId)
  const { data: order, isPending, error } = useOrder(orderId)

  const back = (
    <Link to={admin ? '/admin/orders' : '/shop/orders'} className="mb-4 inline-block text-sm font-medium text-brand-700 hover:underline">
      ← All orders
    </Link>
  )
  if (!Number.isInteger(orderId)) return <>{back}<Alert tone="danger">This order link is not valid.</Alert></>
  if (isPending) return <>{back}<Spinner /></>
  // 404 also covers another shop's order: the backend never says it exists.
  if (error) return <>{back}<Alert tone="danger">{errorMessage(error)}</Alert></>

  return (
    <>
      {back}
      <PageHeader
        title={`Order ${order.order_number}`}
        description={`Booked ${formatDateTime(order.created_at)} · ${order.service_name}${admin ? ' · Read-only: only the shop and the customer can change an order.' : ''}`}
        actions={<Badge tone={STATUS_TONE[order.status]}>{STATUS_LABEL[order.status]}</Badge>}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {!admin && <OrderActionsPanel order={order} />}
          <PriceCard order={order} />
          <TimelineCard orderId={order.id} />
        </div>
        <div className="space-y-6">
          {admin && (
            <Card title="Shop">
              <Link to={`/admin/shops/${order.shop.id}`} className="font-medium text-brand-700 hover:underline">{order.shop.name}</Link>
              <p><a href={`tel:${order.shop.phone}`} className="text-sm text-brand-700 hover:underline">{order.shop.phone}</a></p>
            </Card>
          )}
          <Card title="Customer">
            <p className="font-medium text-slate-900">{order.customer.name}</p>
            <a href={`tel:${order.customer.phone}`} className="text-sm text-brand-700 hover:underline">{order.customer.phone}</a>
            {order.notes && (
              <div className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
                <p className="text-xs font-semibold text-slate-500 uppercase">Customer’s note</p>
                {order.notes}
              </div>
            )}
          </Card>
          <Card title="Pickup">
            <p className="text-sm font-medium text-slate-900">{formatSlot(order.pickup_slot_start, order.pickup_slot_end)}</p>
            <AddressLine address={order.pickup} />
          </Card>
          <Card title="Delivery">
            <p className="text-sm font-medium text-slate-900">
              {order.delivery_slot_start && order.delivery_slot_end
                ? formatSlot(order.delivery_slot_start, order.delivery_slot_end)
                : 'Time not set yet'}
            </p>
            <AddressLine address={order.delivery} />
          </Card>
          {(order.reject_reason || order.cancel_reason) && (
            <Card title={order.reject_reason ? 'Rejection reason' : 'Cancellation reason'}>
              <p className="text-sm text-slate-700">{order.reject_reason ?? order.cancel_reason}</p>
            </Card>
          )}
        </div>
      </div>
    </>
  )
}

function AddressLine({ address }: { address: OrderAddress }) {
  const map = `https://www.openstreetmap.org/?mlat=${address.latitude}&mlon=${address.longitude}#map=18/${address.latitude}/${address.longitude}`
  return (
    <p className="mt-1 text-sm text-slate-600">
      {address.address}{' '}
      <a href={map} target="_blank" rel="noreferrer" className="whitespace-nowrap text-brand-700 hover:underline">
        Open map
      </a>
    </p>
  )
}

function PriceCard({ order }: { order: Order }) {
  const diff = order.price_difference ? Number(order.price_difference) : 0
  return (
    <Card title="Price">
      <div className="grid gap-6 sm:grid-cols-2">
        <Breakdown title={`Estimate (~${order.estimated_weight} kg)`} price={order.estimate} />
        {order.final ? (
          <Breakdown title={`Final (${order.actual_weight} kg weighed)`} price={order.final} />
        ) : (
          <div className="text-sm text-slate-500">
            <p className="font-medium text-slate-700">Final</p>
            <p className="mt-1">Known after the laundry is weighed.</p>
          </div>
        )}
      </div>
      {order.final && diff !== 0 && (
        <p className="mt-4 text-sm text-slate-600">
          Difference: <span className="font-medium">{diff > 0 ? '+' : '−'}{formatMoney(Math.abs(diff).toFixed(2))}</span> compared with the estimate.
        </p>
      )}
      {order.payment && (
        <p className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-4 text-sm text-slate-700">
          Payment (cash on delivery): <span className="font-medium tabular-nums">{formatMoney(order.payment.amount)}</span>
          <Badge tone={order.payment.status === 'PAID' ? 'green' : order.payment.status === 'PENDING' ? 'amber' : 'gray'}>
            {order.payment.status === 'PAID' && order.payment.paid_at ? `Paid ${formatDateTime(order.payment.paid_at)}` : order.payment.status}
          </Badge>
        </p>
      )}
    </Card>
  )
}

function Breakdown({ title, price }: { title: string; price: PriceBreakdown }) {
  const charged = price.billable_weight_kg !== price.weight_kg
  return (
    <div>
      <p className="text-sm font-medium text-slate-700">{title}</p>
      <dl className="mt-2 space-y-1 text-sm">
        <Row label={`${price.billable_weight_kg} kg × ${formatMoney(price.price_per_kg)}`} value={formatMoney(price.subtotal)} />
        {charged && <p className="text-xs text-slate-500">Charged for the shop’s minimum of {price.billable_weight_kg} kg.</p>}
        <Row label="Delivery fee" value={formatMoney(price.delivery_fee)} />
        <Row label="Total" value={formatMoney(price.total)} strong />
      </dl>
    </div>
  )
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={strong ? 'flex justify-between border-t border-slate-100 pt-1 font-semibold text-slate-900' : 'flex justify-between text-slate-600'}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  )
}

/** FR-34: every status change with who, when and the note. */
function TimelineCard({ orderId }: { orderId: number }) {
  const { data: history, isPending, error } = useOrderHistory(orderId)
  return (
    <Card title="History">
      {isPending ? (
        <Spinner />
      ) : error ? (
        <Alert tone="danger">{errorMessage(error)}</Alert>
      ) : (
        <ol className="relative space-y-4 border-l border-slate-200 pl-5">
          {history.map((entry, i) => (
            <li key={i} className="relative">
              <span className="absolute top-1.5 -left-[25px] size-2.5 rounded-full bg-brand-600" aria-hidden />
              <p className="text-sm font-medium text-slate-900">{STATUS_LABEL[entry.to_status]}</p>
              <p className="text-xs text-slate-500">
                {formatDateTime(entry.created_at)} · {entry.changed_by ?? 'WashMate (automatic)'}
              </p>
              {entry.note && <p className="mt-0.5 text-sm text-slate-600">{entry.note}</p>}
            </li>
          ))}
        </ol>
      )}
    </Card>
  )
}
