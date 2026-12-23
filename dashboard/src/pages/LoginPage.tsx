import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router'
import { errorMessage } from '../api/formErrors'
import type { Role } from '../api/types'
import { canOpen } from '../app/pages'
import { useAuth } from '../auth/context'
import { homePath } from '../auth/roles'
import { AuthShell } from '../components/AuthShell'
import { Alert, Button, FullPage, Spinner, TextField } from '../components/ui'

export function LoginPage() {
  const { state, user, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const navState = location.state as { from?: string; success?: string } | null
  const from = navState?.from

  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  /** Back to the page the user wanted, if their role may open it; otherwise their home page. */
  function targetFor(role: Role): string {
    return from && canOpen(from.split('?')[0], role) ? from : homePath(role)
  }

  if (state.status === 'loading') {
    return (
      <FullPage>
        <Spinner label="Signing you in…" />
      </FullPage>
    )
  }
  if (user) return <Navigate to={targetFor(user.role)} replace />

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const loggedIn = await login(identifier.trim(), password)
      navigate(targetFor(loggedIn.role), { replace: true })
    } catch (err) {
      setError(errorMessage(err))
      setPassword('')
    } finally {
      setSubmitting(false)
    }
  }

  const notice = state.status === 'anonymous' ? state.notice : undefined

  return (
    <AuthShell
      title="Log in"
      subtitle="Use your phone number or email."
      footer={
        <>
          Own a laundry shop?{' '}
          <Link to="/register" className="font-medium text-brand-700 hover:underline">
            Register your shop
          </Link>
        </>
      }
    >
      <form className="space-y-4" onSubmit={handleSubmit} noValidate>
        {error ? (
          <Alert tone="danger">{error}</Alert>
        ) : navState?.success ? (
          <Alert tone="success">{navState.success}</Alert>
        ) : (
          notice && <Alert tone="warning">{notice}</Alert>
        )}
        <TextField
          id="identifier"
          label="Phone or email"
          autoComplete="username"
          placeholder="012 345 678 or you@example.com"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          required
        />
        <TextField
          id="password"
          label="Password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        <div className="text-right">
          <Link to="/forgot-password" className="text-sm font-medium text-brand-700 hover:underline">
            Forgot password?
          </Link>
        </div>
        <Button
          type="submit"
          className="w-full"
          disabled={submitting || identifier.trim().length < 3 || password.length === 0}
        >
          {submitting ? 'Logging in…' : 'Log in'}
        </Button>
      </form>
    </AuthShell>
  )
}
