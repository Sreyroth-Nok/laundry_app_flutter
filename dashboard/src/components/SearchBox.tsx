// A search field for a list filter. It searches when submitted (Enter or the button), not on every key,
// so typing a phone number doesn't send ten requests. Give it key={current value} so it resets
// when the URL changes (Back button, "Clear").

import { useState, type FormEvent } from 'react'
import { Button } from './ui'

/** A search field that searches when submitted (Enter or the button), not on every key. */
export function SearchBox({ label, initial, onSearch }: { label: string; initial: string; onSearch: (value: string) => void }) {
  const [value, setValue] = useState(initial)
  function submit(e: FormEvent) {
    e.preventDefault()
    onSearch(value.trim())
  }
  return (
    <form role="search" onSubmit={submit} className="flex gap-2">
      <input type="search" aria-label={label} placeholder={label} value={value} onChange={(e) => setValue(e.target.value)}
        className="w-64 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
      <Button type="submit" variant="secondary">Search</Button>
    </form>
  )
}
