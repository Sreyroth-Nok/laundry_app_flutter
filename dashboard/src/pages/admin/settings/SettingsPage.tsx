// /admin/settings: platform settings (PRD 5.3). For now one: the price approval threshold.

import { useState, type FormEvent } from 'react'
import { useAdminSettings, useUpdateAdminSettings } from '../../../api/adminQueries'
import { errorMessage, serverFieldErrors } from '../../../api/formErrors'
import type { PlatformSettings } from '../../../api/types'
import { Alert, Button, Card, PageHeader, Spinner, TextField } from '../../../components/ui'
import { formatDay, splitIso } from '../../../lib/time'
import { exampleText, showPct, thresholdProblem } from './settingsForm'

const FIELD = 'price_approval_threshold_pct'

export function SettingsPage() {
  const { data, isPending, error } = useAdminSettings()
  return (
    <>
      <PageHeader title="Settings" description="Rules that apply to every shop on WashMate." />
      {isPending ? <Spinner /> : error ? <Alert tone="danger">{errorMessage(error)}</Alert> : <ThresholdForm settings={data} />}
    </>
  )
}

function ThresholdForm({ settings }: { settings: PlatformSettings }) {
  const saved = showPct(settings.price_approval_threshold_pct)
  const [value, setValue] = useState(saved)
  const [problem, setProblem] = useState<string | null>(null)
  const [justSaved, setJustSaved] = useState(false)
  const save = useUpdateAdminSettings()
  const dirty = value.trim() !== saved
  const serverProblem = save.isError ? serverFieldErrors(save.error)[FIELD] : undefined
  // the example follows what is typed, as long as it is a valid value
  const example = thresholdProblem(value) ? saved : value.trim()

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const found = thresholdProblem(value)
    setProblem(found)
    if (found) return
    save.mutate(value.trim(), {
      onSuccess: (next) => {
        setValue(showPct(next.price_approval_threshold_pct)) // the server's rounding wins
        setJustSaved(true)
      },
    })
  }

  return (
    <Card title="Price approval">
      <p className="mb-4 text-sm text-slate-600">
        When a shop weighs the laundry, the final price can differ from the estimate the customer booked with.
        If it is too far above it, the order waits until the customer approves or declines.
      </p>
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {justSaved && !dirty && <Alert tone="success">Saved. It applies from the next weighing.</Alert>}
        {save.isError && !serverProblem && <Alert tone="danger">{errorMessage(save.error)}</Alert>}

        <TextField
          id="threshold"
          label="Approval needed above (%)"
          inputMode="decimal"
          autoComplete="off"
          className="w-48"
          value={value}
          error={problem ?? serverProblem}
          onChange={(e) => {
            setValue(e.target.value)
            setProblem(null)
            setJustSaved(false)
            save.reset()
          }}
        />
        <p className="text-sm text-slate-700" aria-live="polite">{exampleText(example)}</p>
        <p className="text-xs text-slate-500">
          Orders already waiting for a customer’s approval keep waiting.{' '}
          {settings.updated_at ? `Last changed ${lastChanged(settings.updated_at)}.` : 'This is the default value: it has never been changed.'}
        </p>

        <div className="flex justify-end gap-3">
          {dirty && (
            <Button variant="secondary" onClick={() => { setValue(saved); setProblem(null); save.reset() }}>
              Undo
            </Button>
          )}
          <Button type="submit" disabled={!dirty || save.isPending}>
            {save.isPending ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </form>
    </Card>
  )
}

/** "Wed 23 Dec 2026, 14:05" (Cambodia time, as sent) */
function lastChanged(iso: string): string {
  const { date, time } = splitIso(iso)
  return `${formatDay(date, { year: true })}, ${time}`
}
