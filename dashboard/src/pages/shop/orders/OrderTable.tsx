// A table of order summaries; each row opens the order. Used by the shop's order list and the
// Super Admin's all-orders list (which adds the Shop column).

import { Link, useNavigate } from 'react-router'
import type { OrderSummary } from '../../../api/types'
import { Badge, Card } from '../../../components/ui'
import { formatMoney } from '../../../lib/format'
import { formatDateTime, formatSlot } from '../../../lib/time'
import { STATUS_LABEL, STATUS_TONE } from './orderStatus'

export function OrderTable({ orders, linkTo, showShop = false }: {
  orders: OrderSummary[]
  linkTo: (orderId: number) => string
  showShop?: boolean
}) {
  const navigate = useNavigate()
  return (
    <Card flush scroll>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs tracking-wide text-slate-500 uppercase">
            <th className="px-4 py-3 font-medium">Order</th>
            {showShop && <th className="px-4 py-3 font-medium">Shop</th>}
            <th className="px-4 py-3 font-medium">Customer</th>
            <th className="hidden px-4 py-3 font-medium md:table-cell">Service</th>
            <th className="px-4 py-3 font-medium">Pickup</th>
            <th className="px-4 py-3 text-right font-medium">Total</th>
            <th className="px-4 py-3 font-medium">Status</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.id} onClick={() => navigate(linkTo(order.id))}
              className="cursor-pointer border-b border-slate-100 last:border-0 hover:bg-slate-50">
              <td className="px-4 py-3">
                {/* The link makes the row reachable by keyboard and screen readers. */}
                <Link to={linkTo(order.id)} onClick={(e) => e.stopPropagation()} className="font-medium text-brand-700 hover:underline">
                  {order.order_number}
                </Link>
                <p className="text-xs text-slate-500">Booked {formatDateTime(order.created_at)}</p>
              </td>
              {showShop && <td className="px-4 py-3">{order.shop_name}</td>}
              <td className="px-4 py-3">{order.customer_name}</td>
              <td className="hidden px-4 py-3 md:table-cell">
                {order.service_name}
                <p className="text-xs text-slate-500">~{order.estimated_weight} kg</p>
              </td>
              <td className="px-4 py-3 whitespace-nowrap">{formatSlot(order.pickup_slot_start, order.pickup_slot_end)}</td>
              <td className="px-4 py-3 text-right tabular-nums">
                {order.final_total ? formatMoney(order.final_total) : <span title="Estimate">~{formatMoney(order.estimated_total)}</span>}
              </td>
              <td className="px-4 py-3"><Badge tone={STATUS_TONE[order.status]}>{STATUS_LABEL[order.status]}</Badge></td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}
