// FR-53: find inappropriate reviews and hide them (or show them again). A hidden review disappears
// from the shop's public page and stops counting in its rating. Filters live in the URL:
// ?show=low|hidden|visible&shop_id=12&page=.

import { useAdminReviews, useSetReviewHidden } from '../../../api/adminQueries'
import { errorMessage } from '../../../api/formErrors'
import type { AdminReview, AdminReviewListParams } from '../../../api/types'
import { Chip } from '../../../components/Chip'
import { cx } from '../../../components/cx'
import { Pagination } from '../../../components/Pagination'
import { Stars } from '../../../components/Stars'
import { Alert, Badge, Button, Card, PageHeader, Spinner } from '../../../components/ui'
import { formatDate } from '../../../lib/format'
import { idFrom, useFilterParams } from '../../../lib/search'
import { Link } from 'react-router'
import { ShopFilterChip } from '../ShopFilterChip'

const PAGE_SIZE = 20

const VIEWS = {
  all: { label: 'All', params: {} },
  low: { label: 'Low ratings (1–2 ★)', params: { max_rating: 2 } },
  visible: { label: 'Visible', params: { hidden: false } },
  hidden: { label: 'Hidden', params: { hidden: true } },
} satisfies Record<string, { label: string; params: AdminReviewListParams }>
type View = keyof typeof VIEWS

export function AdminReviewsPage() {
  const { search, set, page } = useFilterParams()
  const view: View = (search.get('show') as View) in VIEWS ? (search.get('show') as View) : 'all'
  const shopId = idFrom(search, 'shop_id')
  const { data, isPending, error } = useAdminReviews({ ...VIEWS[view].params, shop_id: shopId, page, page_size: PAGE_SIZE })

  return (
    <>
      <PageHeader title="Reviews" description="Hide reviews that break the rules. Hidden reviews leave the shop’s page and its rating; the shop still sees them, marked." />

      {shopId && <ShopFilterChip shopId={shopId} onClear={() => set({ shop_id: undefined })} />}
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Show">
        {(Object.keys(VIEWS) as View[]).map((v) => (
          <Chip key={v} active={view === v} onClick={() => set({ show: v === 'all' ? undefined : v })}>{VIEWS[v].label}</Chip>
        ))}
      </div>

      {isPending ? (
        <Spinner />
      ) : error ? (
        <Alert tone="danger">{errorMessage(error)}</Alert>
      ) : data.items.length === 0 ? (
        <Card><p className="text-sm text-slate-600">No reviews match.</p></Card>
      ) : (
        <Card flush>
          <ul aria-label="Reviews" className="divide-y divide-slate-100">
            {data.items.map((review) => <ReviewRow key={review.id} review={review} />)}
          </ul>
        </Card>
      )}

      {data && <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} noun="reviews" onPage={(p) => set({ page: p })} />}
    </>
  )
}

function ReviewRow({ review }: { review: AdminReview }) {
  const setHidden = useSetReviewHidden()
  return (
    <li className={cx('flex flex-wrap items-start justify-between gap-4 px-5 py-4', review.is_hidden && 'bg-slate-50')}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-3">
          <Stars rating={review.rating} />
          {review.is_hidden && <Badge tone="gray">Hidden</Badge>}
        </div>
        <p className={cx('mt-1 text-sm', review.comment ? 'text-slate-800' : 'text-slate-500 italic')}>{review.comment ?? 'No comment'}</p>
        <p className="mt-1 text-xs text-slate-500">
          {review.customer_name} about{' '}
          <Link to={`/admin/shops/${review.shop_id}`} className="text-brand-700 hover:underline">{review.shop_name}</Link>
          {' '}· Order {review.order_number} · {formatDate(review.created_at)}
        </p>
        {setHidden.isError && <div className="mt-2"><Alert tone="danger">{errorMessage(setHidden.error)}</Alert></div>}
      </div>
      <Button variant="secondary" disabled={setHidden.isPending}
        aria-label={`${review.is_hidden ? 'Show' : 'Hide'} review by ${review.customer_name} about ${review.shop_name}`}
        onClick={() => setHidden.mutate({ id: review.id, hidden: !review.is_hidden })}>
        {setHidden.isPending ? 'Saving…' : review.is_hidden ? 'Show again' : 'Hide'}
      </Button>
    </li>
  )
}
