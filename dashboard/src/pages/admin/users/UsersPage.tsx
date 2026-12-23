// PRD 3.4: find users (name, email or phone) and suspend or reactivate them. Suspending logs the user
// out on every device at once (the backend revokes their sessions). Super Admin accounts can't be
// suspended here, so they get no button. Filters live in the URL: ?role=SHOP_OWNER&status=ACTIVE&q=.

import { useCallback, useState } from 'react'
import { Link } from 'react-router'
import { useAdminUsers, useUserAction } from '../../../api/adminQueries'
import { errorMessage } from '../../../api/formErrors'
import type { AdminUser, Role, UserStatus } from '../../../api/types'
import { ROLE_LABELS } from '../../../auth/roles'
import { Chip } from '../../../components/Chip'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { Pagination } from '../../../components/Pagination'
import { SearchBox } from '../../../components/SearchBox'
import { Alert, Badge, Button, Card, PageHeader, Spinner } from '../../../components/ui'
import { formatDate } from '../../../lib/format'
import { useFilterParams } from '../../../lib/search'

const PAGE_SIZE = 20
const ROLES: Role[] = ['CUSTOMER', 'SHOP_OWNER', 'SHOP_STAFF', 'SUPER_ADMIN']
const STATUSES: UserStatus[] = ['ACTIVE', 'SUSPENDED']

export function UsersPage() {
  const { search, set, page, clear } = useFilterParams()
  const role = ROLES.find((r) => r === search.get('role'))
  const status = STATUSES.find((s) => s === search.get('status'))
  const q = search.get('q') ?? ''
  const { data, isPending, error } = useAdminUsers({ role, status, q: q || undefined, page, page_size: PAGE_SIZE })
  const action = useUserAction()
  const [target, setTarget] = useState<AdminUser | null>(null)
  const close = useCallback(() => setTarget(null), [])
  const suspending = target?.status === 'ACTIVE'

  return (
    <>
      <PageHeader title="Users" description="Customers, shop owners, staff and admins. Suspend an account to stop it logging in." />

      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label htmlFor="filter-role" className="mb-1 block text-sm font-medium text-slate-700">Role</label>
            <select id="filter-role" value={role ?? ''} onChange={(e) => set({ role: e.target.value || undefined })}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              <option value="">All roles</option>
              {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
            </select>
          </div>
          <div className="flex gap-2 pb-1" role="group" aria-label="Account status">
            <Chip active={!status} onClick={() => set({ status: undefined })}>All</Chip>
            <Chip active={status === 'ACTIVE'} onClick={() => set({ status: 'ACTIVE' })}>Active</Chip>
            <Chip active={status === 'SUSPENDED'} onClick={() => set({ status: 'SUSPENDED' })}>Suspended</Chip>
          </div>
          {(role || status || q) && <Button variant="ghost" onClick={clear}>Clear filters</Button>}
        </div>
        <SearchBox key={q} label="Name, email or phone" initial={q} onSearch={(value) => set({ q: value })} />
      </div>

      {isPending ? (
        <Spinner />
      ) : error ? (
        <Alert tone="danger">{errorMessage(error)}</Alert>
      ) : data.items.length === 0 ? (
        <Card><p className="text-sm text-slate-600">No users match.</p></Card>
      ) : (
        <Card flush scroll>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs tracking-wide text-slate-500 uppercase">
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Phone</th>
                <th className="px-4 py-3 font-medium">Role</th>
                <th className="hidden px-4 py-3 font-medium md:table-cell">Joined</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((user) => (
                <tr key={user.id} className="border-b border-slate-100 last:border-0">
                  <td className="px-4 py-3">
                    <span className="font-medium text-slate-900">{user.name}</span>
                    {user.email && <p className="text-xs text-slate-500">{user.email}</p>}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">{user.phone}</td>
                  <td className="px-4 py-3">
                    {ROLE_LABELS[user.role]}
                    {user.shop_id !== null && (
                      <p className="text-xs"><Link to={`/admin/shops/${user.shop_id}`} className="text-brand-700 hover:underline">{user.shop_name}</Link></p>
                    )}
                  </td>
                  <td className="hidden px-4 py-3 whitespace-nowrap md:table-cell">{formatDate(user.created_at)}</td>
                  <td className="px-4 py-3">
                    <Badge tone={user.status === 'ACTIVE' ? 'green' : 'gray'}>{user.status === 'ACTIVE' ? 'Active' : 'Suspended'}</Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {user.role !== 'SUPER_ADMIN' && (
                      <Button variant="ghost" aria-label={`${user.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'} ${user.name}`}
                        onClick={() => { action.reset(); setTarget(user) }}>
                        {user.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {data && <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} noun="users" onPage={(p) => set({ page: p })} />}

      <ConfirmDialog
        open={target !== null}
        title={`${suspending ? 'Suspend' : 'Reactivate'} ${target?.name ?? ''}?`}
        confirmLabel={suspending ? 'Suspend' : 'Reactivate'}
        busy={action.isPending}
        error={action.isError ? errorMessage(action.error) : null}
        onConfirm={() => target && action.mutate(
          { id: target.id, action: suspending ? 'suspend' : 'reactivate' },
          { onSuccess: () => setTarget(null) },
        )}
        onCancel={close}
      >
        {suspending
          ? <>They are logged out on every device at once and can’t log in until you reactivate them.{target?.shop_name && ' Their shop is not changed: suspend it on its own page if needed.'}</>
          : 'They can log in again straight away.'}
      </ConfirmDialog>
    </>
  )
}
