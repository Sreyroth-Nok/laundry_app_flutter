// FR-54 (owner only): orders by status, paid revenue, kg processed and revenue per day, for a
// chosen range of Cambodia calendar days. The range lives in the URL (?from=&to=); without one it
// is the last 30 days. The range filter sits above everything and scopes every number below it.

import { errorMessage } from '../../../api/formErrors'
import { useShopReport } from '../../../api/queries'
import type { ShopReport } from '../../../api/types'
import { DAILY_LIMIT } from '../../../components/charts/buckets'
import { StatusBars } from '../../../components/charts/StatusBars'
import { ValueChart } from '../../../components/charts/ValueChart'
import { cx } from '../../../components/cx'
import { DateRangeFilter } from '../../../components/DateRangeFilter'
import { Stat } from '../../../components/Stat'
import { Alert, Card, PageHeader, Spinner } from '../../../components/ui'
import { daysInclusive, periodText } from '../../../lib/dateRange'
import { formatCents, toCents, trimDecimal } from '../../../lib/format'
import { useDateRangeParams } from '../../../lib/useDateRangeParams'
import { STATUS_LABEL, STATUS_ORDER } from '../orders/orderStatus'

export function ReportsPage() {
  const { today, from, to, problem, range, choose } = useDateRangeParams()
  const { data, isPending, isPlaceholderData, error } = useShopReport(range)

  return (
    <>
      <PageHeader title="Reports" description="How your shop is doing over a period you choose. Dates are Cambodia time." />
      <DateRangeFilter today={today} from={from} to={to} problem={problem} onChoose={choose} />

      {problem ? null : isPending ? (
        <Spinner />
      ) : error ? (
        <Alert tone="danger">{errorMessage(error)}</Alert>
      ) : (
        // While another range loads, the old report stays on screen, dimmed: no jump, no flash.
        <div className={cx('space-y-6 transition-opacity', isPlaceholderData && 'opacity-60')} aria-busy={isPlaceholderData}>
          <Report report={data} />
        </div>
      )}
    </>
  )
}

function Report({ report }: { report: ShopReport }) {
  const revenue = toCents(report.paid_revenue)
  return (
    <>
      <p className="text-sm text-slate-600">{periodText(report.date_from, report.date_to)}</p>
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Paid revenue" value={formatCents(revenue)} note="Cash collected" />
        <Stat label="Orders booked" value={String(report.orders_total)} note="Every status" />
        <Stat label="Completed orders" value={String(report.completed_orders)} note="Delivered and paid" />
        <Stat label="Kilograms processed" value={`${trimDecimal(report.kg_processed)} kg`} note="Of completed orders" />
      </dl>
      <p className="text-xs text-slate-500">
        Orders are counted on the day they were booked. Revenue, completed orders and kilograms are counted on the day
        the cash was collected. Revenue includes delivery fees collected for orders cancelled after pickup.
      </p>

      <Card title={daysInclusive(report.date_from, report.date_to) > DAILY_LIMIT ? 'Paid revenue per week' : 'Paid revenue per day'}>
        {revenue === 0 ? (
          <p className="text-sm text-slate-600">No cash was collected in this period.</p>
        ) : (
          <ValueChart
            label="Paid revenue"
            countNoun="paid order"
            points={report.revenue_per_day.map((d) => ({ date: d.date, count: d.paid_orders, amount: d.revenue }))}
          />
        )}
      </Card>

      <Card title="Orders by status">
        <StatusBars
          caption="Orders booked in this period, by their status now"
          emptyText="No orders were booked in this period."
          rows={STATUS_ORDER.map((s) => ({ label: STATUS_LABEL[s], count: report.orders_by_status[s] ?? 0 }))}
        />
      </Card>
    </>
  )
}
