// The bell in the top bar: links to /notifications and shows how many are unread (polled every 30 s).

import { NavLink } from 'react-router'
import { useUnreadCount } from '../api/notificationQueries'
import { cx } from '../components/cx'

export function NotificationBell() {
  const unread = useUnreadCount().data ?? 0
  const label = unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'
  return (
    <NavLink
      to="/notifications"
      aria-label={label}
      title={label}
      className={({ isActive }) =>
        cx('relative rounded-lg p-2 hover:bg-slate-100', isActive ? 'text-brand-700' : 'text-slate-600 hover:text-slate-900')
      }
    >
      <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
        <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      </svg>
      {unread > 0 && (
        <span aria-hidden className="absolute -top-0.5 -right-0.5 min-w-5 rounded-full bg-red-600 px-1.5 text-center text-xs leading-5 font-semibold text-white">
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </NavLink>
  )
}
