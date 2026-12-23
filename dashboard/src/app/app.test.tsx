import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { REFRESH_TOKEN_KEY, getRefreshToken } from '../api/session'
import type { Role } from '../api/types'
import { apiError, fakeBackend, makeShop, makeUser, tokens } from '../test/fakeBackend'
import { renderApp } from '../test/renderApp'

/** A backend where `role` can log in, and owners/staff have the given shop. */
function backendFor(role: Role, shop = makeShop()) {
  const login = tokens(makeUser(role))
  const backend = fakeBackend({
    'POST /api/auth/login': (req) =>
      (req.body as { password: string }).password === 'Password123'
        ? { status: 200, body: login }
        : apiError(401, 'INVALID_CREDENTIALS', 'Phone/email or password is incorrect.'),
    'POST /api/auth/logout': { status: 204 },
    'POST /api/auth/refresh': { status: 200, body: tokens(makeUser(role)) },
    'GET /api/my-shop': { status: 200, body: shop },
  })
  return { backend, login }
}

async function logIn(user: ReturnType<typeof renderApp>['user'], password = 'Password123') {
  await user.type(screen.getByLabelText('Phone or email'), '012345678')
  await user.type(screen.getByLabelText('Password'), password)
  await user.click(screen.getByRole('button', { name: 'Log in' }))
}

function menuLinks(): string[] {
  const nav = screen.getByRole('navigation', { name: 'Main' })
  return within(nav)
    .getAllByRole('link')
    .map((a) => a.textContent ?? '')
}

/** Pretend the user logged in earlier: a refresh token is in localStorage. */
function alreadyLoggedIn() {
  localStorage.setItem(REFRESH_TOKEN_KEY, 'stored-refresh-token-xxxxxxxxxxxx')
}

describe('login and role-based layout', () => {
  it('sends a logged-out visitor to the login page', async () => {
    renderApp('/shop/orders')
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
  })

  it('owner logs in and returns to the page they asked for, with the full shop menu', async () => {
    backendFor('SHOP_OWNER')
    const { user, router } = renderApp('/shop/orders')

    await logIn(user)

    expect(await screen.findByRole('heading', { name: 'Orders' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/shop/orders')
    expect(menuLinks()).toEqual([
      'Overview', 'Orders', 'Reviews', 'Services & prices', 'Shop profile', 'Opening hours', 'Staff', 'Reports',
    ])
    expect(screen.getByText('Shop owner')).toBeInTheDocument()
  })

  it('shows the backend message for a wrong password and clears the field', async () => {
    backendFor('SHOP_OWNER')
    const { user } = renderApp('/login')

    await logIn(user, 'wrong-password')

    expect(await screen.findByRole('alert')).toHaveTextContent('Phone/email or password is incorrect.')
    expect(screen.getByLabelText('Password')).toHaveValue('')
  })

  it('refuses customer accounts and revokes the token they were given', async () => {
    const { backend, login } = backendFor('CUSTOMER')
    const { user } = renderApp('/login')

    await logIn(user)

    expect(await screen.findByRole('alert')).toHaveTextContent('Customer accounts use the WashMate mobile app')
    await waitFor(() => expect(backend.callsTo('POST /api/auth/logout')).toHaveLength(1))
    expect(backend.callsTo('POST /api/auth/logout')[0].body).toEqual({ refresh_token: login.refresh_token })
    expect(getRefreshToken()).toBeNull()
  })

  it('staff see only the daily-work menu and cannot open owner pages', async () => {
    backendFor('SHOP_STAFF')
    alreadyLoggedIn()
    renderApp('/shop/staff')

    expect(await screen.findByRole('heading', { name: /don’t have access/ })).toBeInTheDocument()
    expect(menuLinks()).toEqual(['Overview', 'Orders', 'Reviews'])
  })

  it('Super Admin lands on the platform dashboard and cannot open shop pages', async () => {
    backendFor('SUPER_ADMIN')
    const { user, router } = renderApp('/login')

    await logIn(user)

    expect(await screen.findByRole('heading', { name: 'Platform dashboard' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/admin')
    expect(menuLinks()).toEqual(['Dashboard', 'Shops', 'Users', 'Orders', 'Reviews', 'Settings'])

    await router.navigate('/shop')
    expect(await screen.findByRole('heading', { name: /don’t have access/ })).toBeInTheDocument()
  })

  it('after login, a page the role may not open is replaced by the home page', async () => {
    backendFor('SHOP_STAFF')
    const { user, router } = renderApp('/admin/users')

    await logIn(user)

    await waitFor(() => expect(router.state.location.pathname).toBe('/shop'))
  })

  it('restores the login after a page reload', async () => {
    const { backend } = backendFor('SHOP_OWNER')
    alreadyLoggedIn()
    renderApp('/')

    expect(await screen.findByRole('heading', { name: 'Fresh Laundry' })).toBeInTheDocument()
    expect(backend.callsTo('POST /api/auth/refresh')[0].body).toEqual({
      refresh_token: 'stored-refresh-token-xxxxxxxxxxxx',
    })
  })

  it('an expired stored login goes to the login page with a notice', async () => {
    fakeBackend({ 'POST /api/auth/refresh': apiError(401, 'INVALID_REFRESH_TOKEN') })
    alreadyLoggedIn()
    renderApp('/shop')

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Your session has ended')
  })

  it('offers a retry when the server cannot be reached during restore', async () => {
    fakeBackend({ 'POST /api/auth/refresh': { status: 503, body: null } })
    alreadyLoggedIn()
    renderApp('/shop')

    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(getRefreshToken()).not.toBeNull() // still logged in, just offline
  })

  it('log out forgets the session and revokes the refresh token', async () => {
    const { backend } = backendFor('SHOP_OWNER')
    const { user } = renderApp('/login')
    await logIn(user)
    await screen.findByRole('heading', { name: 'Fresh Laundry' })
    const refreshToken = getRefreshToken()

    await user.click(screen.getByRole('button', { name: 'Log out' }))

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
    expect(getRefreshToken()).toBeNull()
    expect(backend.callsTo('POST /api/auth/logout')[0].body).toEqual({ refresh_token: refreshToken })
  })

  it('logging out in another tab logs out this tab too', async () => {
    backendFor('SHOP_OWNER')
    alreadyLoggedIn()
    renderApp('/shop')
    await screen.findByRole('heading', { name: 'Fresh Laundry' })

    localStorage.removeItem(REFRESH_TOKEN_KEY)
    window.dispatchEvent(new StorageEvent('storage', { key: REFRESH_TOKEN_KEY, newValue: null }))

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
  })
})

describe('shop status banner', () => {
  it('a pending shop is told it is waiting for approval', async () => {
    backendFor('SHOP_OWNER', makeShop({ status: 'PENDING' }))
    alreadyLoggedIn()
    renderApp('/shop')

    expect(await screen.findByText('Your shop is waiting for approval')).toBeInTheDocument()
  })

  it('a rejected shop sees the admin’s reason', async () => {
    backendFor('SHOP_OWNER', makeShop({ status: 'REJECTED', status_reason: 'Business document is unreadable.' }))
    alreadyLoggedIn()
    renderApp('/shop')

    expect(await screen.findByText('Your shop registration was not approved')).toBeInTheDocument()
    expect(screen.getByText('Business document is unreadable.')).toBeInTheDocument()
  })

  it('an approved shop shows no banner', async () => {
    backendFor('SHOP_OWNER')
    alreadyLoggedIn()
    renderApp('/shop')

    await screen.findByRole('heading', { name: 'Fresh Laundry' })
    expect(screen.queryByText(/waiting for approval|not approved|suspended/)).not.toBeInTheDocument()
  })
})
