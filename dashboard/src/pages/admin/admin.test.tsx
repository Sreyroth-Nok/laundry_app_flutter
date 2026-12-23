import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeAdminBackend, makeAdminReview, makeAdminShop, makeAdminUser } from '../../test/fakeAdminBackend'
import { makeUser, tokens } from '../../test/fakeBackend'
import { makeOrder } from '../../test/fakeOrderBackend'
import { fakeShopBackend } from '../../test/fakeShopBackend'
import { renderApp } from '../../test/renderApp'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T05:00:00Z') }) // Wed 23 Dec, 12:00 Cambodia
  Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:document'), configurable: true })
  Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true })
})
afterEach(() => {
  vi.useRealTimers()
  Reflect.deleteProperty(URL, 'createObjectURL')
  Reflect.deleteProperty(URL, 'revokeObjectURL')
})

const PENDING = makeAdminShop({ id: 1, name: 'Fresh Laundry', status: 'PENDING' })
const LIVE = makeAdminShop({
  id: 2, name: 'Clean Corner', status: 'APPROVED',
  owner: { id: 5, name: 'Vichea', phone: '+85511999888', email: null, status: 'ACTIVE' },
})

const menu = () => screen.findByRole('navigation', { name: 'Main' })
const card = (title: string) => screen.getByRole('heading', { name: title }).closest('section')!
const searchOf = (backend: ReturnType<typeof fakeAdminBackend>, path: string) =>
  backend.calls.filter((c) => c.method === 'GET' && c.path === path).map((c) => c.search)

describe('platform dashboard (FR-55)', () => {
  it('shows the last 30 days, the totals, and the shops waiting for approval', async () => {
    const backend = fakeAdminBackend({ shops: [PENDING, LIVE], users: [makeAdminUser()], orders: [makeOrder({ id: 1 }), makeOrder({ id: 2, status: 'COMPLETED' })] })
    renderApp('/admin')

    expect(await screen.findByText('Tue 24 Nov 2026 – Wed 23 Dec 2026 (30 days)')).toBeInTheDocument()
    expect(searchOf(backend, '/api/admin/dashboard')).toEqual(['?from=2026-11-24&to=2026-12-23'])
    const tile = (label: string) => screen.getByText(label).closest('div')!
    expect(tile('Order value')).toHaveTextContent('$15.00')
    expect(tile('Orders booked')).toHaveTextContent('2')
    expect(tile('Customers')).toHaveTextContent('1 new in this period')
    expect(screen.getByRole('link', { name: 'Review it' })).toHaveAttribute('href', '/admin/shops?status=PENDING')
    expect(within(card('Shops by status')).getAllByRole('row').slice(1).map((r) => r.textContent)).toEqual(['Waiting for approval1', 'Approved1'])
    expect(within(card('Order value per day')).getByRole('group', { name: 'Order value per day' })).toBeInTheDocument()
  })

  it('the Shops menu item and the tab title count shops waiting for approval', async () => {
    fakeAdminBackend({ shops: [PENDING, LIVE] })
    renderApp('/admin')
    const shops = within(await menu()).getByRole('link', { name: /Shops/ })
    await waitFor(() => expect(shops).toHaveTextContent('Shops1, 1 waiting for approval'))
    expect(document.title).toBe('(1) Dashboard · WashMate')
  })
})

describe('shops', () => {
  it('lists shops, waiting ones first, and filters by status and name (kept in the URL)', async () => {
    const backend = fakeAdminBackend({ shops: [LIVE, PENDING] })
    const { user, router } = renderApp('/admin/shops')

    const rows = await screen.findAllByRole('row')
    expect(rows[1]).toHaveTextContent('Fresh Laundry')
    expect(rows[1]).toHaveTextContent('Waiting for approval')

    await user.click(await screen.findByRole('button', { name: 'Waiting for approval (1)' }))
    await waitFor(() => expect(screen.queryByText('Clean Corner')).not.toBeInTheDocument())
    expect(router.state.location.search).toBe('?status=PENDING')

    await user.click(screen.getByRole('button', { name: 'All' }))
    await user.type(screen.getByRole('searchbox', { name: 'Search shops by name' }), 'clean{Enter}')
    expect(await screen.findByText('Clean Corner')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText('Fresh Laundry')).not.toBeInTheDocument())
    expect(router.state.location.search).toBe('?q=clean')
    expect(searchOf(backend, '/api/admin/shops').at(-1)).toContain('q=clean')
  })

  it('approving asks first; then the shop is approved and nothing waits any more', async () => {
    const backend = fakeAdminBackend({ shops: [PENDING] })
    const { user } = renderApp('/admin/shops/1')

    await user.click(await screen.findByRole('button', { name: 'Approve shop' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Approve Fresh Laundry?' })
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }))

    expect(await screen.findByRole('button', { name: 'Suspend…' })).toBeInTheDocument()
    expect(screen.getByText('Approved')).toBeInTheDocument()
    expect(backend.callsTo('PATCH /api/admin/shops/1/status').map((c) => c.body)).toEqual([{ action: 'approve', reason: null }])
    const shops = within(await menu()).getByRole('link', { name: /Shops/ })
    await waitFor(() => expect(shops).toHaveTextContent(/^Shops$/))
  })

  it('rejecting needs a reason, which the owner gets; the reason is shown', async () => {
    const backend = fakeAdminBackend({ shops: [PENDING] })
    const { user } = renderApp('/admin/shops/1')

    await user.click(await screen.findByRole('button', { name: 'Reject…' }))
    await user.click(screen.getByRole('button', { name: 'Reject shop' }))
    expect(screen.getByLabelText('Why is it rejected? (sent to the owner)')).toHaveAccessibleDescription('Write the reason: the owner reads it.')
    expect(backend.callsTo('PATCH /api/admin/shops/1/status')).toHaveLength(0)

    await user.type(screen.getByLabelText('Why is it rejected? (sent to the owner)'), 'The address is not a shop.')
    await user.click(screen.getByRole('button', { name: 'Reject shop' }))

    const reason = await screen.findByRole('alert')
    expect(reason).toHaveTextContent('Rejection reason')
    expect(reason).toHaveTextContent('The address is not a shop.')
    expect(backend.callsTo('PATCH /api/admin/shops/1/status')[0].body).toEqual({ action: 'reject', reason: 'The address is not a shop.' })
    expect(screen.getByText(/the owner corrects the details and resubmits/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Approve|Reject|Suspend|Reactivate/ })).not.toBeInTheDocument()
  })

  it('suspend (with a reason), then reactivate', async () => {
    fakeAdminBackend({ shops: [LIVE] })
    const { user } = renderApp('/admin/shops/2')

    await user.click(await screen.findByRole('button', { name: 'Suspend…' }))
    await user.type(screen.getByLabelText('Why is it suspended? (sent to the owner)'), 'Many complaints.')
    await user.click(screen.getByRole('button', { name: 'Suspend shop' }))
    expect(await screen.findByText('Many complaints.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Reactivate shop' }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Reactivate' }))
    expect(await screen.findByRole('button', { name: 'Suspend…' })).toBeInTheDocument()
    expect(screen.queryByText('Many complaints.')).not.toBeInTheDocument()
  })

  it('if another admin decided first (409), says so and shows the shop as it is now', async () => {
    const backend = fakeAdminBackend({ shops: [PENDING] })
    const { user } = renderApp('/admin/shops/1')
    await screen.findByRole('button', { name: 'Approve shop' })
    backend.state.shops[0].status = 'REJECTED' // someone else, a moment ago
    backend.state.shops[0].status_reason = 'Duplicate shop.'

    await user.click(screen.getByRole('button', { name: 'Approve shop' }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Approve' }))

    expect(await screen.findByText('Cannot approve a shop that is PENDING.'.replace('PENDING', 'REJECTED'))).toBeInTheDocument()
    expect(await screen.findByText('Duplicate shop.')).toBeInTheDocument()
  })

  it('shows the details, warns about no active service, and opens the private document', async () => {
    const backend = fakeAdminBackend({ shops: [makeAdminShop({ active_service_count: 0 })] })
    const { user } = renderApp('/admin/shops/1')

    expect(await screen.findByText(/customers won’t see it until the owner adds one/)).toBeInTheDocument()
    expect(within(card('Owner')).getByRole('link', { name: 'Manage their account' })).toHaveAttribute('href', '/admin/users?q=%2B85512345678')
    expect(within(card('Activity')).getByRole('link', { name: 'Orders of this shop' })).toHaveAttribute('href', '/admin/orders?shop_id=1')

    await user.click(within(card('Business document')).getByRole('button', { name: 'Show document' }))
    expect(await screen.findByRole('img', { name: 'Business document of Fresh Laundry' })).toHaveAttribute('src', 'blob:document')
    expect(backend.callsTo('GET /api/admin/shops/1/document')[0].authorization).toMatch(/^Bearer /)
  })
})

describe('users', () => {
  const USERS = [
    makeAdminUser({ id: 1, name: 'Dara' }),
    makeAdminUser({ id: 2, name: 'Sokha', role: 'SHOP_OWNER', shop_id: 1, shop_name: 'Fresh Laundry' }),
    makeAdminUser({ id: 4, name: 'Admin', role: 'SUPER_ADMIN' }),
  ]

  it('suspending asks first, then the row shows it; Super Admins have no button', async () => {
    const backend = fakeAdminBackend({ users: USERS })
    const { user } = renderApp('/admin/users')

    await user.click(await screen.findByRole('button', { name: 'Suspend Sokha' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Suspend Sokha?' })
    expect(dialog).toHaveTextContent('logged out on every device')
    expect(dialog).toHaveTextContent('Their shop is not changed')
    await user.click(within(dialog).getByRole('button', { name: 'Suspend' }))

    expect(await screen.findByRole('button', { name: 'Reactivate Sokha' })).toBeInTheDocument()
    expect(backend.callsTo('PATCH /api/admin/users/2/status')[0].body).toEqual({ action: 'suspend' })
    const row = screen.getByRole('button', { name: 'Reactivate Sokha' }).closest('tr')!
    expect(row).toHaveTextContent('Suspended')
    expect(within(row).getByRole('link', { name: 'Fresh Laundry' })).toHaveAttribute('href', '/admin/shops/1')
    const adminRow = within(screen.getByRole('table')).getByText('Admin').closest('tr')!
    expect(within(adminRow).queryByRole('button')).not.toBeInTheDocument()
  })

  it('filters by role, status and search, in the URL', async () => {
    const backend = fakeAdminBackend({ users: USERS })
    const { user, router } = renderApp('/admin/users')
    await screen.findByText('Dara')

    await user.selectOptions(screen.getByLabelText('Role'), 'SHOP_OWNER')
    await waitFor(() => expect(screen.queryByText('Dara')).not.toBeInTheDocument())
    await user.click(screen.getByRole('button', { name: 'Active' }))
    await user.type(screen.getByRole('searchbox', { name: 'Name, email or phone' }), 'sok{Enter}')

    await waitFor(() => expect(router.state.location.search).toBe('?role=SHOP_OWNER&status=ACTIVE&q=sok'))
    expect(searchOf(backend, '/api/admin/users').at(-1)).toBe('?role=SHOP_OWNER&status=ACTIVE&q=sok&page=1&page_size=20')
    expect(screen.getByText('Sokha')).toBeInTheDocument()
  })

  it('a refusal from the backend is shown in the dialog', async () => {
    const backend = fakeAdminBackend({ users: USERS })
    const { user } = renderApp('/admin/users')
    await user.click(await screen.findByRole('button', { name: 'Suspend Dara' }))
    backend.state.users[0].status = 'SUSPENDED' // another admin was quicker

    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Suspend' }))

    expect(await within(screen.getByRole('alertdialog')).findByText('This user is already suspended.')).toBeInTheDocument()
  })
})

describe('all orders (read-only)', () => {
  const orders = [
    makeOrder({ id: 1 }),
    makeOrder({ id: 2, order_number: 'WM-2612-0002', shop: { id: 2, name: 'Clean Corner', phone: '+85511999888' } }),
  ]

  it('lists every shop’s orders; ?shop_id narrows to one shop, named above the list', async () => {
    const backend = fakeAdminBackend({ shops: [PENDING, LIVE], orders })
    const { user, router } = renderApp('/admin/orders?shop_id=2')

    expect(await screen.findByRole('link', { name: 'Clean Corner' })).toHaveAttribute('href', '/admin/shops/2')
    expect(screen.getByRole('link', { name: 'WM-2612-0002' })).toHaveAttribute('href', '/admin/orders/2')
    expect(screen.queryByText('WM-2612-0001')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Show every shop' }))
    expect(await screen.findByText('WM-2612-0001')).toBeInTheDocument()
    expect(router.state.location.search).toBe('')
    expect(searchOf(backend, '/api/admin/orders')[0]).toContain('shop_id=2')
  })

  it('an order opens without any actions, with its shop', async () => {
    fakeAdminBackend({ orders })
    renderApp('/admin/orders/1')

    expect(await screen.findByRole('heading', { name: 'Order WM-2612-0001' })).toBeInTheDocument()
    expect(screen.getByText(/Read-only/)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'What to do now' })).not.toBeInTheDocument()
    expect(within(card('Shop')).getByRole('link', { name: 'Fresh Laundry' })).toHaveAttribute('href', '/admin/shops/10')
    expect(screen.getByRole('link', { name: '← All orders' })).toHaveAttribute('href', '/admin/orders')
  })
})

describe('reviews (FR-53)', () => {
  it('finds low ratings and hides one; it can be shown again', async () => {
    const backend = fakeAdminBackend({
      reviews: [makeAdminReview(), makeAdminReview({ id: 2, rating: 1, comment: 'Rude words', customer_name: 'Bo P.' })],
    })
    const { user } = renderApp('/admin/reviews')
    await screen.findByText('Clean and on time.')

    await user.click(screen.getByRole('button', { name: 'Low ratings (1–2 ★)' }))
    await waitFor(() => expect(screen.queryByText('Clean and on time.')).not.toBeInTheDocument())
    expect(searchOf(backend, '/api/admin/reviews').at(-1)).toContain('max_rating=2')

    await user.click(screen.getByRole('button', { name: 'Hide review by Bo P. about Fresh Laundry' }))
    expect(await screen.findByRole('button', { name: 'Show review by Bo P. about Fresh Laundry' })).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Reviews' })).getByText('Hidden')).toBeInTheDocument()
    expect(backend.callsTo('PATCH /api/admin/reviews/2/hidden')[0].body).toEqual({ hidden: true })
  })

  it('a shop’s page links to its reviews', async () => {
    const backend = fakeAdminBackend({ shops: [PENDING], reviews: [makeAdminReview()] })
    const { user, router } = renderApp('/admin/shops/1')
    await user.click(await screen.findByRole('link', { name: 'Reviews of this shop' }))

    expect(router.state.location.search).toBe('?shop_id=1')
    expect(await screen.findByText('Clean and on time.')).toBeInTheDocument()
    expect(searchOf(backend, '/api/admin/reviews')[0]).toContain('shop_id=1')
  })
})

describe('access', () => {
  it('a shop owner has no admin pages', async () => {
    fakeShopBackend({}, { 'POST /api/auth/refresh': () => ({ status: 200, body: tokens(makeUser('SHOP_OWNER')) }) })
    renderApp('/admin/shops')
    const nav = await menu()
    expect(within(nav).queryByRole('link', { name: /Users/ })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'You don’t have access to this page' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Shops' })).not.toBeInTheDocument()
  })
})

describe('platform settings (PRD 5.3)', () => {
  const field = () => screen.findByLabelText('Approval needed above (%)')
  const save = () => screen.getByRole('button', { name: 'Save' })

  it('shows the threshold in force with a worked example; nothing to save yet', async () => {
    fakeAdminBackend()
    renderApp('/admin/settings')

    expect(await field()).toHaveValue('20')
    expect(screen.getByText(/estimated at \$10\.00 needs the customer’s approval when its final price is more than \$12\.00/)).toBeInTheDocument()
    expect(screen.getByText(/This is the default value/)).toBeInTheDocument()
    expect(save()).toBeDisabled()
    expect(within(await menu()).getByRole('link', { name: 'Settings' })).toHaveAttribute('aria-current', 'page')
    expect(document.title).toBe('Settings · WashMate')
  })

  it('saves a new threshold: the example follows the typing, the answer is shown', async () => {
    const backend = fakeAdminBackend()
    const { user } = renderApp('/admin/settings')
    const input = await field()

    await user.clear(input)
    await user.type(input, '12.5')
    expect(screen.getByText(/more than \$11\.25/)).toBeInTheDocument() // exact cents, no float drift
    await user.click(save())

    expect(await screen.findByText('Saved. It applies from the next weighing.')).toBeInTheDocument()
    expect(backend.callsTo('PUT /api/admin/settings').map((c) => c.body)).toEqual([{ price_approval_threshold_pct: '12.5' }])
    expect(screen.getByText(/Last changed Wed 23 Dec 2026, 12:00/)).toBeInTheDocument()
    expect(save()).toBeDisabled()
    expect(input).toHaveValue('12.5')
  })

  it('checks the value before sending', async () => {
    const backend = fakeAdminBackend()
    const { user } = renderApp('/admin/settings')
    const input = await field()

    for (const bad of ['abc', '150', '12.55', '-5']) {
      await user.clear(input)
      await user.type(input, bad)
      await user.click(save())
      expect(input).toHaveAccessibleDescription(/from 0 to 100, with at most one decimal/)
      expect(screen.getByText(/more than \$12\.00/)).toBeInTheDocument() // the example keeps the saved value
    }
    await user.clear(input)
    await user.click(save())
    expect(input).toHaveAccessibleDescription('Enter a percentage.')
    expect(backend.callsTo('PUT /api/admin/settings')).toEqual([])
  })

  it('0 % means any increase needs approval', async () => {
    fakeAdminBackend()
    const { user } = renderApp('/admin/settings')
    const input = await field()
    await user.clear(input)
    await user.type(input, '0')
    expect(screen.getByText(/With 0 %, any final price above the estimate needs the customer’s approval/)).toBeInTheDocument()
  })

  it('Undo goes back to the saved value', async () => {
    fakeAdminBackend({ settings: { price_approval_threshold_pct: '25.0', updated_at: '2026-12-20T08:30:00+07:00' } })
    const { user } = renderApp('/admin/settings')
    const input = await field()
    expect(screen.getByText(/Last changed Sun 20 Dec 2026, 08:30/)).toBeInTheDocument()

    await user.type(input, '5')
    expect(input).toHaveValue('255')
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(input).toHaveValue('25')
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
  })

  it("shows the server's message under the field", async () => {
    const backend = fakeAdminBackend()
    backend.routes['PUT /api/admin/settings'] = () => ({
      status: 422,
      body: { error: { code: 'VALIDATION_ERROR', message: 'Some fields are invalid.', details: [
        { loc: ['body', 'price_approval_threshold_pct'], msg: 'Input should be less than or equal to 100' },
      ] } },
    })
    const { user } = renderApp('/admin/settings')
    const input = await field()
    await user.clear(input)
    await user.type(input, '30')
    await user.click(save())
    await waitFor(() => expect(input).toHaveAccessibleDescription('Input should be less than or equal to 100'))
  })
})
