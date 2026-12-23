// A one-time message passed to the next page through navigation state:
//   navigate('/shop', { state: { flash: { tone: 'success', title: '...' } } })
// AppLayout shows it above the page. It disappears on the next navigation.

export interface Flash {
  tone: 'success' | 'warning'
  title: string
  lines?: string[]
}

export function readFlash(state: unknown): Flash | null {
  const flash = (state as { flash?: Flash } | null)?.flash
  return flash && typeof flash.title === 'string' ? flash : null
}
