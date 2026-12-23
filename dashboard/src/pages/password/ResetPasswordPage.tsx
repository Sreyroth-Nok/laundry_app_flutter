// FR-05 step 2: the code from the email + a new password.
// On success the backend logs the account out on every device, so this browser forgets its
// login too, and the user logs in again with the new password.

import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { authApi } from '../../api/endpoints'
import { errorMessage, serverFieldErrors, type FieldErrors } from '../../api/formErrors'
import { clearSession } from '../../api/session'
import { AuthShell } from '../../components/AuthShell'
import { Alert, Button, TextField } from '../../components/ui'
import { validatePassword } from '../../lib/validation'

export function ResetPasswordPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const state = location.state as { email?: string; sent?: string } | null

  const [email, setEmail] = useState(state?.email ?? '')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(state?.sent ?? null)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    const found: FieldErrors = { ...validatePassword(password, confirm, 'new_password') }
    if (!email.trim()) found.email = 'Enter your account email.'
    if (!/^\d{6}$/.test(code)) found.code = 'Enter the 6 digits from the email.'
    setErrors(found)
    if (Object.keys(found).length > 0) return

    setBusy(true)
    try {
      await authApi.resetPassword(email.trim().toLowerCase(), code, password)
    } catch (err) {
      const fields = serverFieldErrors(err)
      setErrors(fields)
      // INVALID_RESET_CODE covers wrong, expired, used up and unknown email alike.
      if (Object.keys(fields).length === 0) setError(errorMessage(err))
      setCode('')
      setBusy(false)
      return
    }
    clearSession()
    navigate('/login', {
      replace: true,
      state: { success: 'Your password has been changed. Log in with your new password.' },
    })
  }

  async function resend() {
    setError(null)
    setInfo(null)
    if (!email.trim()) {
      setErrors({ email: 'Enter your account email first.' })
      return
    }
    try {
      const res = await authApi.forgotPassword(email.trim().toLowerCase())
      setInfo(res.message)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  return (
    <AuthShell
      title="Choose a new password"
      subtitle="The code from the email works once and expires after 15 minutes."
      footer={
        <Link to="/login" className="font-medium text-brand-700 hover:underline">
          Back to log in
        </Link>
      }
    >
      <form className="space-y-4" onSubmit={handleSubmit} noValidate>
        {error ? <Alert tone="danger">{error}</Alert> : info && <Alert tone="info">{info}</Alert>}
        <TextField id="email" label="Email" type="email" autoComplete="email" value={email}
          onChange={(e) => setEmail(e.target.value)} error={errors.email} />
        <TextField id="code" label="6-digit code" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
          value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} error={errors.code} />
        <TextField id="new-password" label="New password" type="password" autoComplete="new-password"
          value={password} onChange={(e) => setPassword(e.target.value)} error={errors.new_password}
          hint="At least 8 characters." />
        <TextField id="confirm-password" label="Repeat new password" type="password" autoComplete="new-password"
          value={confirm} onChange={(e) => setConfirm(e.target.value)} error={errors.confirmPassword} />
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? 'Saving…' : 'Change password'}
        </Button>
        <p className="text-center text-sm text-slate-600">
          Didn’t get it?{' '}
          <button type="button" onClick={resend} className="font-medium text-brand-700 hover:underline">
            Send a new code
          </button>
        </p>
      </form>
    </AuthShell>
  )
}
