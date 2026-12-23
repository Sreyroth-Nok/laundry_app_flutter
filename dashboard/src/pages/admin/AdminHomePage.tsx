// FR-55, the Super Admin's home: shops by status, customers, orders by status and order value per
// day, for a period chosen above everything (?from=&to=, Cambodia days, last 30 days by default).
// Shop counts and the customer total are for all time; everything else is within the period.

import { Link } from 'react-router'
import { useAdminDashboard } from '../../api/adminQueries'
import { errorMessage } from '../../api/formErrors'
import type { AdminDashboard } from '../../api/types'
import { DAILY_LIMIT } from '../../components/charts/buckets'
import { StatusBars } from '../../components/charts/StatusBars'
import { ValueChart } from '../../components/charts/ValueChart'
import { cx } from '../../components/cx'
import { DateRangeFilter } from '../../components/DateRangeFilter'
import { Stat } from '../../components/Stat'
import { Alert, Card, PageHeader, Spinner } from '../../components/ui'
import { daysInclusive, periodText } from '../../lib/dateRange'
import { formatCents, toCents } from '../../lib/format'
import { useDateRangeParams } from '../../lib/useDateRangeParams'
import { STATUS_LABEL, STATUS_ORDER } from '../shop/orders/orderStatus'
import { SHOP_STATUS_LABEL, SHOP_STATUS_ORDER } from './shops/shopStatus'

export function AdminHomePage() {
  const { today, from, to, problem, range, choose } = useDateRangeParams()
  const { data, isPending, isPlaceholderData, error } = useAdminDashboard(range)

  return (
    <>
      <PageHeader title="Platform dashboard" description="How WashMate is doing. Dates are Cambodia time." />
      <DateRangeFilter today={today} from={from} to={to} problem={problem} onChoose={choose} />

      {problem ? null : isPending ? (
        <Spinner />
      ) : error ? (
        <Alert tone="danger">{errorMessage(error)}</Alert>
      ) : (
        <div className={cx('space-y-6 transition-opacity', isPlaceholderData && 'opacity-60')} aria-busy={isPlaceholderData}>
          <Dashboard data={data} />
        </div>
      )}
    </>
  )
}

function Dashboard({ data }: { data: AdminDashboard }) {
  const pending = data.shops_by_status.PENDING ?? 0
  const value = toCents(data.order_value)
  return (
    <>
      {pending > 0 && (
        <Alert tone="warning" title={`${pending} ${pending === 1 ? 'shop is' : 'shops are'} waiting for approval`}>
          <Link to="/admin/shops?status=PENDING" className="font-medium underline">Review {pending === 1 ? 'it' : 'them'}</Link>
        </Alert>
      )}

      <p className="text-sm text-slate-600">{periodText(data.date_from, data.date_to)}</p>
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Order value" value={formatCents(value)} note="Orders booked, without rejected and cancelled" />
        <Stat label="Paid revenue" value={formatCents(toCents(data.paid_revenue))} note="Cash collected by shops" />
        <Stat label="Orders booked" value={String(data.orders_total)} note="Every status" />
        <Stat label="Customers" value={String(data.customers_total)} note={`${data.new_customers} new in this period`} />
      </dl>
      <p className="text-xs text-slate-500">
        Orders and order value are counted on the day they were booked; an order is worth its final price once weighed,
        its estimate before. Paid revenue is counted on the day the cash was collected.
      </p>

      <Card title={daysInclusive(data.date_from, data.date_to) > DAILY_LIMIT ? 'Order value per week' : 'Order value per day'}>
        {value === 0 ? (
          <p className="text-sm text-slate-600">No orders were booked in this period.</p>
        ) : (
          <ValueChart label="Order value" countNoun="order"
            points={data.value_per_day.map((d) => ({ date: d.date, count: d.orders, amount: d.value }))} />
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Orders by status">
          <StatusBars
            caption="Orders booked in this period, by their status now"
            emptyText="No orders were booked in this period."
            rows={STATUS_ORDER.map((s) => ({ label: STATUS_LABEL[s], count: data.orders_by_status[s] ?? 0 }))}
          />
        </Card>
        <Card title="Shops by status">
          <StatusBars
            caption="All shops, by status"
            emptyText="No shops have registered yet."
            rows={SHOP_STATUS_ORDER.map((s) => ({ label: SHOP_STATUS_LABEL[s], count: data.shops_by_status[s] ?? 0 }))}
          />
          <p className="mt-3 text-xs text-slate-500">All time. <Link to="/admin/shops" className="text-brand-700 hover:underline">Open the shops list</Link></p>
        </Card>
      </div>
    </>
  )
}
