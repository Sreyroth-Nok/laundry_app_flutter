// FR-07: a shop owner registers on the web dashboard.
//
// 1. Check the form in the browser (validate.ts).
// 2. POST /api/auth/register-shop  -> creates the owner + a PENDING shop, and logs the owner in.
// 3. Upload the shop photo, then the optional business document, with the new login.
// 4. Go to the shop overview, which shows "waiting for approval".
//
// If an upload fails in step 3 the account already exists, so we don't show an error page:
// the owner lands on the dashboard with a warning and can upload again from Shop profile.

import { useQueryClient } from '@tanstack/react-query'
import { Suspense, lazy, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { authApi, myShopApi, queryKeys } from '../../api/endpoints'
import { errorMessage, serverFieldErrors, type FieldErrors } from '../../api/formErrors'
import { saveSession } from '../../api/session'
import { useAuth } from '../../auth/context'
import { homePath } from '../../auth/roles'
import { AuthShell } from '../../components/AuthShell'
import { ImageField } from '../../components/ImageField'
import type { LatLng } from '../../components/geo'
import { Alert, Button, Spinner, TextArea, TextField } from '../../components/ui'
import type { Flash } from '../../layout/flash'
import { EMPTY_FORM, toRequest, validateRegister, type RegisterForm } from './validate'

const LocationPicker = lazy(() => import('../../components/LocationPicker'))

/** Backend conflict codes -> the field they belong to. */
const CONFLICT_FIELDS = { PHONE_TAKEN: 'owner.phone', EMAIL_TAKEN: 'owner.email' }

type Phase = 'editing' | 'creating' | 'uploading'

export function RegisterShopPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [form, setForm] = useState<RegisterForm>(EMPTY_FORM)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [phase, setPhase] = useState<Phase>('editing')
  const [locating, setLocating] = useState(false)

  // Already logged in: nothing to register. (Not while submitting: saving the new login makes
  // `user` appear before the uploads have finished.)
  if (user && phase === 'editing') return <Navigate to={homePath(user.role)} replace />

  function set<K extends keyof RegisterForm>(key: K, value: RegisterForm[K]) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  function locateMe() {
    if (!('geolocation' in navigator)) {
      setErrors((e) => ({ ...e, 'shop.location': 'This browser can’t share its location. Click the map instead.' }))
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false)
        set('location', { lat: pos.coords.latitude, lng: pos.coords.longitude })
      },
      () => {
        setLocating(false)
        setErrors((e) => ({ ...e, 'shop.location': 'Couldn’t get your location. Click the map instead.' }))
      },
      { enableHighAccuracy: true, timeout: 10_000 },
    )
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setFormError(null)
    const found = validateRegister(form)
    setErrors(found)
    if (Object.keys(found).length > 0) {
      setFormError('Please correct the highlighted fields.')
      return
    }

    setPhase('creating')
    let created
    try {
      created = await authApi.registerShop(toRequest(form))
    } catch (err) {
      const fields = serverFieldErrors(err, CONFLICT_FIELDS)
      // The map is one field on screen but two in the API.
      if (fields['shop.latitude'] || fields['shop.longitude']) {
        fields['shop.location'] = fields['shop.latitude'] ?? fields['shop.longitude']
      }
      setErrors(fields)
      setFormError(Object.keys(fields).length > 0 ? 'Please correct the highlighted fields.' : errorMessage(err))
      setPhase('editing')
      return
    }

    saveSession(created) // logged in as the new owner from here on
    setPhase('uploading')
    const problems: string[] = []
    try {
      await myShopApi.uploadImage(form.image!)
    } catch (err) {
      problems.push(`Shop photo: ${errorMessage(err)}`)
    }
    if (form.document) {
      try {
        await myShopApi.uploadDocument(form.document)
      } catch (err) {
        problems.push(`Business document: ${errorMessage(err)}`)
      }
    }
    await queryClient.invalidateQueries({ queryKey: queryKeys.myShop })

    const flash: Flash =
      problems.length === 0
        ? { tone: 'success', title: 'Your shop is registered. We’ll review it soon.' }
        : {
            tone: 'warning',
            title: 'Your shop is registered, but an upload failed. You can upload it again from Shop profile.',
            lines: problems,
          }
    navigate('/shop', { replace: true, state: { flash } })
  }

  const busy = phase !== 'editing'

  return (
    <AuthShell
      wide
      title="Register your shop"
      subtitle="After you register, WashMate reviews your shop. Customers can find it once it is approved."
      footer={
        <>
          Already registered?{' '}
          <Link to="/login" className="font-medium text-brand-700 hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-8">
        {formError && <Alert tone="danger">{formError}</Alert>}

        <fieldset className="space-y-4" disabled={busy}>
          <legend className="mb-2 text-sm font-semibold tracking-wide text-slate-500 uppercase">About you</legend>
          <TextField id="owner-name" label="Your name" autoComplete="name" value={form.ownerName}
            onChange={(e) => set('ownerName', e.target.value)} error={errors['owner.name']} />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField id="owner-phone" label="Your phone" type="tel" autoComplete="tel" placeholder="012 345 678"
              value={form.ownerPhone} onChange={(e) => set('ownerPhone', e.target.value)} error={errors['owner.phone']}
              hint="You log in with this number." />
            <TextField id="owner-email" label="Your email" type="email" autoComplete="email" value={form.ownerEmail}
              onChange={(e) => set('ownerEmail', e.target.value)} error={errors['owner.email']}
              hint="Needed if you forget your password." />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField id="password" label="Password" type="password" autoComplete="new-password" value={form.password}
              onChange={(e) => set('password', e.target.value)} error={errors['owner.password']} hint="At least 8 characters." />
            <TextField id="confirm-password" label="Repeat password" type="password" autoComplete="new-password"
              value={form.confirmPassword} onChange={(e) => set('confirmPassword', e.target.value)}
              error={errors.confirmPassword} />
          </div>
        </fieldset>

        <fieldset className="space-y-4" disabled={busy}>
          <legend className="mb-2 text-sm font-semibold tracking-wide text-slate-500 uppercase">Your shop</legend>
          <TextField id="shop-name" label="Shop name" value={form.shopName}
            onChange={(e) => set('shopName', e.target.value)} error={errors['shop.name']} />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField id="shop-phone" label="Shop phone (optional)" type="tel" value={form.shopPhone}
              onChange={(e) => set('shopPhone', e.target.value)} error={errors['shop.phone']}
              hint="Leave empty to use your phone." />
            <TextField id="shop-email" label="Shop email (optional)" type="email" value={form.shopEmail}
              onChange={(e) => set('shopEmail', e.target.value)} error={errors['shop.email']} />
          </div>
          <TextField id="shop-address" label="Address" autoComplete="street-address" placeholder="House 12, Street 271, Phnom Penh"
            value={form.address} onChange={(e) => set('address', e.target.value)} error={errors['shop.address']} />
          <TextArea id="shop-description" label="Description (optional)" maxLength={2000} value={form.description}
            onChange={(e) => set('description', e.target.value)} error={errors['shop.description']}
            placeholder="Opening years, specialities, what makes your shop different…" />

          <div role="group" aria-labelledby="shop-location-label" className="space-y-2">
            <p id="shop-location-label" className="text-sm font-medium text-slate-700">Location on the map</p>
            <Suspense fallback={<div className="flex h-72 items-center justify-center rounded-lg border border-slate-300"><Spinner label="Loading map…" /></div>}>
              <LocationPicker value={form.location} onChange={(value: LatLng) => set('location', value)} />
            </Suspense>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-600" aria-live="polite">
                {form.location
                  ? `Pin: ${form.location.lat.toFixed(5)}, ${form.location.lng.toFixed(5)}`
                  : 'No pin yet: click the map where your shop is.'}
              </p>
              <Button variant="secondary" onClick={locateMe} disabled={locating}>
                {locating ? 'Finding you…' : 'Use my current location'}
              </Button>
            </div>
            {errors['shop.location'] && (
              <p className="text-xs font-medium text-red-600">{errors['shop.location']}</p>
            )}
            <p className="text-xs text-slate-500">Customers within your service radius of this pin can book you.</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <ImageField id="shop-image" label="Shop photo" hint="JPG, PNG or WebP, up to 5 MB." error={errors.image}
              onChange={(file) => set('image', file)} />
            <ImageField id="shop-document" label="Business document (optional)"
              hint="A photo of your business licence. Only WashMate staff can see it." error={errors.document}
              onChange={(file) => set('document', file)} />
          </div>
        </fieldset>

        <Button type="submit" className="w-full" disabled={busy}>
          {phase === 'creating' ? 'Creating your account…' : phase === 'uploading' ? 'Uploading photos…' : 'Register shop'}
        </Button>
      </form>
    </AuthShell>
  )
}
