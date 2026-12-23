// Small input checks shared by the forms. They mirror the backend's rules so the user hears about
// a mistake at once; the backend still checks everything.

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function isEmail(value: string): boolean {
  return EMAIL_PATTERN.test(value.trim())
}

/** Loose check; the backend normalizes and validates the number (012 345 678 -> +85512345678). */
export function looksLikePhone(value: string): boolean {
  return /^\+?[\d\s\-().]{8,20}$/.test(value.trim()) && value.replace(/\D/g, '').length >= 8
}

/** Password rules of the backend (8+ characters, bcrypt's 72-byte limit) plus "repeat password". */
export function validatePassword(
  password: string,
  confirm: string,
  key = 'owner.password',
): Record<string, string> {
  const errors: Record<string, string> = {}
  if (password.length < 8) errors[key] = 'Use at least 8 characters.'
  else if (new TextEncoder().encode(password).length > 72) errors[key] = 'The password is too long.'
  if (confirm !== password) errors.confirmPassword = 'The passwords don’t match.'
  return errors
}

/**
 * A decimal with at most 2 places inside [min, max], like the backend's Money / WeightKg /
 * RadiusKm / PricePerKg types. Returns an error message, or null when fine.
 */
export function decimalProblem(
  value: string,
  { min, max, minExclusive = false, unit = '' }: { min: number; max: number; minExclusive?: boolean; unit?: string },
): string | null {
  const text = value.trim()
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return 'Enter a number with at most 2 decimals, e.g. 1.50.'
  const n = Number(text)
  const suffix = unit ? ` ${unit}` : ''
  if (minExclusive ? n <= min : n < min) {
    return minExclusive ? `Must be more than ${min}${suffix}.` : `Must be at least ${min}${suffix}.`
  }
  if (n > max) return `Must be at most ${max}${suffix}.`
  return null
}
