import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { getRefreshToken, saveSession } from '../../api/session'
import { apiError, fakeBackend, makeUser, tokens } from '../../test/fakeBackend'
import { renderApp } from '../../test/renderApp'

const SENT = 'If an account uses this email, we have sent it a 6-digit code.'

describe('forgot / reset password', () => {
  it('login page links to "forgot password" and "register your shop"', async () => {
    const { user, router } = renderApp('/login')

    await user.click(screen.getByRole('link', { name: 'Forgot password?' }))
    expect(router.state.location.pathname).toBe('/forgot-password')

    await user.click(await screen.findByRole('link', { name: 'Back to log in' }))
    await user.click(screen.getByRole('link', { name: 'Register your shop' }))
    expect(router.state.location.pathname).toBe('/register')
  })

  it('asks for a code, then shows the reset form with the email filled in', async () => {
    const backend = fakeBackend({ 'POST /api/auth/password/forgot': { status: 202, body: { message: SENT } } })
    const { user, router } = renderApp('/forgot-password')
    await screen.findByRole('heading', { level: 1 }) // the page file has loaded

    await user.type(screen.getByLabelText('Email'), ' Owner@Example.com ')
    await user.click(screen.getByRole('button', { name: 'Send code' }))

    expect(await screen.findByText(SENT)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/reset-password')
    expect(screen.getByLabelText('Email')).toHaveValue('owner@example.com')
    expect(backend.callsTo('POST /api/auth/password/forgot')[0].body).toEqual({ email: 'owner@example.com' })
  })

  it('shows the rate-limit message when too many codes were requested', async () => {
    fakeBackend({
      'POST /api/auth/password/forgot': apiError(429, 'RATE_LIMITED', 'Too many attempts. Try again in 14 minutes.'),
    })
    const { user, router } = renderApp('/forgot-password')
    await screen.findByRole('heading', { level: 1 }) // the page file has loaded

    await user.type(screen.getByLabelText('Email'), 'owner@example.com')
    await user.click(screen.getByRole('button', { name: 'Send code' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Too many attempts. Try again in 14 minutes.')
    expect(router.state.location.pathname).toBe('/forgot-password')
  })

  it('a correct code changes the password and goes to login (and this browser is logged out)', async () => {
    saveSession(tokens(makeUser('SHOP_OWNER'))) // was logged in: the reset logs out every device
    const backend = fakeBackend({
      'POST /api/auth/refresh': { status: 200, body: tokens(makeUser('SHOP_OWNER')) },
      'POST /api/auth/password/reset': { status: 204 },
    })
    const { user, router } = renderApp('/reset-password')
    await screen.findByRole('heading', { level: 1 }) // the page file has loaded

    await user.type(screen.getByLabelText('Email'), 'owner@example.com')
    await user.type(screen.getByLabelText('6-digit code'), '12a34 56') // non-digits are dropped
    await user.type(screen.getByLabelText('New password'), 'NewPassword1')
    await user.type(screen.getByLabelText('Repeat new password'), 'NewPassword1')
    await user.click(screen.getByRole('button', { name: 'Change password' }))

    expect(await screen.findByText(/Your password has been changed/)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
    expect(backend.callsTo('POST /api/auth/password/reset')[0].body).toEqual({
      email: 'owner@example.com',
      code: '123456',
      new_password: 'NewPassword1',
    })
    expect(getRefreshToken()).toBeNull()
  })

  it('a wrong code shows the backend message and clears the code', async () => {
    fakeBackend({
      'POST /api/auth/password/reset': apiError(400, 'INVALID_RESET_CODE', 'The code is wrong or has expired.'),
    })
    const { user } = renderApp('/reset-password')
    await screen.findByRole('heading', { level: 1 }) // the page file has loaded

    await user.type(screen.getByLabelText('Email'), 'owner@example.com')
    await user.type(screen.getByLabelText('6-digit code'), '000000')
    await user.type(screen.getByLabelText('New password'), 'NewPassword1')
    await user.type(screen.getByLabelText('Repeat new password'), 'NewPassword1')
    await user.click(screen.getByRole('button', { name: 'Change password' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('The code is wrong or has expired.')
    expect(screen.getByLabelText('6-digit code')).toHaveValue('')
  })

  it('checks the code and passwords before sending', async () => {
    const backend = fakeBackend({})
    const { user } = renderApp('/reset-password')
    await screen.findByRole('heading', { level: 1 }) // the page file has loaded

    await user.type(screen.getByLabelText('Email'), 'owner@example.com')
    await user.type(screen.getByLabelText('6-digit code'), '123')
    await user.type(screen.getByLabelText('New password'), 'NewPassword1')
    await user.type(screen.getByLabelText('Repeat new password'), 'Other1234')
    await user.click(screen.getByRole('button', { name: 'Change password' }))

    expect(screen.getByLabelText('6-digit code')).toHaveAccessibleDescription('Enter the 6 digits from the email.')
    expect(screen.getByLabelText('Repeat new password')).toHaveAccessibleDescription('The passwords don’t match.')
    expect(backend.calls).toHaveLength(0)
  })

  it('"Send a new code" asks the backend again', async () => {
    const backend = fakeBackend({ 'POST /api/auth/password/forgot': { status: 202, body: { message: SENT } } })
    const { user } = renderApp('/reset-password')
    await screen.findByRole('heading', { level: 1 }) // the page file has loaded

    await user.type(screen.getByLabelText('Email'), 'owner@example.com')
    await user.click(screen.getByRole('button', { name: 'Send a new code' }))

    expect(await screen.findByText(SENT)).toBeInTheDocument()
    expect(backend.callsTo('POST /api/auth/password/forgot')).toHaveLength(1)
  })
})
