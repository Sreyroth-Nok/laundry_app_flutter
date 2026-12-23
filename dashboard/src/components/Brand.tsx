export function Brand({ subtitle }: { subtitle?: string }) {
  return (
    <div className="flex items-center gap-2">
      <img src="/favicon.svg" alt="" className="size-8" />
      <div>
        <p className="leading-tight font-semibold text-slate-900">WashMate</p>
        {subtitle && <p className="text-xs leading-tight text-slate-500">{subtitle}</p>}
      </div>
    </div>
  )
}
