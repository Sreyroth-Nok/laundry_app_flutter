// PRD 3.4: every shop's orders, read-only. Filters live in the URL:
// ?status=&q=WM-2612&from=&to=&shop_id=12&page=. A shop's page links here with its shop_id.

import { useAdminOrders } from '../../../api/adminQueries'
import { errorMessage } from '../../../api/formErrors'
import type { OrderStatus } from '../../../api/types'
import { Pagination } from '../../../components/Pagination'
import { SearchBox } from '../../../components/SearchBox'
import { Alert, Button, Card, PageHeader, Spinner } from '../../../components/ui'
import { idFrom, useFilterParams } from '../../../lib/search'
import { OrderTable } from '../../shop/orders/OrderTable'
import { STATUS_LABEL, STATUS_ORDER } from '../../shop/orders/orderStatus'
import { ShopFilterChip } from '../ShopFilterChip'

const PAGE_SIZE = 20

export function AdminOrdersPage() {
  const { search, set, page, clear } = useFilterParams()
  const status = STATUS_ORDER.find((s) => s === search.get('status')) as OrderStatus | undefined
  const shopId = idFrom(search, 'shop_id')
  const q = search.get('q') ?? ''
  const from = search.get('from') ?? undefined
  const to = search.get('to') ?? undefined
  const { data, isPending, error, isFetching } = useAdminOrders({ status, shop_id: shopId, q: q || undefined, from, to, page, page_size: PAGE_SIZE })
  const filtered = Boolean(status || shopId || q || from || to)

  return (
    <>
      <PageHeader title="All orders" description="Every order on WashMate, newest first. Read-only: shops and customers change orders." />

      {shopId && <ShopFilterChip shopId={shopId} onClear={() => set({ shop_id: undefined })} />}

      <Card className="mb-4">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label htmlFor="filter-status" className="mb-1 block text-sm font-medium text-slate-700">Status</label>
            <select id="filter-status" value={status ?? ''} onChange={(e) => set({ status: e.target.value || undefined })}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              <option value="">All statuses</option>
              {STATUS_ORDER.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
          </div>
          <DateFilter id="filter-from" label="Booked from" value={from} onChange={(v) => set({ from: v })} />
          <DateFilter id="filter-to" label="Booked to" value={to} onChange={(v) => set({ to: v })} />
          <SearchBox key={q} label="Order number" initial={q} onSearch={(value) => set({ q: value })} />
          {filtered && <Button variant="ghost" onClick={clear}>Clear filters</Button>}
          {isFetching && !isPending && <span className="text-xs text-slate-400">Updating…</span>}
        </div>
      </Card>

      {isPending ? (
        <Spinner />
      ) : error ? (
        <Alert tone="danger">{errorMessage(error)}</Alert>
      ) : data.items.length === 0 ? (
        <Card><p className="text-sm text-slate-600">{filtered ? 'No orders match these filters.' : 'No orders yet.'}</p></Card>
      ) : (
        <OrderTable orders={data.items} linkTo={(id) => `/admin/orders/${id}`} showShop />
      )}

      {data && <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} noun="orders" onPage={(p) => set({ page: p })} />}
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
