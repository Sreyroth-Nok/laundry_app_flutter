import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'
import { clearSession } from '../api/session'

afterEach(() => {
  cleanup() // unmount first, so no provider hears the session being cleared
  clearSession() // forget the in-memory access token between tests
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
