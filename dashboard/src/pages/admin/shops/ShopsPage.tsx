// PRD 3.4: every shop, registrations waiting for approval first (the backend sorts them so).
// Filters live in the URL: ?status=PENDING&q=fresh&page=2.

import { Link, useNavigate } from 'react-router'
import { useAdminShopCount, useAdminShops } from '../../../api/adminQueries'
import { errorMessage } from '../../../api/formErrors'
import type { ShopStatus } from '../../../api/types'
import { Chip } from '../../../components/Chip'
import { Pagination } from '../../../components/Pagination'
import { SearchBox } from '../../../components/SearchBox'
import { Alert, Badge, Card, PageHeader, Spinner } from '../../../components/ui'
import { formatDate } from '../../../lib/format'
import { useFilterParams } from '../../../lib/search'
import { SHOP_STATUS_LABEL, SHOP_STATUS_ORDER, SHOP_STATUS_TONE } from './shopStatus'

const PAGE_SIZE = 20

export function ShopsPage() {
  const { search, set, page } = useFilterParams()
  const statusParam = search.get('status')
  const status = SHOP_STATUS_ORDER.includes(statusParam as ShopStatus) ? (statusParam as ShopStatus) : undefined
  const q = search.get('q') ?? ''
  const { data, isPending, error } = useAdminShops({ status, q: q || undefined, page, page_size: PAGE_SIZE })
  const pending = useAdminShopCount('PENDING').data ?? 0
  const navigate = useNavigate()

  return (
    <>
      <PageHeader title="Shops" description="Approve or reject new registrations; suspend or reactivate shops." />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Status">
          <Chip active={!status} onClick={() => set({ status: undefined })}>All</Chip>
          {SHOP_STATUS_ORDER.map((s) => (
            <Chip key={s} active={status === s} onClick={() => set({ status: s })}>
              {SHOP_STATUS_LABEL[s]}{s === 'PENDING' && pending > 0 && ` (${pending})`}
            </Chip>
          ))}
        </div>
        <SearchBox key={q} label="Search shops by name" initial={q} onSearch={(value) => set({ q: value })} />
      </div>

      {isPending ? (
        <Spinner />
      ) : error ? (
        <Alert tone="danger">{errorMessage(error)}</Alert>
      ) : data.items.length === 0 ? (
        <Card><p className="text-sm text-slate-600">{status || q ? 'No shops match.' : 'No shops have registered yet.'}</p></Card>
      ) : (
        <Card flush scroll>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs tracking-wide text-slate-500 uppercase">
                <th className="px-4 py-3 font-medium">Shop</th>
                <th className="px-4 py-3 font-medium">Owner</th>
                <th className="px-4 py-3 font-medium">Registered</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((shop) => (
                <tr key={shop.id} onClick={() => navigate(`/admin/shops/${shop.id}`)}
                  className="cursor-pointer border-b border-slate-100 last:border-0 hover:bg-slate-50">
                  <td className="px-4 py-3">
                    <Link to={`/admin/shops/${shop.id}`} onClick={(e) => e.stopPropagation()} className="font-medium text-brand-700 hover:underline">
                      {shop.name}
                    </Link>
                    <p className="text-xs text-slate-500">{shop.address}</p>
                  </td>
                  <td className="px-4 py-3">
                    {shop.owner_name}
                    <p className="text-xs text-slate-500">{shop.owner_phone}</p>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">{formatDate(shop.created_at)}</td>
                  <td className="px-4 py-3"><Badge tone={SHOP_STATUS_TONE[shop.status]}>{SHOP_STATUS_LABEL[shop.status]}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {data && <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} noun="shops" onPage={(p) => set({ page: p })} />}
    </>
  )
}
