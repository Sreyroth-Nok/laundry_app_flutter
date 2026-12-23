// FR-49..53: what customers said. The average and count come from the shop (they leave out hidden
// reviews); the list shows every review, the hidden ones marked, so the shop knows why they vanished.

import { useSearchParams } from 'react-router'
import { errorMessage } from '../../../api/formErrors'
import { REVIEWS_PAGE_SIZE, useMyShop, useShopReviews } from '../../../api/queries'
import type { ShopReview } from '../../../api/types'
import { cx } from '../../../components/cx'
import { Pagination } from '../../../components/Pagination'
import { pageFrom } from '../../../lib/search'
import { Stars } from '../../../components/Stars'
import { Alert, Badge, Card, PageHeader, Spinner } from '../../../components/ui'
import { formatDate, formatRating } from '../../../lib/format'

export function ReviewsPage() {
  const [search, setSearch] = useSearchParams()
  const page = pageFrom(search)
  const shop = useMyShop().data
  const { data, isPending, error } = useShopReviews(page)

  return (
    <>
      <PageHeader title="Reviews" description="Customers can review an order once it is completed, within 30 days." />

      {shop && (
        <Card className="mb-6">
          {shop.review_count === 0 ? (
            <p className="text-sm text-slate-600">No reviews yet. They appear here once customers rate their completed orders.</p>
          ) : (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <p className="text-4xl font-semibold text-slate-900">{formatRating(shop.avg_rating)}</p>
              <div>
                <Stars rating={Number(shop.avg_rating)} className="text-xl" />
                <p className="text-sm text-slate-600">
                  Average of {shop.review_count} {shop.review_count === 1 ? 'review' : 'reviews'}, as customers see it
                </p>
              </div>
            </div>
          )}
        </Card>
      )}

      {isPending ? (
        <Spinner />
      ) : error ? (
        <Alert tone="danger">{errorMessage(error)}</Alert>
      ) : data.items.length === 0 ? (
        shop?.review_count === 0 ? null : <Card><p className="text-sm text-slate-600">No reviews on this page.</p></Card>
      ) : (
        <Card flush>
          <ul aria-label="Reviews" className="divide-y divide-slate-100">
            {data.items.map((review) => <ReviewRow key={review.id} review={review} />)}
          </ul>
        </Card>
      )}

      {data && (
        <Pagination page={page} pageSize={REVIEWS_PAGE_SIZE} total={data.total} noun="reviews"
          onPage={(p) => setSearch(p > 1 ? { page: String(p) } : {})} />
      )}
    </>
  )
}

function ReviewRow({ review }: { review: ShopReview }) {
  return (
    <li className={cx('px-5 py-4', review.is_hidden && 'bg-slate-50')}>
      <div className="flex flex-wrap items-center gap-3">
        <Stars rating={review.rating} />
        {review.is_hidden && <Badge tone="gray">Hidden by WashMate</Badge>}
      </div>
      <p className={cx('mt-1 text-sm', review.comment ? 'text-slate-800' : 'text-slate-500 italic')}>
        {review.comment ?? 'No comment'}
      </p>
      <p className="mt-1 text-xs text-slate-500">
        {review.customer_name} · Order {review.order_number} · {formatDate(review.created_at)}
      </p>
      {review.is_hidden && (
        <p className="mt-1 text-xs text-slate-500">Customers don't see this review, and it doesn't count in your rating.</p>
      )}
    </li>
  )
}
