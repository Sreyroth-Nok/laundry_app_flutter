import { act, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeUser, tokens } from '../../test/fakeBackend'
import { fakeNotifications, makeNotification } from '../../test/fakeNotifications'
import { fakeShopBackend } from '../../test/fakeShopBackend'
import { renderApp } from '../../test/renderApp'
import { notificationTarget } from './notificationTarget'

afterEach(() => {
  vi.useRealTimers()
})

const NEW_ORDER = makeNotification({ id: 7, order_id: 12 })
const NEW_REVIEW = makeNotification({ id: 8, type: 'NEW_REVIEW', title: 'New review', message: 'WM-2612-0003: ★★★★★', order_id: 3 })
const OLD_READ = makeNotification({ id: 9, type: 'SHOP_APPROVED', title: 'Shop approved', message: 'You can now take orders.', order_id: null, is_read: true })

function setup(items = [NEW_ORDER, NEW_REVIEW, OLD_READ], path = '/notifications') {
  const notes = fakeNotifications(items)
  const backend = fakeShopBackend({}, notes.routes)
  const view = renderApp(path)
  return { notes, backend, ...view }
}

const list = () => screen.findByRole('list', { name: 'Notifications' })
const bell = () => screen.findByRole('link', { name: /^Notifications/ })

describe('notification bell', () => {
  it('shows the unread count in the top bar and opens the notifications page', async () => {
    const { user, router } = setup([NEW_ORDER, NEW_REVIEW, OLD_READ], '/shop')

    await waitFor(async () => expect(await bell()).toHaveAccessibleName('Notifications, 2 unread'))
    await user.click(await bell())

    expect(router.state.location.pathname).toBe('/notifications')
    expect(await screen.findByRole('heading', { name: 'Notifications' })).toBeInTheDocument()
  })

  it('checks again every 30 seconds, also when the tab is in the background', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const { notes } = setup([OLD_READ], '/shop')
    await waitFor(async () => expect(await bell()).toHaveAccessibleName('Notifications'))

    notes.add(makeNotification({ id: 20 }))
    await act(() => vi.advanceTimersByTimeAsync(31_000))

    await waitFor(async () => expect(await bell()).toHaveAccessibleName('Notifications, 1 unread'))
  })
})

describe('notifications page', () => {
  it('lists notifications newest first and marks the unread ones', async () => {
    setup()

    const rows = within(await list()).getAllByRole('listitem')
    expect(rows).toHaveLength(3)
    expect(rows[0]).toHaveTextContent('New order(unread)')
    expect(rows[2]).toHaveTextContent('Shop approved')
    expect(rows[2]).not.toHaveTextContent('(unread)')
    expect(screen.getByRole('button', { name: 'Unread (2)' })).toBeInTheDocument()
  })

  it('opening a notification marks it as read and goes to its order', async () => {
    const { user, router, backend } = setup()

    await user.click(await screen.findByRole('link', { name: /New order/ }))

    expect(router.state.location.pathname).toBe('/shop/orders/12')
    await waitFor(() => expect(backend.callsTo('PATCH /api/notifications/7/read')).toHaveLength(1))
    await waitFor(async () => expect(await bell()).toHaveAccessibleName('Notifications, 1 unread'))
  })

  it('a new review opens the reviews page', async () => {
    const { user, router } = setup()
    await user.click(await screen.findByRole('link', { name: /New review/ }))
    expect(router.state.location.pathname).toBe('/shop/reviews')
  })

  it('opening one that is already read sends nothing', async () => {
    const { user, backend } = setup()
    await user.click(await screen.findByRole('link', { name: /Shop approved/ }))
    expect(backend.callsTo('PATCH /api/notifications/9/read')).toHaveLength(0)
  })

  it('"Mark all as read" clears the count; the button is then disabled', async () => {
    const { user, backend } = setup()
    const button = await screen.findByRole('button', { name: 'Mark all as read' })
    await waitFor(() => expect(button).toBeEnabled())

    await user.click(button)

    expect(backend.callsTo('PATCH /api/notifications/read-all')).toHaveLength(1)
    await waitFor(async () => expect(await bell()).toHaveAccessibleName('Notifications'))
    expect(button).toBeDisabled()
    await waitFor(() => expect(screen.queryByText('(unread)')).not.toBeInTheDocument())
  })

  it('"Unread" asks the backend for unread ones only', async () => {
    const { user, backend } = setup([OLD_READ])
    await screen.findByText('Shop approved')

    await user.click(screen.getByRole('button', { name: 'Unread' }))

    expect(await screen.findByText('You have read everything.')).toBeInTheDocument()
    expect(backend.calls.some((c) => c.path === '/api/notifications' && c.search.includes('unread=true'))).toBe(true)
  })

  it('a notification with nothing to open has a "Mark as read" button', async () => {
    const note = makeNotification({ id: 30, type: 'INFO', title: 'Welcome', message: 'Hello.', order_id: null, shop_id: null })
    const { user, backend } = setup([note])

    await user.click(await screen.findByRole('button', { name: 'Mark as read' }))

    expect(backend.callsTo('PATCH /api/notifications/30/read')).toHaveLength(1)
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Mark as read' })).not.toBeInTheDocument())
  })

  it('pages through long lists', async () => {
    const many = Array.from({ length: 25 }, (_, i) => makeNotification({ id: 100 + i, title: `Order ${i}` }))
    const { user } = setup(many)

    expect(await screen.findByText('Page 1 of 2 · 25 notifications')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next' }))

    expect(await screen.findByText('Order 24')).toBeInTheDocument()
    expect(within(await list()).getAllByRole('listitem')).toHaveLength(5)
  })

  it('a Super Admin has the bell and the page too', async () => {
    const notes = fakeNotifications([makeNotification({ id: 40, order_id: null, title: 'Shop registered' })])
    fakeShopBackend({}, { ...notes.routes, 'POST /api/auth/refresh': () => ({ status: 200, body: tokens(makeUser('SUPER_ADMIN')) }) })
    renderApp('/notifications')
    expect(await screen.findByRole('link', { name: /Shop registered/ })).toHaveAttribute('href', '/admin/shops')
  })
})

describe('notificationTarget (FR-48)', () => {
  it('shop users: the order, reviews for a new review, the overview for shop news', () => {
    expect(notificationTarget(NEW_ORDER, 'SHOP_STAFF')).toBe('/shop/orders/12')
    expect(notificationTarget(NEW_REVIEW, 'SHOP_OWNER')).toBe('/shop/reviews')
    expect(notificationTarget(OLD_READ, 'SHOP_OWNER')).toBe('/shop')
    expect(notificationTarget(makeNotification({ order_id: null, shop_id: null }), 'SHOP_OWNER')).toBeNull()
  })

  it('Super Admin: shops, or all orders', () => {
    expect(notificationTarget(makeNotification({ order_id: null }), 'SUPER_ADMIN')).toBe('/admin/shops')
    expect(notificationTarget(makeNotification({ shop_id: null }), 'SUPER_ADMIN')).toBe('/admin/orders')
  })
})
