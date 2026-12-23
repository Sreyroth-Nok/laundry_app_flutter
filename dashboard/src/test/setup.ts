import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterEach, vi } from 'vitest'
import { clearSession } from '../api/session'

// findBy*/waitFor give up after 1 s by default; a loaded machine sometimes needs longer to render a page.
configure({ asyncUtilTimeout: 3000 })

afterEach(() => {
  cleanup() // unmount first, so no provider hears the session being cleared
  clearSession() // forget the in-memory access token between tests
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
