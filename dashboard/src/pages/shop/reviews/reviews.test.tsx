import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ShopReview } from '../../../api/types'
import { makeShop, makeUser, tokens, type FakeRequest } from '../../../test/fakeBackend'
import { fakeShopBackend } from '../../../test/fakeShopBackend'
import { renderApp } from '../../../test/renderApp'

function makeReview(overrides: Partial<ShopReview> = {}): ShopReview {
  return {
    id: 1,
    rating: 5,
    comment: 'Clean and on time.',
    customer_name: 'Dara K.',
    order_number: 'WM-2612-0003',
    is_hidden: false,
    created_at: '2026-12-22T18:00:00+07:00',
    ...overrides,
  }
}

function setup(reviews: ShopReview[], shop = makeShop({ avg_rating: '4.50', review_count: 2 }), role: 'SHOP_OWNER' | 'SHOP_STAFF' = 'SHOP_OWNER') {
  const backend = fakeShopBackend({ shop }, {
    'POST /api/auth/refresh': () => ({ status: 200, body: tokens(makeUser(role)) }),
    'GET /api/my-shop/reviews': (req: FakeRequest) => {
      const params = new URLSearchParams(req.search)
      const page = Number(params.get('page') ?? 1)
      const size = Number(params.get('page_size') ?? 20)
      return { status: 200, body: { items: reviews.slice((page - 1) * size, page * size), total: reviews.length, page, page_size: size } }
    },
  })
  return { backend, ...renderApp('/shop/reviews') }
}

const list = () => screen.findByRole('list', { name: 'Reviews' })

describe('reviews page', () => {
  it('shows the average customers see, and every review', async () => {
    setup([
      makeReview(),
      makeReview({ id: 2, rating: 4, comment: null, customer_name: 'Sok D.', order_number: 'WM-2612-0005' }),
    ])

    expect(await screen.findByText('4.5')).toBeInTheDocument()
    expect(screen.getByText('Average of 2 reviews, as customers see it')).toBeInTheDocument()
    const rows = within(await list()).getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent('Clean and on time.')
    expect(within(rows[0]).getByRole('img', { name: '5 out of 5 stars' })).toBeInTheDocument()
    expect(rows[0]).toHaveTextContent('Dara K. · Order WM-2612-0003 · 22 Dec 2026')
    expect(rows[1]).toHaveTextContent('No comment')
    expect(within(rows[1]).getByRole('img', { name: '4 out of 5 stars' })).toBeInTheDocument()
  })

  it('marks reviews the Super Admin hid, and says what that means', async () => {
    setup([makeReview({ id: 3, rating: 1, comment: 'Rude words here', is_hidden: true })], makeShop({ avg_rating: '0.00', review_count: 0 }))

    const row = within(await list()).getByRole('listitem')
    expect(within(row).getByText('Hidden by WashMate')).toBeInTheDocument()
    expect(row).toHaveTextContent("Customers don't see this review, and it doesn't count in your rating.")
  })

  it('no reviews yet', async () => {
    setup([], makeShop({ avg_rating: '0.00', review_count: 0 }))
    expect(await screen.findByText(/No reviews yet/)).toBeInTheDocument()
  })

  it('pages through reviews', async () => {
    const many = Array.from({ length: 25 }, (_, i) => makeReview({ id: i + 1, comment: `Review ${i + 1}` }))
    const { user, router } = setup(many, makeShop({ avg_rating: '5.00', review_count: 25 }))

    expect(await screen.findByText('Page 1 of 2 · 25 reviews')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next' }))

    expect(await screen.findByText('Review 21')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?page=2')
  })

  it('staff can read reviews (but have no Reports in their menu)', async () => {
    setup([makeReview()], undefined, 'SHOP_STAFF')
    const menu = await screen.findByRole('navigation', { name: 'Main' })
    expect(within(menu).getByRole('link', { name: 'Reviews' })).toHaveAttribute('aria-current', 'page')
    expect(within(menu).queryByRole('link', { name: 'Reports' })).not.toBeInTheDocument()
    expect(await screen.findByText('Clean and on time.')).toBeInTheDocument()
  })
})
