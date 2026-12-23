// Counts per status as horizontal bars: one colour, the count at each bar's tip, rows with 0 left
// out. It is a real table underneath, so screen readers get "Completed, 18".

export function StatusBars({ rows, caption, emptyText }: {
  rows: { label: string; count: number }[]
  caption: string
  emptyText: string
}) {
  const shown = rows.filter((r) => r.count > 0)
  if (shown.length === 0) return <p className="text-sm text-slate-600">{emptyText}</p>
  const max = Math.max(...shown.map((r) => r.count))
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">{caption}</caption>
      <thead className="sr-only">
        <tr><th scope="col">Status</th><th scope="col">Count</th></tr>
      </thead>
      <tbody>
        {shown.map((row) => (
          <tr key={row.label}>
            <th scope="row" className="w-48 py-1.5 pr-4 text-left font-normal text-slate-700">{row.label}</th>
            <td className="py-1.5">
              <div className="flex items-center gap-2">
                <div className="h-4 rounded-r bg-brand-600" style={{ width: `${(row.count / max) * 85}%` }} aria-hidden />
                <span className="tabular-nums text-slate-700">{row.count}</span>
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
