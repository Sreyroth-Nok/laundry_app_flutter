// FR-45..48: the logged-in user's notifications, newest first. ?unread=1 shows unread only.
// Opening one marks it as read and goes to its order or shop (notificationTarget.ts).

import { Link, useSearchParams } from 'react-router'
import { errorMessage } from '../../api/formErrors'
import { useMarkAllRead, useMarkRead, useNotifications, useUnreadCount } from '../../api/notificationQueries'
import type { AppNotification } from '../../api/types'
import { useUser } from '../../auth/context'
import { Chip } from '../../components/Chip'
import { cx } from '../../components/cx'
import { Pagination } from '../../components/Pagination'
import { pageFrom } from '../../lib/search'
import { Alert, Button, Card, PageHeader, Spinner } from '../../components/ui'
import { formatDateTime } from '../../lib/time'
import { notificationTarget } from './notificationTarget'

const PAGE_SIZE = 20

export function NotificationsPage() {
  const [search, setSearch] = useSearchParams()
  const unreadOnly = search.get('unread') === '1'
  const page = pageFrom(search)
  const { data, isPending, error } = useNotifications({ unread: unreadOnly || undefined, page, page_size: PAGE_SIZE })
  const unread = useUnreadCount().data ?? 0
  const markAll = useMarkAllRead()

  function show(changes: { unread?: boolean; page?: number }) {
    const next = new URLSearchParams()
    if (changes.unread ?? unreadOnly) next.set('unread', '1')
    if (changes.page && changes.page > 1) next.set('page', String(changes.page))
    setSearch(next)
  }

  return (
    <>
      <PageHeader
        title="Notifications"
        description="New orders, cancellation requests, price answers, reviews and news about your account."
        actions={
          <Button variant="secondary" disabled={unread === 0 || markAll.isPending} onClick={() => markAll.mutate()}>
            Mark all as read
          </Button>
        }
      />
      {markAll.error && <div className="mb-4"><Alert tone="danger">{errorMessage(markAll.error)}</Alert></div>}

      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Show">
        <Chip active={!unreadOnly} onClick={() => show({ unread: false })}>All</Chip>
        <Chip active={unreadOnly} onClick={() => show({ unread: true })}>Unread{unread > 0 && ` (${unread})`}</Chip>
      </div>

      {isPending ? (
        <Spinner />
      ) : error ? (
        <Alert tone="danger">{errorMessage(error)}</Alert>
      ) : data.items.length === 0 ? (
        <Card><p className="text-sm text-slate-600">{unreadOnly ? 'You have read everything.' : 'No notifications yet.'}</p></Card>
      ) : (
        <Card flush>
          <ul aria-label="Notifications" className="divide-y divide-slate-100">
            {data.items.map((n) => <NotificationRow key={n.id} notification={n} />)}
          </ul>
        </Card>
      )}

      {data && (
        <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} noun="notifications" onPage={(p) => show({ page: p })} />
      )}
    </>
  )
}

function NotificationRow({ notification: n }: { notification: AppNotification }) {
  const user = useUser()
  const markRead = useMarkRead()
  const target = notificationTarget(n, user.role)
  const read = () => { if (!n.is_read) markRead.mutate(n.id) }

  const body = (
    <>
      <p className="flex items-center gap-2">
        {!n.is_read && <span className="size-2 shrink-0 rounded-full bg-brand-600" aria-hidden />}
        <span className={cx('text-sm', n.is_read ? 'text-slate-700' : 'font-semibold text-slate-900')}>{n.title}</span>
        {!n.is_read && <span className="sr-only">(unread)</span>}
      </p>
      <p className="mt-0.5 text-sm text-slate-600">{n.message}</p>
      <p className="mt-1 text-xs text-slate-500">{formatDateTime(n.created_at)}</p>
    </>
  )

  return (
    <li className={cx(!n.is_read && 'bg-brand-50/60')}>
      {target ? (
        <Link to={target} onClick={read} className="block px-5 py-4 hover:bg-slate-50">{body}</Link>
      ) : (
        <div className="flex items-start justify-between gap-4 px-5 py-4">
          <div>{body}</div>
          {!n.is_read && (
            <Button variant="ghost" disabled={markRead.isPending} onClick={read}>Mark as read</Button>
          )}
        </div>
      )}
    </li>
  )
}
