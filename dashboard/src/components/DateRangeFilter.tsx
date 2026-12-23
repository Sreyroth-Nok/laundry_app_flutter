// The period filter above a report: presets, then a custom From/To. It scopes everything below it.

import type { DateRangeParams } from '../api/types'
import { PRESETS } from '../lib/dateRange'
import { Chip } from './Chip'
import { Alert, Card } from './ui'

export function DateRangeFilter({ today, from, to, problem, onChoose }: {
  today: string
  from: string
  to: string
  problem: string | null
  onChoose: (next: Partial<DateRangeParams>) => void
}) {
  return (
    <Card className="mb-6">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Period">
          {PRESETS.map((preset) => {
            const r = preset.range(today)
            return (
              <Chip key={preset.id} active={r.from === from && r.to === to} onClick={() => onChoose(r)}>
                {preset.label}
              </Chip>
            )
          })}
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <DateInput id="range-from" label="From" value={from} onChange={(v) => onChoose({ from: v })} />
          <DateInput id="range-to" label="To" value={to} onChange={(v) => onChoose({ to: v })} />
        </div>
      </div>
      {problem && <div className="mt-4"><Alert tone="warning">{problem}</Alert></div>}
    </Card>
  )
}

function DateInput({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-700">{label}</label>
      <input id={id} type="date" value={value} onChange={(e) => onChange(e.target.value)}
        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
    </div>
  )
}
