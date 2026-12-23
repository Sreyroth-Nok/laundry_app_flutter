import { useState, type FormEvent } from 'react'
import { errorMessage } from '../../../api/formErrors'
import { useMyShop, useSetOpeningHours } from '../../../api/queries'
import type { Shop } from '../../../api/types'
import { cx } from '../../../components/cx'
import { Alert, Button, Card, PageHeader, Spinner } from '../../../components/ui'
import { DAY_NAMES, fromHours, toHours, validateHours, type DayRow } from './hoursForm'

export function OpeningHoursPage() {
  const { data: shop, isPending, error } = useMyShop()
  if (isPending) return <Spinner />
  if (error) return null
  return (
    <>
      <PageHeader
        title="Opening hours"
        description="Customers can only choose pickup times inside these hours (Cambodia time)."
      />
      <HoursForm key={shop.id} shop={shop} />
    </>
  )
}

function HoursForm({ shop }: { shop: Shop }) {
  const [rows, setRows] = useState<DayRow[]>(() => fromHours(shop.opening_hours))
  const [errors, setErrors] = useState<Record<number, string>>({})
  const [saved, setSaved] = useState(false)
  const save = useSetOpeningHours()
  const neverSet = shop.opening_hours.length === 0
  const dirty = neverSet || JSON.stringify(rows) !== JSON.stringify(fromHours(shop.opening_hours))

  function update(day: number, patch: Partial<DayRow>) {
    setSaved(false)
    setRows((all) => all.map((row) => (row.day === day ? { ...row, ...patch } : row)))
  }

  function copyMondayToAll() {
    setSaved(false)
    setRows((all) => all.map((row) => ({ ...all[0], day: row.day })))
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const found = validateHours(rows)
    setErrors(found)
    if (Object.keys(found).length > 0) return
    save.mutate(toHours(rows), {
      onSuccess: (savedShop) => {
        setRows(fromHours(savedShop.opening_hours))
        setSaved(true)
      },
    })
  }

  return (
    <Card>
      <form onSubmit={handleSubmit} noValidate>
        <div className="space-y-3">
          {neverSet && (
            <Alert tone="warning" title="Opening hours are not set yet">
              Customers can’t book pickups until you save your hours. We filled in 08:00–18:00 to start with.
            </Alert>
          )}
          {saved && !dirty && <Alert tone="success">Opening hours saved.</Alert>}
          {save.isError && <Alert tone="danger">{errorMessage(save.error)}</Alert>}
        </div>

        <table className="mt-4 w-full text-sm">
          <thead>
            <tr className="text-left text-xs tracking-wide text-slate-500 uppercase">
              <th className="py-2 font-medium">Day</th>
              <th className="py-2 font-medium">Open</th>
              <th className="py-2 font-medium">From</th>
              <th className="py-2 font-medium">To</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const name = DAY_NAMES[row.day]
              return (
                <tr key={row.day} className="border-t border-slate-100 align-top">
                  <td className="py-3 pr-4 font-medium text-slate-900">{name}</td>
                  <td className="py-3 pr-4">
                    <input type="checkbox" aria-label={`${name} open`} checked={row.open}
                      onChange={(e) => update(row.day, { open: e.target.checked })}
                      className="size-4 accent-brand-700" />
                  </td>
                  <td className="py-3 pr-4">
                    <TimeInput label={`${name} opening time`} value={row.from} disabled={!row.open}
                      invalid={!!errors[row.day]} onChange={(from) => update(row.day, { from })} />
                  </td>
                  <td className="py-3">
                    <TimeInput label={`${name} closing time`} value={row.to} disabled={!row.open}
                      invalid={!!errors[row.day]} onChange={(to) => update(row.day, { to })} />
                    {errors[row.day] && <p className="mt-1 text-xs font-medium text-red-600">{errors[row.day]}</p>}
                    {!row.open && <p className="mt-1 text-xs text-slate-500">Closed</p>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>

        <div className="mt-6 flex flex-wrap justify-between gap-3">
          <Button variant="secondary" onClick={copyMondayToAll}>Copy Monday to every day</Button>
          <Button type="submit" disabled={!dirty || save.isPending}>
            {save.isPending ? 'Saving…' : 'Save opening hours'}
          </Button>
        </div>
      </form>
    </Card>
  )
}

function TimeInput({ label, value, disabled, invalid, onChange }: {
  label: string
  value: string
  disabled: boolean
  invalid: boolean
  onChange: (value: string) => void
}) {
  return (
    <input
      type="time"
      aria-label={label}
      aria-invalid={invalid || undefined}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      className={cx(
        'rounded-lg border px-2 py-1.5 text-sm disabled:bg-slate-50 disabled:text-slate-400',
        invalid ? 'border-red-400' : 'border-slate-300',
      )}
    />
  )
}
