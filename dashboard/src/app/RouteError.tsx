// What the user sees when a page fails to render, instead of React Router's developer screen.
//
// The common case in production: the dashboard was updated while this tab was open, so the page
// file the tab asks for no longer exists (each build gives files new names). Reloading fixes it.

import { Link, isRouteErrorResponse, useRouteError } from 'react-router'
import { Button } from '../components/ui'
import { isStaleBuild } from './staleBuild'

export function RouteError() {
  const error = useRouteError()
  const stale = isStaleBuild(error)
  if (import.meta.env.DEV && !stale) console.error(error) // keep the details for developers

  return (
    <div role="alert" className="mx-auto mt-16 max-w-md text-center">
      <h1 className="text-xl font-semibold text-slate-900">
        {stale ? 'The dashboard has been updated' : isRouteErrorResponse(error) && error.status === 404 ? 'Page not found' : 'Something went wrong'}
      </h1>
      <p className="mt-2 text-sm text-slate-500">
        {stale
          ? 'Reload to get the new version. Nothing you saved is lost.'
          : 'This page could not be shown. Reloading usually helps; if it keeps happening, tell WashMate support what you were doing.'}
      </p>
      <div className="mt-5 flex justify-center gap-3">
        <Button onClick={() => window.location.reload()}>Reload</Button>
        <Link to="/" reloadDocument className="inline-flex items-center rounded-lg px-4 py-2 text-sm font-medium text-brand-700 hover:underline">
          Go to your dashboard
        </Link>
      </div>
    </div>
  )
}
