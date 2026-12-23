import { useUser } from '../../auth/context'
import { Card, PageHeader } from '../../components/ui'

export function AdminHomePage() {
  const user = useUser()
  return (
    <>
      <PageHeader title="Platform dashboard" description={`Logged in as ${user.name}.`} />
      <Card>
        <p className="text-sm text-slate-600">
          Platform statistics (shops, customers, orders and revenue) will appear here in a later step.
        </p>
      </Card>
    </>
  )
}
