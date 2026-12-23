import { errorMessage } from '../../../api/formErrors'
import { useMyShop, useResubmitShop } from '../../../api/queries'
import { Alert, Button, Card, PageHeader, Spinner } from '../../../components/ui'
import { ShopDetailsForm } from './ShopDetailsForm'
import { BusinessDocumentCard, ShopPhotoCard } from './ShopFiles'

export function ShopProfilePage() {
  const { data: shop, isPending, error } = useMyShop()
  if (isPending) return <Spinner />
  if (error) return null // the status banner already shows the error

  return (
    <>
      <PageHeader title="Shop profile" description="What customers see about your shop, and how you deliver." />
      {shop.status === 'REJECTED' && <ResubmitCard />}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {/* key: a different shop (another login) starts a fresh form */}
          <ShopDetailsForm key={shop.id} shop={shop} />
        </div>
        <div className="space-y-6">
          <ShopPhotoCard shop={shop} />
          <BusinessDocumentCard shop={shop} />
        </div>
      </div>
    </>
  )
}

/** FR-10: after fixing the details, the owner asks for review again (REJECTED -> PENDING). */
function ResubmitCard() {
  const resubmit = useResubmitShop()
  return (
    <Card className="mb-6 border-amber-200 bg-amber-50">
      <p className="text-sm text-amber-900">
        When you have corrected what the reason above asks for, send your shop for review again.
      </p>
      {resubmit.isError && <div className="mt-3"><Alert tone="danger">{errorMessage(resubmit.error)}</Alert></div>}
      <Button className="mt-3" onClick={() => resubmit.mutate()} disabled={resubmit.isPending}>
        {resubmit.isPending ? 'Sending…' : 'Submit again for review'}
      </Button>
    </Card>
  )
}

