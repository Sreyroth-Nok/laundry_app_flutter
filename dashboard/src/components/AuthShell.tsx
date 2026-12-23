import type { ReactNode } from 'react'
import { useDocumentTitle } from '../lib/documentTitle'
import { Brand } from './Brand'
import { cx } from './cx'

/** The frame of the public pages (login, register, forgot/reset password). */
export function AuthShell({
  title,
  subtitle,
  wide = false,
  children,
  footer,
}: {
  title: string
  subtitle?: string
  wide?: boolean
  children: ReactNode
  footer?: ReactNode
}) {
  useDocumentTitle(title)
  return (
    <div className="flex min-h-svh justify-center bg-slate-50 px-4 py-10 sm:items-center">
      <div className={cx('w-full', wide ? 'max-w-2xl' : 'max-w-sm')}>
        <div className="mb-8 flex justify-center">
          <Brand subtitle="Dashboard for shops and admins" />
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="text-xl font-semibold text-slate-900">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
        {footer && <div className="mt-6 text-center text-sm text-slate-600">{footer}</div>}
      </div>
    </div>
  )
}
