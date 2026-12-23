import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { describe, expect, it, vi } from 'vitest'
import { fileUrl } from '../api/client'
import { fakeShopBackend } from '../test/fakeShopBackend'
import { renderApp } from '../test/renderApp'
import { RouteError } from './RouteError'
import { isStaleBuild } from './staleBuild'

describe('every page names itself in the tab, and focus follows navigation', () => {
  it('title = page name; after clicking a menu link the focus is on the new page', async () => {
    fakeShopBackend()
    const { user } = renderApp('/shop/staff')
    await screen.findByRole('heading', { name: 'Staff' })
    await waitFor(() => expect(document.title).toBe('Staff · WashMate'))

    await user.click(screen.getByRole('link', { name: 'Opening hours' }))

    await waitFor(() => expect(document.title).toBe('Opening hours · WashMate'))
    expect(document.activeElement).toBe(screen.getByRole('main'))
  })

  it('a "Skip to main content" link comes first', async () => {
    fakeShopBackend()
    const { user } = renderApp('/shop/staff')
    await screen.findByRole('heading', { name: 'Staff' })
    await user.tab()
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveFocus()
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute('href', '#main')
  })

  it('public pages too', async () => {
    renderApp('/login')
    await waitFor(() => expect(document.title).toBe('Log in · WashMate'))
  })
})

describe('when a page cannot be shown', () => {
  function renderCrash(error: Error) {
    vi.spyOn(console, 'error').mockImplementation(() => {}) // React logs the caught error
    const Boom = () => { throw error }
    const router = createMemoryRouter([{ path: '/', element: <Boom />, errorElement: <RouteError /> }])
    render(<RouterProvider router={router} />)
    return userEvent.setup()
  }

  it('a crash shows a calm message with Reload, not a stack trace', async () => {
    renderCrash(new TypeError("Cannot read properties of undefined (reading 'name')"))
    expect(await screen.findByRole('heading', { name: 'Something went wrong' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()
    expect(screen.queryByText(/Cannot read properties/)).not.toBeInTheDocument()
  })

  it('a page file from an older version (after an update) asks to reload', async () => {
    renderCrash(new TypeError('Failed to fetch dynamically imported module: https://x/assets/OrdersPage-abc.js'))
    expect(await screen.findByRole('heading', { name: 'The dashboard has been updated' })).toBeInTheDocument()
  })

  it('recognises each browser’s wording', () => {
    expect(isStaleBuild(new TypeError('error loading dynamically imported module'))).toBe(true) // Firefox
    expect(isStaleBuild(new TypeError('Importing a module script failed.'))).toBe(true) // Safari
    expect(isStaleBuild(new Error('Network down'))).toBe(false)
  })
})

describe('fileUrl', () => {
  it('points uploads at the API when it is on another domain', () => {
    expect(fileUrl('/uploads/shops/1/a.jpg', '')).toBe('/uploads/shops/1/a.jpg')
    expect(fileUrl('/uploads/shops/1/a.jpg', 'https://api.washmate.app')).toBe('https://api.washmate.app/uploads/shops/1/a.jpg')
    expect(fileUrl('https://cdn.example.com/a.jpg', 'https://api.washmate.app')).toBe('https://cdn.example.com/a.jpg')
  })
})
