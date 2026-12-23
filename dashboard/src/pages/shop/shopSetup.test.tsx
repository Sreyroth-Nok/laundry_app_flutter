import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ShopUpdateInput } from '../../api/types'
import { apiError, makeShop } from '../../test/fakeBackend'
import { WEEK_OPEN_8_TO_18, fakeShopBackend, makeService, makeStaff } from '../../test/fakeShopBackend'
import { renderApp } from '../../test/renderApp'

// Leaflet needs a real browser; a button stands in for "click the map".
vi.mock('../../components/LocationPicker', () => ({
  default: ({ onChange }: { onChange: (v: { lat: number; lng: number }) => void }) => (
    <button type="button" onClick={() => onChange({ lat: 11.6, lng: 104.9 })}>
      Move pin (test map)
    </button>
  ),
}))

// jsdom has no blob: URLs; give it simple ones for photo previews and the document.
beforeEach(() => {
  Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:preview'), configurable: true })
  Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true })
})
afterEach(() => {
  Reflect.deleteProperty(URL, 'createObjectURL')
  Reflect.deleteProperty(URL, 'revokeObjectURL')
})

const photo = () => new File(['jpeg'], 'new.jpg', { type: 'image/jpeg' })
const setupDoneShop = () => makeShop({ image_url: '/uploads/shops/10/a.jpg', opening_hours: WEEK_OPEN_8_TO_18 })

describe('shop profile', () => {
  it('saves the whole form and shows it is saved', async () => {
    const backend = fakeShopBackend()
    const { user } = renderApp('/shop/profile')

    const save = await screen.findByRole('button', { name: 'Save changes' })
    expect(save).toBeDisabled() // nothing changed yet

    await user.clear(screen.getByLabelText('Delivery fee (USD)'))
    await user.type(screen.getByLabelText('Delivery fee (USD)'), '1.5')
    await user.clear(screen.getByLabelText('Service radius (km)'))
    await user.type(screen.getByLabelText('Service radius (km)'), '8')
    await user.click(screen.getByRole('button', { name: 'Move pin (test map)' }))
    await user.click(save)

    expect(await screen.findByText('Your changes are saved.')).toBeInTheDocument()
    expect(backend.callsTo('PUT /api/my-shop')[0].body).toEqual<ShopUpdateInput>({
      name: 'Fresh Laundry',
      description: null,
      phone: '+85512000111',
      email: null,
      address: 'Street 271, Phnom Penh',
      latitude: '11.6000000',
      longitude: '104.9000000',
      service_radius_km: '8',
      delivery_fee: '1.5',
      min_weight_kg: '3',
    })
    expect(save).toBeDisabled()
  })

  it('checks numbers in the browser first', async () => {
    const backend = fakeShopBackend()
    const { user } = renderApp('/shop/profile')

    await user.clear(await screen.findByLabelText('Service radius (km)'))
    await user.type(screen.getByLabelText('Service radius (km)'), '0.2')
    await user.clear(screen.getByLabelText('Delivery fee (USD)'))
    await user.type(screen.getByLabelText('Delivery fee (USD)'), '1.505')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(screen.getByLabelText('Service radius (km)')).toHaveAccessibleDescription(/Must be at least 0.5 km/)
    expect(screen.getByLabelText('Delivery fee (USD)')).toHaveAccessibleDescription(/at most 2 decimals/)
    expect(backend.callsTo('PUT /api/my-shop')).toHaveLength(0)
  })

  it('shows a backend error under its field', async () => {
    fakeShopBackend({}, {
      'PUT /api/my-shop': {
        status: 422,
        body: { error: { code: 'VALIDATION_ERROR', message: 'phone: ...', details: [{ loc: ['body', 'phone'], msg: 'Value error, Enter a valid phone number' }] } },
      },
    })
    const { user } = renderApp('/shop/profile')

    await user.clear(await screen.findByLabelText('Shop phone'))
    await user.type(screen.getByLabelText('Shop phone'), '099 999 9999')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    await waitFor(() => expect(screen.getByLabelText('Shop phone')).toHaveAccessibleDescription('Enter a valid phone number'))
  })

  it('uploads a new photo and shows it', async () => {
    const backend = fakeShopBackend()
    const { user } = renderApp('/shop/profile')

    await user.upload(await screen.findByLabelText('Add a photo'), photo())
    await user.click(screen.getByRole('button', { name: 'Upload photo' }))

    expect(await screen.findByText('Photo updated.')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Photo of Fresh Laundry' })).toHaveAttribute('src', expect.stringMatching(/^\/uploads\/shops\/10\//))
    expect(((backend.callsTo('POST /api/my-shop/image')[0].body as FormData).get('file') as File).name).toBe('new.jpg')
  })

  it('refuses a file that is not an image before uploading', async () => {
    const backend = fakeShopBackend()
    const { user } = renderApp('/shop/profile', { applyAccept: false })

    await user.upload(await screen.findByLabelText('Add a photo'), new File(['x'], 'a.gif', { type: 'image/gif' }))

    expect(screen.getByLabelText('Add a photo')).toHaveAccessibleDescription('Choose a JPG, PNG or WebP image.')
    expect(screen.getByRole('button', { name: 'Upload photo' })).toBeDisabled()
    expect(backend.callsTo('POST /api/my-shop/image')).toHaveLength(0)
  })

  it('downloads the private document with the login token to show it', async () => {
    const backend = fakeShopBackend()
    const { user } = renderApp('/shop/profile')

    await user.click(await screen.findByRole('button', { name: 'Show document' }))

    expect(await screen.findByRole('img', { name: 'Your business document' })).toHaveAttribute('src', 'blob:preview')
    expect(backend.callsTo('GET /api/my-shop/document')[0].authorization).toMatch(/^Bearer /)
  })

  it('a rejected shop can be sent for review again', async () => {
    const backend = fakeShopBackend({ shop: makeShop({ status: 'REJECTED', status_reason: 'Photo is blurry.' }) })
    const { user } = renderApp('/shop/profile')

    await user.click(await screen.findByRole('button', { name: 'Submit again for review' }))

    expect(await screen.findByText('Your shop is waiting for approval')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Submit again for review' })).not.toBeInTheDocument()
    expect(backend.callsTo('POST /api/my-shop/resubmit')).toHaveLength(1)
  })

  it('the rejected banner links owners to the profile', async () => {
    fakeShopBackend({ shop: makeShop({ status: 'REJECTED', status_reason: 'Photo is blurry.' }) })
    const { user, router } = renderApp('/shop')

    await user.click(await screen.findByRole('link', { name: 'Correct your details and resubmit' }))
    expect(router.state.location.pathname).toBe('/shop/profile')
  })
})

describe('opening hours', () => {
  it('a shop without hours starts from 08:00-18:00 and saves all 7 days', async () => {
    const backend = fakeShopBackend()
    const { user } = renderApp('/shop/hours')

    expect(await screen.findByText('Opening hours are not set yet')).toBeInTheDocument()
    await user.click(screen.getByLabelText('Sunday open')) // closed on Sunday
    fireEvent.change(screen.getByLabelText('Saturday closing time'), { target: { value: '13:00' } })
    await user.click(screen.getByRole('button', { name: 'Save opening hours' }))

    expect(await screen.findByText('Opening hours saved.')).toBeInTheDocument()
    const { days } = backend.callsTo('PUT /api/my-shop/opening-hours')[0].body as { days: unknown[] }
    expect(days).toHaveLength(7)
    expect(days[0]).toEqual({ day_of_week: 0, is_closed: false, open_time: '08:00', close_time: '18:00' })
    expect(days[5]).toEqual({ day_of_week: 5, is_closed: false, open_time: '08:00', close_time: '13:00' })
    expect(days[6]).toEqual({ day_of_week: 6, is_closed: true, open_time: null, close_time: null })
  })

  it('a closing time before the opening time is refused', async () => {
    const backend = fakeShopBackend({ shop: makeShop({ opening_hours: WEEK_OPEN_8_TO_18 }) })
    const { user } = renderApp('/shop/hours')

    fireEvent.change(await screen.findByLabelText('Tuesday closing time'), { target: { value: '07:00' } })
    await user.click(screen.getByRole('button', { name: 'Save opening hours' }))

    expect(screen.getByText('Closing time must be after opening time.')).toBeInTheDocument()
    expect(backend.callsTo('PUT /api/my-shop/opening-hours')).toHaveLength(0)
  })

  it('"Copy Monday to every day" copies the times and the open/closed state', async () => {
    fakeShopBackend({ shop: makeShop({ opening_hours: WEEK_OPEN_8_TO_18 }) })
    const { user } = renderApp('/shop/hours')

    fireEvent.change(await screen.findByLabelText('Monday opening time'), { target: { value: '07:30' } })
    await user.click(screen.getByRole('button', { name: 'Copy Monday to every day' }))

    expect(screen.getByLabelText('Sunday opening time')).toHaveValue('07:30')
    expect(screen.getByLabelText('Thursday opening time')).toHaveValue('07:30')
  })
})

describe('services and prices', () => {
  it('with no active service, warns that customers can’t see the shop; adding one fixes it', async () => {
    const backend = fakeShopBackend()
    const { user } = renderApp('/shop/services')

    expect(await screen.findByText('No active service')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add service' }))
    await user.type(screen.getByLabelText('Name'), 'Washing + ironing')
    await user.type(screen.getByLabelText('Price per kg (USD)'), '2')
    // The header button hides while the form is open, so this is the form's submit button.
    await user.click(screen.getByRole('button', { name: 'Add service' }))

    expect(await screen.findByText('$2.00')).toBeInTheDocument()
    expect(screen.queryByText('No active service')).not.toBeInTheDocument()
    expect(backend.callsTo('POST /api/my-shop/services')[0].body).toEqual({
      name: 'Washing + ironing',
      description: null,
      price_per_kg: '2',
    })
  })

  it('edits a price with PUT', async () => {
    const backend = fakeShopBackend({ services: [makeService({ id: 7, price_per_kg: '1.00' })] })
    const { user } = renderApp('/shop/services')

    await user.click(await screen.findByRole('button', { name: 'Edit Normal washing' }))
    await user.clear(screen.getByLabelText('Price per kg (USD)'))
    await user.type(screen.getByLabelText('Price per kg (USD)'), '1.25')
    await user.click(screen.getByRole('button', { name: 'Save service' }))

    expect(await screen.findByText('$1.25')).toBeInTheDocument()
    expect(backend.callsTo('PUT /api/my-shop/services/7')[0].body).toMatchObject({ price_per_kg: '1.25' })
  })

  it('switches a service off (never deletes it)', async () => {
    const backend = fakeShopBackend({ services: [makeService({ id: 7 }), makeService({ id: 8, name: 'Premium care' })] })
    const { user } = renderApp('/shop/services')

    const toggle = await screen.findByRole('switch', { name: 'Premium care active' })
    await user.click(toggle)

    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'))
    expect(backend.callsTo('PATCH /api/my-shop/services/8/active')[0].body).toEqual({ is_active: false })
  })

  it('a duplicate name and a zero price are shown under their fields', async () => {
    const backend = fakeShopBackend({ services: [makeService()] })
    const { user } = renderApp('/shop/services')

    await user.click(await screen.findByRole('button', { name: 'Add service' }))
    await user.type(screen.getByLabelText('Name'), 'normal washing')
    await user.type(screen.getByLabelText('Price per kg (USD)'), '0')
    const submit = () => user.click(screen.getAllByRole('button', { name: 'Add service' }).at(-1)!)
    await submit()
    expect(screen.getByLabelText('Price per kg (USD)')).toHaveAccessibleDescription('Must be more than 0 USD.')
    expect(backend.callsTo('POST /api/my-shop/services')).toHaveLength(0)

    await user.clear(screen.getByLabelText('Price per kg (USD)'))
    await user.type(screen.getByLabelText('Price per kg (USD)'), '1')
    await submit()
    await waitFor(() =>
      expect(screen.getByLabelText('Name')).toHaveAccessibleDescription('This shop already has a service with that name.'),
    )
  })
})

describe('staff', () => {
  it('adds a staff member and lists them', async () => {
    const backend = fakeShopBackend()
    const { user } = renderApp('/shop/staff')

    await user.click(await screen.findByRole('button', { name: 'Add staff member' }))
    await user.type(screen.getByLabelText('Full name'), 'Vanna')
    await user.type(screen.getByLabelText('Phone'), '011 222 333')
    await user.type(screen.getByLabelText('Password'), 'Password123')
    await user.type(screen.getByLabelText('Repeat password'), 'Password123')
    await user.click(screen.getAllByRole('button', { name: 'Add staff member' }).at(-1)!)

    expect(await screen.findByText('Vanna can now log in with +85511222333.')).toBeInTheDocument()
    expect(await screen.findByRole('cell', { name: 'Vanna' })).toBeInTheDocument()
    expect(backend.callsTo('POST /api/my-shop/staff')[0].body).toEqual({
      name: 'Vanna',
      phone: '011 222 333',
      email: null,
      password: 'Password123',
    })
  })

  it('a phone that already has an account is shown under the phone field', async () => {
    fakeShopBackend({}, { 'POST /api/my-shop/staff': apiError(409, 'PHONE_TAKEN', 'This phone number is already registered.') })
    const { user } = renderApp('/shop/staff')

    await user.click(await screen.findByRole('button', { name: 'Add staff member' }))
    await user.type(screen.getByLabelText('Full name'), 'Vanna')
    await user.type(screen.getByLabelText('Phone'), '011 222 333')
    await user.type(screen.getByLabelText('Password'), 'Password123')
    await user.type(screen.getByLabelText('Repeat password'), 'Password123')
    await user.click(screen.getAllByRole('button', { name: 'Add staff member' }).at(-1)!)

    await waitFor(() =>
      expect(screen.getByLabelText('Phone')).toHaveAccessibleDescription(/This phone number is already registered./),
    )
  })

  it('removing asks first; Cancel keeps them, Remove deletes them', async () => {
    const backend = fakeShopBackend({ staff: [makeStaff({ user_id: 3, name: 'Vanna' })] })
    const { user } = renderApp('/shop/staff')

    await user.click(await screen.findByRole('button', { name: 'Remove Vanna' }))
    const dialog = screen.getByRole('alertdialog', { name: 'Remove Vanna?' })
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus()
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(backend.callsTo('DELETE /api/my-shop/staff/3')).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: 'Remove Vanna' }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' }))

    await waitFor(() => expect(screen.queryByRole('cell', { name: 'Vanna' })).not.toBeInTheDocument())
    expect(backend.callsTo('DELETE /api/my-shop/staff/3')).toHaveLength(1)
  })
})

describe('setup checklist on the overview', () => {
  it('lists what is missing, with links', async () => {
    fakeShopBackend({ shop: makeShop({ status: 'PENDING' }) })
    renderApp('/shop')

    expect(await screen.findByRole('heading', { name: 'Finish setting up your shop' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Add at least one active service with its price' })).toHaveAttribute('href', '/shop/services')
    expect(screen.getByRole('link', { name: 'Set your opening hours' })).toHaveAttribute('href', '/shop/hours')
  })

  it('is hidden once everything required is done', async () => {
    fakeShopBackend({ shop: setupDoneShop(), services: [makeService()] })
    renderApp('/shop')

    await screen.findByRole('heading', { name: 'Fresh Laundry' })
    await waitFor(() => expect(screen.queryByText('Finish setting up your shop')).not.toBeInTheDocument())
  })
})
