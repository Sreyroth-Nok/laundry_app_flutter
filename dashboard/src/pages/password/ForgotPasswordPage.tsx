// FR-05 step 1: ask for a 6-digit code by email.
// The backend gives the same answer whether or not the email has an account, so this page does
// too: it always moves on to "enter the code".

import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { authApi } from '../../api/endpoints'
import { errorMessage, serverFieldErrors } from '../../api/formErrors'
import { AuthShell } from '../../components/AuthShell'
import { Alert, Button, TextField } from '../../components/ui'
import { isEmail } from '../../lib/validation'

export function ForgotPasswordPage() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [fieldError, setFieldError] = useState<string | undefined>()
  const [sending, setSending] = useState(false)

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    setFieldError(undefined)
    const value = email.trim().toLowerCase()
    if (!isEmail(value)) {
      setFieldError('Enter the email address of your account.')
      return
    }
    setSending(true)
    try {
      const res = await authApi.forgotPassword(value)
      navigate('/reset-password', { state: { email: value, sent: res.message } })
    } catch (err) {
      const fields = serverFieldErrors(err)
      if (fields.email) setFieldError(fields.email)
      else setError(errorMessage(err)) // e.g. 429: too many requests, with when to try again
      setSending(false)
    }
  }

  return (
    <AuthShell
      title="Forgot your password?"
      subtitle="Enter your account email and we’ll send you a 6-digit code."
      footer={
        <Link to="/login" className="font-medium text-brand-700 hover:underline">
          Back to log in
        </Link>
      }
    >
      <form className="space-y-4" onSubmit={handleSubmit} noValidate>
        {error && <Alert tone="danger">{error}</Alert>}
        <TextField
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={fieldError}
        />
        <Button type="submit" className="w-full" disabled={sending}>
          {sending ? 'Sending…' : 'Send code'}
        </Button>
      </form>
    </AuthShell>
  )
}
