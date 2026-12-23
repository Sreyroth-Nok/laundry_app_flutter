// FR-30: the shop's orders, newest first. Filters live in the URL (?status=PENDING&from=...&page=2),
// so a reload, the Back button or a shared link shows the same list.

import { useSearchParams } from 'react-router'
import { errorMessage } from '../../../api/formErrors'
import { useOrdersNeedingAttention, useShopOrders } from '../../../api/orderQueries'
import type { OrderListParams, OrderStatus } from '../../../api/types'
import { Chip } from '../../../components/Chip'
import { Pagination } from '../../../components/Pagination'
import { pageFrom } from '../../../lib/search'
import { Alert, Button, Card, PageHeader, Spinner } from '../../../components/ui'
import { OrderTable } from './OrderTable'
import { STATUS_LABEL, STATUS_ORDER } from './orderStatus'

const PAGE_SIZE = 20

function readParams(search: URLSearchParams): OrderListParams {
  const status = search.get('status')
  return {
    status: status && (STATUS_ORDER as string[]).includes(status) ? (status as OrderStatus) : undefined,
    from: search.get('from') ?? undefined,
    to: search.get('to') ?? undefined,
    page: pageFrom(search),
    page_size: PAGE_SIZE,
  }
}

export function OrdersPage() {
  const [search, setSearch] = useSearchParams()
  const params = readParams(search)
  const { data, isPending, error, isFetching } = useShopOrders(params)
  const attention = useOrdersNeedingAttention()

  /** Change filters; any filter change goes back to page 1. */
  function update(changes: Record<string, string | undefined>) {
    const next = new URLSearchParams(search)
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    if (!('page' in changes)) next.delete('page')
    setSearch(next)
  }

  const filtered = Boolean(params.status || params.from || params.to)

  return (
    <>
      <PageHeader title="Orders" description="New bookings appear automatically: the list is checked every 30 seconds." />

      <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Quick filters">
        <Chip active={!params.status} onClick={() => update({ status: undefined })}>All</Chip>
        <Chip active={params.status === 'PENDING'} onClick={() => update({ status: 'PENDING' })}>
          New{attention.pending > 0 && ` (${attention.pending})`}
        </Chip>
        <Chip active={params.status === 'CANCELLATION_REQUESTED'} onClick={() => update({ status: 'CANCELLATION_REQUESTED' })}>
          Cancellation requests{attention.cancellations > 0 && ` (${attention.cancellations})`}
        </Chip>
      </div>

      <Card className="mb-4">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label htmlFor="filter-status" className="mb-1 block text-sm font-medium text-slate-700">Status</label>
            <select id="filter-status" value={params.status ?? ''} onChange={(e) => update({ status: e.target.value || undefined })}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              <option value="">All statuses</option>
              {STATUS_ORDER.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
          </div>
          <DateFilter id="filter-from" label="Booked from" value={params.from} onChange={(from) => update({ from })} />
          <DateFilter id="filter-to" label="Booked to" value={params.to} onChange={(to) => update({ to })} />
          {filtered && <Button variant="ghost" onClick={() => setSearch(new URLSearchParams())}>Clear filters</Button>}
          {isFetching && !isPending && <span className="text-xs text-slate-400">Updating…</span>}
        </div>
      </Card>

      {isPending ? (
        <Spinner />
      ) : error ? (
        <Alert tone="danger">{errorMessage(error)}</Alert>
      ) : data.items.length === 0 ? (
        <Card><p className="text-sm text-slate-600">{filtered ? 'No orders match these filters.' : 'No orders yet. New bookings will show up here.'}</p></Card>
      ) : (
        <OrderTable orders={data.items} linkTo={(id) => `/shop/orders/${id}`} />
      )}

      {data && (
        <Pagination page={params.page!} pageSize={PAGE_SIZE} total={data.total} noun="orders"
          onPage={(page) => update({ page: String(page) })} />
      )}
    </>
  )
}

function DateFilter({ id, label, value, onChange }: { id: string; label: string; value?: string; onChange: (v: string | undefined) => void }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-700">{label}</label>
      <input id={id} type="date" value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}
        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
    </div>
  )
}
