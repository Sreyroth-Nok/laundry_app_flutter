import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { REFRESH_TOKEN_KEY, getRefreshToken } from '../../api/session'
import type { ShopRegisterInput } from '../../api/types'
import { apiError, fakeBackend, makeShop, makeUser, tokens, type FakeRequest } from '../../test/fakeBackend'
import { renderApp } from '../../test/renderApp'

// Leaflet needs a real browser to draw the map. In tests a button stands in for "click the map".
vi.mock('../../components/LocationPicker', () => ({
  default: ({ onChange }: { onChange: (v: { lat: number; lng: number }) => void }) => (
    <button type="button" onClick={() => onChange({ lat: 11.556412345, lng: 104.928234567 })}>
      Place pin (test map)
    </button>
  ),
}))

const photo = () => new File(['jpeg-bytes'], 'shop.jpg', { type: 'image/jpeg' })
const licence = () => new File(['png-bytes'], 'licence.png', { type: 'image/png' })

type User = ReturnType<typeof renderApp>['user']

async function fillValidForm(user: User, { document = true } = {}) {
  await user.type(screen.getByLabelText('Your name'), '  Sokha Chan ')
  await user.type(screen.getByLabelText('Your phone'), '012 345 678')
  await user.type(screen.getByLabelText('Your email'), 'Sokha@Example.com')
  await user.type(screen.getByLabelText('Password'), 'Password123')
  await user.type(screen.getByLabelText('Repeat password'), 'Password123')
  await user.type(screen.getByLabelText('Shop name'), 'Fresh Laundry')
  await user.type(screen.getByLabelText('Address'), 'Street 271, Phnom Penh')
  await user.click(await screen.findByRole('button', { name: 'Place pin (test map)' }))
  await user.upload(screen.getByLabelText('Shop photo'), photo())
  if (document) await user.upload(screen.getByLabelText('Business document (optional)'), licence())
}

const submit = (user: User) => user.click(screen.getByRole('button', { name: 'Register shop' }))

/** Backend that accepts the registration; `overrides` replace single routes. */
function registrationBackend(overrides: Record<string, Parameters<typeof fakeBackend>[0][string]> = {}) {
  const created = tokens(makeUser('SHOP_OWNER'))
  const backend = fakeBackend({
    'POST /api/auth/register-shop': { status: 201, body: created },
    'POST /api/my-shop/image': { status: 200, body: makeShop({ status: 'PENDING' }) },
    'POST /api/my-shop/document': { status: 200, body: makeShop({ status: 'PENDING' }) },
    'GET /api/my-shop': { status: 200, body: makeShop({ status: 'PENDING' }) },
    ...overrides,
  })
  return { backend, created }
}

describe('shop registration', () => {
  it('registers, uploads the photo and document, and lands on the pending shop', async () => {
    const { backend, created } = registrationBackend()
    const { user, router } = renderApp('/register')
    await screen.findByRole('heading', { level: 1 }) // the page file has loaded

    await fillValidForm(user)
    await submit(user)

    expect(await screen.findByText('Your shop is registered. We’ll review it soon.')).toBeInTheDocument()
    expect(await screen.findByText('Your shop is waiting for approval')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/shop')

    const [registration] = backend.callsTo('POST /api/auth/register-shop')
    expect(registration.body).toEqual<ShopRegisterInput>({
      owner: { name: 'Sokha Chan', phone: '012 345 678', email: 'sokha@example.com', password: 'Password123' },
      shop: {
        name: 'Fresh Laundry',
        phone: null, // empty = use the owner's phone
        email: null,
        description: null,
        address: 'Street 271, Phnom Penh',
        latitude: '11.5564123', // 7 decimals, as a string
        longitude: '104.9282346',
      },
    })
    expect(registration.authorization).toBeNull()

    // The uploads use the NEW owner's login, as multipart with the file under "file".
    const uploads: FakeRequest[] = [...backend.callsTo('POST /api/my-shop/image'), ...backend.callsTo('POST /api/my-shop/document')]
    expect(uploads).toHaveLength(2)
    for (const upload of uploads) expect(upload.authorization).toBe(`Bearer ${created.access_token}`)
    expect(((uploads[0].body as FormData).get('file') as File).name).toBe('shop.jpg')
    expect(((uploads[1].body as FormData).get('file') as File).name).toBe('licence.png')
    expect(getRefreshToken()).toBe(created.refresh_token)
  })

  it('the business document is optional', async () => {
    const { backend } = registrationBackend()
    const { user } = renderApp('/register')
    await screen.findByRole('heading', { level: 1 }) // the page file has loaded

    await fillValidForm(user, { document: false })
    await submit(user)

    await screen.findByText('Your shop is registered. We’ll review it soon.')
    expect(backend.callsTo('POST /api/my-shop/document')).toHaveLength(0)
  })

  it('checks the form in the browser before sending anything', async () => {
    const backend = fakeBackend({})
    const { user } = renderApp('/register')
    await screen.findByRole('heading', { level: 1 }) // the page file has loaded

    await user.type(screen.getByLabelText('Password'), 'short')
    await user.type(screen.getByLabelText('Repeat password'), 'different')
    await submit(user)

    expect(screen.getByRole('alert')).toHaveTextContent('Please correct the highlighted fields.')
    expect(screen.getByLabelText('Your name')).toHaveAccessibleDescription('Enter your full name.')
    expect(screen.getByLabelText('Your email')).toHaveAccessibleDescription(/Enter your email address/)
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription(/Use at least 8 characters/)
    expect(screen.getByLabelText('Repeat password')).toHaveAccessibleDescription('The passwords don’t match.')
    expect(screen.getByText('Click the map to place your shop.')).toBeInTheDocument()
    expect(screen.getByLabelText('Shop photo')).toHaveAccessibleDescription('Add a photo of your shop.')
    expect(backend.calls).toHaveLength(0)
  })

  it('refuses a wrong image type before creating the account', async () => {
    const backend = fakeBackend({})
    const { user } = renderApp('/register', { applyAccept: false })
    await screen.findByRole('heading', { level: 1 }) // the page file has loaded

    await fillValidForm(user, { document: false })
    await user.upload(screen.getByLabelText('Shop photo'), new File(['%PDF'], 'shop.pdf', { type: 'application/pdf' }))
    await submit(user)

    expect(screen.getByLabelText('Shop photo')).toHaveAccessibleDescription('Choose a JPG, PNG or WebP image.')
    expect(backend.calls).toHaveLength(0)
  })

  it('a phone number already in use is shown under the phone field', async () => {
    const { backend } = registrationBackend({
      'POST /api/auth/register-shop': apiError(409, 'PHONE_TAKEN', 'This phone number is already registered.'),
    })
    const { user, router } = renderApp('/register')
    await screen.findByRole('heading', { level: 1 }) // the page file has loaded

    await fillValidForm(user)
    await submit(user)

    await waitFor(() =>
      expect(screen.getByLabelText('Your phone')).toHaveAccessibleDescription(/This phone number is already registered./),
    )
    expect(router.state.location.pathname).toBe('/register')
    expect(backend.callsTo('POST /api/my-shop/image')).toHaveLength(0)
    expect(getRefreshToken()).toBeNull()
  })

  it('backend validation errors are placed under the matching field', async () => {
    registrationBackend({
      'POST /api/auth/register-shop': {
        status: 422,
        body: {
          error: {
            code: 'VALIDATION_ERROR',
            message: 'owner.phone: Value error, Enter a valid phone number',
            details: [
              { loc: ['body', 'owner', 'phone'], msg: 'Value error, Enter a valid phone number, e.g. 012 345 678' },
              { loc: ['body', 'shop', 'latitude'], msg: 'Input should be less than or equal to 90' },
            ],
          },
        },
      },
    })
    const { user } = renderApp('/register')
    await screen.findByRole('heading', { level: 1 }) // the page file has loaded

    await fillValidForm(user)
    await submit(user)

    await waitFor(() =>
      expect(screen.getByLabelText('Your phone')).toHaveAccessibleDescription(
        /^Enter a valid phone number, e.g. 012 345 678/,
      ),
    )
    expect(screen.getByText('Input should be less than or equal to 90')).toBeInTheDocument() // under the map
  })

  it('a failed upload still lands on the dashboard, with a warning', async () => {
    registrationBackend({
      'POST /api/my-shop/image': apiError(413, 'FILE_TOO_LARGE', 'The file is larger than 5 MB.'),
    })
    const { user } = renderApp('/register')
    await screen.findByRole('heading', { level: 1 }) // the page file has loaded

    await fillValidForm(user, { document: false })
    await submit(user)

    expect(await screen.findByText(/Your shop is registered, but an upload failed/)).toBeInTheDocument()
    expect(screen.getByText('Shop photo: The file is larger than 5 MB.')).toBeInTheDocument()
  })

  it('"Use my current location" places the pin from the browser', async () => {
    fakeBackend({})
    const getCurrentPosition = vi.fn((ok: PositionCallback) =>
      ok({ coords: { latitude: 11.5, longitude: 104.9 } } as GeolocationPosition),
    )
    Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition }, configurable: true })
    const { user } = renderApp('/register')
    await screen.findByRole('heading', { level: 1 }) // the page file has loaded

    await user.click(screen.getByRole('button', { name: 'Use my current location' }))

    expect(screen.getByText('Pin: 11.50000, 104.90000')).toBeInTheDocument()
  })

  it('a logged-in user is sent to their dashboard', async () => {
    fakeBackend({
      'POST /api/auth/refresh': { status: 200, body: tokens(makeUser('SHOP_OWNER')) },
      'GET /api/my-shop': { status: 200, body: makeShop() },
    })
    localStorage.setItem(REFRESH_TOKEN_KEY, 'stored-refresh-token-xxxxxxxxxxxx')
    const { router } = renderApp('/register')
    await screen.findByRole('heading', { level: 1 }) // the page file has loaded

    await waitFor(() => expect(router.state.location.pathname).toBe('/shop'))
  })
})
