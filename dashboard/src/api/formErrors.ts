// Turn a backend error into messages for individual form fields.
//
// 422 VALIDATION_ERROR carries Pydantic's details: [{loc: ["body", "owner", "phone"], msg: "..."}].
// We key them by the path after "body" ("owner.phone"), so a form can show each message under
// the right input. Conflicts like PHONE_TAKEN are mapped by the caller (see `codeFields`).

import { ApiError } from './client'

export type FieldErrors = Record<string, string>

function clean(msg: string | undefined): string {
  const text = (msg ?? 'Invalid value').replace(/^Value error, /, '')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

export function serverFieldErrors(err: unknown, codeFields: Record<string, string> = {}): FieldErrors {
  if (!(err instanceof ApiError)) return {}
  const mapped = codeFields[err.code]
  if (mapped) return { [mapped]: err.message }
  if (err.code !== 'VALIDATION_ERROR' || !Array.isArray(err.details)) return {}

  const out: FieldErrors = {}
  for (const detail of err.details as Array<{ loc?: unknown[]; msg?: string }>) {
    const key = (detail.loc ?? []).filter((part) => part !== 'body').join('.')
    if (key && !(key in out)) out[key] = clean(detail.msg)
  }
  return out
}

export function errorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : 'Something went wrong. Please try again.'
}
