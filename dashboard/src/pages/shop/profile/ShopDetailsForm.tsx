import { Suspense, lazy, useState, type FormEvent } from 'react'
import { errorMessage, serverFieldErrors, type FieldErrors } from '../../../api/formErrors'
import { useUpdateShop } from '../../../api/queries'
import type { Shop } from '../../../api/types'
import { Alert, Button, Card, Spinner, TextArea, TextField } from '../../../components/ui'
import { fromShop, isDirty, toUpdate, validateProfile, type ProfileForm } from './profileForm'

const LocationPicker = lazy(() => import('../../../components/LocationPicker'))

/**
 * PUT /api/my-shop sends the WHOLE form (the backend replaces every field), so the form starts
 * from the saved shop and is reset to the server's answer after saving (it normalizes the phone).
 */
export function ShopDetailsForm({ shop }: { shop: Shop }) {
  const [form, setForm] = useState<ProfileForm>(() => fromShop(shop))
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saved, setSaved] = useState(false)
  const update = useUpdateShop()

  function set<K extends keyof ProfileForm>(key: K, value: ProfileForm[K]) {
    setSaved(false)
    setForm((f) => ({ ...f, [key]: value }))
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const found = validateProfile(form)
    setErrors(found)
    if (Object.keys(found).length > 0) return
    update.mutate(toUpdate(form), {
      onSuccess: (savedShop) => {
        setForm(fromShop(savedShop))
        setSaved(true)
      },
      onError: (err) => {
        const fields = serverFieldErrors(err)
        if (fields.latitude || fields.longitude) fields.location = fields.latitude ?? fields.longitude
        setErrors(fields)
      },
    })
  }

  const fieldsFromServer = update.isError && Object.keys(errors).length > 0
  const dirty = isDirty(form, shop)

  return (
    <Card title="Shop details">
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {saved && !dirty && <Alert tone="success">Your changes are saved.</Alert>}
        {update.isError && !fieldsFromServer && <Alert tone="danger">{errorMessage(update.error)}</Alert>}

        <TextField id="name" label="Shop name" value={form.name} onChange={(e) => set('name', e.target.value)} error={errors.name} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField id="phone" label="Shop phone" type="tel" value={form.phone}
            onChange={(e) => set('phone', e.target.value)} error={errors.phone} />
          <TextField id="email" label="Shop email (optional)" type="email" value={form.email}
            onChange={(e) => set('email', e.target.value)} error={errors.email} />
        </div>
        <TextField id="address" label="Address" value={form.address}
          onChange={(e) => set('address', e.target.value)} error={errors.address} />
        <TextArea id="description" label="Description (optional)" maxLength={2000} value={form.description}
          onChange={(e) => set('description', e.target.value)} error={errors.description} />

        <div role="group" aria-labelledby="location-label" className="space-y-2">
          <p id="location-label" className="text-sm font-medium text-slate-700">Location on the map</p>
          <Suspense fallback={<div className="flex h-72 items-center justify-center rounded-lg border border-slate-300"><Spinner label="Loading map…" /></div>}>
            <LocationPicker value={form.location} onChange={(value) => set('location', value)} />
          </Suspense>
          <p className="text-xs text-slate-600" aria-live="polite">
            Pin: {form.location.lat.toFixed(5)}, {form.location.lng.toFixed(5)} (click the map to move it)
          </p>
          {errors.location && <p className="text-xs font-medium text-red-600">{errors.location}</p>}
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <TextField id="service-radius" label="Service radius (km)" inputMode="decimal" value={form.serviceRadius}
            onChange={(e) => set('serviceRadius', e.target.value)} error={errors.service_radius_km}
            hint="Customers farther than this from your pin can’t book you." />
          <TextField id="delivery-fee" label="Delivery fee (USD)" inputMode="decimal" value={form.deliveryFee}
            onChange={(e) => set('deliveryFee', e.target.value)} error={errors.delivery_fee}
            hint="One flat fee added to every order." />
          <TextField id="min-weight" label="Minimum weight (kg)" inputMode="decimal" value={form.minWeight}
            onChange={(e) => set('minWeight', e.target.value)} error={errors.min_weight_kg}
            hint="Lighter orders are charged as this weight." />
        </div>
        <p className="text-xs text-slate-500">
          Changes apply to new orders. Orders already booked keep the fee and minimum weight they were booked with.
        </p>

        <div className="flex justify-end gap-3">
          <Button variant="secondary" disabled={!dirty || update.isPending}
            onClick={() => { setForm(fromShop(shop)); setErrors({}) }}>
            Discard changes
          </Button>
          <Button type="submit" disabled={!dirty || update.isPending}>
            {update.isPending ? 'Saving…' : 'Save changes'}
          </Button>
        </div>
      </form>
    </Card>
  )
}
