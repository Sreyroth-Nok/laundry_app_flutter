// A toggle chip for quick filters ("All", "New (3)", "Unread"). aria-pressed says which is on.

import type { ReactNode } from 'react'
import { cx } from './cx'

export function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick}
      className={cx('rounded-full border px-3 py-1 text-sm font-medium transition',
        active ? 'border-brand-700 bg-brand-700 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50')}>
      {children}
    </button>
  )
}
