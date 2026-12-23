// Checks done in the browser before sending, so common mistakes are shown instantly.
// The backend checks everything again; its answers are mapped to the same field keys.
// Keys follow the request body ("owner.phone", "shop.address") so both kinds of error line up.

import type { FieldErrors } from '../../api/formErrors'
import type { ShopRegisterInput } from '../../api/types'
import { imageFileProblem } from '../../components/imageFile'
import type { LatLng } from '../../components/geo'
import { isEmail, looksLikePhone, validatePassword } from '../../lib/validation'

export interface RegisterForm {
  ownerName: string
  ownerPhone: string
  ownerEmail: string
  password: string
  confirmPassword: string
  shopName: string
  shopPhone: string
  shopEmail: string
  description: string
  address: string
  location: LatLng | null
  image: File | null
  document: File | null
}

export const EMPTY_FORM: RegisterForm = {
  ownerName: '',
  ownerPhone: '',
  ownerEmail: '',
  password: '',
  confirmPassword: '',
  shopName: '',
  shopPhone: '',
  shopEmail: '',
  description: '',
  address: '',
  location: null,
  image: null,
  document: null,
}

export function validateRegister(form: RegisterForm): FieldErrors {
  const errors: FieldErrors = {}

  if (form.ownerName.trim().length < 2) errors['owner.name'] = 'Enter your full name.'
  if (!looksLikePhone(form.ownerPhone)) errors['owner.phone'] = 'Enter a phone number, e.g. 012 345 678.'
  // The API allows no email, but the owner needs one to reset a forgotten password.
  if (!isEmail(form.ownerEmail)) errors['owner.email'] = 'Enter your email address.'
  Object.assign(errors, validatePassword(form.password, form.confirmPassword))

  if (form.shopName.trim().length < 2) errors['shop.name'] = 'Enter the shop name.'
  if (form.shopPhone.trim() && !looksLikePhone(form.shopPhone)) errors['shop.phone'] = 'Enter a phone number.'
  if (form.shopEmail.trim() && !isEmail(form.shopEmail)) errors['shop.email'] = 'Enter a valid email.'
  if (form.address.trim().length < 5) errors['shop.address'] = 'Enter the shop address.'
  if (!form.location) errors['shop.location'] = 'Click the map to place your shop.'

  if (!form.image) errors.image = 'Add a photo of your shop.'
  else errors.image = imageFileProblem(form.image) ?? ''
  if (form.document) errors.document = imageFileProblem(form.document) ?? ''

  // Drop the empty entries left by the image checks.
  return Object.fromEntries(Object.entries(errors).filter(([, message]) => message))
}

/** The JSON body for POST /api/auth/register-shop. Call only after validateRegister passes. */
export function toRequest(form: RegisterForm): ShopRegisterInput {
  const optional = (value: string) => value.trim() || null
  return {
    owner: {
      name: form.ownerName.trim(),
      phone: form.ownerPhone.trim(),
      email: form.ownerEmail.trim().toLowerCase(),
      password: form.password,
    },
    shop: {
      name: form.shopName.trim(),
      phone: optional(form.shopPhone),
      email: optional(form.shopEmail.toLowerCase()),
      description: optional(form.description),
      address: form.address.trim(),
      // 7 decimals is what the database keeps (about 1 cm).
      latitude: form.location!.lat.toFixed(7),
      longitude: form.location!.lng.toFixed(7),
    },
  }
}
