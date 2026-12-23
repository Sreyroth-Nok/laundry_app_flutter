import { Card, PageHeader } from '../components/ui'

/** Placeholder for screens built in later dashboard steps. */
export function ComingSoon({ title, text }: { title: string; text: string }) {
  return (
    <>
      <PageHeader title={title} />
      <Card>
        <p className="text-sm text-slate-600">{text}</p>
        <p className="mt-2 text-xs font-medium tracking-wide text-slate-400 uppercase">Coming in a later step</p>
      </Card>
    </>
  )
}
