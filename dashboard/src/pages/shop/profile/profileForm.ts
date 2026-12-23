// The Shop profile form: Shop (from the API) <-> form fields <-> PUT /api/my-shop body.
// Error keys are the API field names ("delivery_fee"), so browser and backend errors line up.

import type { FieldErrors } from '../../../api/formErrors'
import type { Shop, ShopUpdateInput } from '../../../api/types'
import type { LatLng } from '../../../components/geo'
import { trimDecimal } from '../../../lib/format'
import { decimalProblem, isEmail, looksLikePhone } from '../../../lib/validation'

export interface ProfileForm {
  name: string
  description: string
  phone: string
  email: string
  address: string
  location: LatLng
  serviceRadius: string
  deliveryFee: string
  minWeight: string
}

export function fromShop(shop: Shop): ProfileForm {
  return {
    name: shop.name,
    description: shop.description ?? '',
    phone: shop.phone,
    email: shop.email ?? '',
    address: shop.address,
    location: { lat: Number(shop.latitude), lng: Number(shop.longitude) },
    serviceRadius: trimDecimal(shop.service_radius_km),
    deliveryFee: trimDecimal(shop.delivery_fee),
    minWeight: trimDecimal(shop.min_weight_kg),
  }
}

/** Has the user changed anything compared to the saved shop? */
export function isDirty(form: ProfileForm, shop: Shop): boolean {
  return JSON.stringify(form) !== JSON.stringify(fromShop(shop))
}

export function validateProfile(form: ProfileForm): FieldErrors {
  const errors: FieldErrors = {}
  if (form.name.trim().length < 2) errors.name = 'Enter the shop name.'
  if (!looksLikePhone(form.phone)) errors.phone = 'Enter a phone number, e.g. 012 345 678.'
  if (form.email.trim() && !isEmail(form.email)) errors.email = 'Enter a valid email.'
  if (form.address.trim().length < 5) errors.address = 'Enter the shop address.'

  const radius = decimalProblem(form.serviceRadius, { min: 0.5, max: 50, unit: 'km' })
  if (radius) errors.service_radius_km = radius
  const fee = decimalProblem(form.deliveryFee, { min: 0, max: 1000, unit: 'USD' })
  if (fee) errors.delivery_fee = fee
  const weight = decimalProblem(form.minWeight, { min: 0, max: 50, unit: 'kg' })
  if (weight) errors.min_weight_kg = weight
  return errors
}

export function toUpdate(form: ProfileForm): ShopUpdateInput {
  return {
    name: form.name.trim(),
    description: form.description.trim() || null,
    phone: form.phone.trim(),
    email: form.email.trim().toLowerCase() || null,
    address: form.address.trim(),
    latitude: form.location.lat.toFixed(7),
    longitude: form.location.lng.toFixed(7),
    service_radius_km: form.serviceRadius.trim(),
    delivery_fee: form.deliveryFee.trim(),
    min_weight_kg: form.minWeight.trim(),
  }
}
