// The shop photo (public, shown to customers) and the business document (private: only the owner
// and the Super Admin can see it, so it is downloaded with the login token instead of linked).

import { useEffect, useRef, useState } from 'react'
import { myShopApi } from '../../../api/endpoints'
import { errorMessage } from '../../../api/formErrors'
import { useUploadShopDocument, useUploadShopImage } from '../../../api/queries'
import type { Shop } from '../../../api/types'
import { ImageField } from '../../../components/ImageField'
import { imageFileProblem } from '../../../components/imageFile'
import { Alert, Badge, Button, Card } from '../../../components/ui'

/** Choose a file, check it like the backend does, upload it. */
function useUploadForm(upload: ReturnType<typeof useUploadShopImage>) {
  const [file, setFile] = useState<File | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const [fieldKey, setFieldKey] = useState(0) // bump to clear the file input after an upload

  function choose(next: File | null) {
    setFile(next)
    setDone(false)
    upload.reset()
    setProblem(next ? imageFileProblem(next) : null)
  }

  function submit() {
    if (!file || problem) return
    upload.mutate(file, {
      onSuccess: () => {
        setFile(null)
        setDone(true)
        setFieldKey((k) => k + 1)
      },
    })
  }

  const error = problem ?? (upload.isError ? errorMessage(upload.error) : undefined)
  return { file, error, done, fieldKey, choose, submit, busy: upload.isPending }
}

export function ShopPhotoCard({ shop }: { shop: Shop }) {
  const form = useUploadForm(useUploadShopImage())
  return (
    <Card title="Shop photo">
      {shop.image_url ? (
        <img src={shop.image_url} alt={`Photo of ${shop.name}`} className="mb-4 aspect-video w-full rounded-lg object-cover" />
      ) : (
        <div className="mb-4">
          <Alert tone="warning">No photo yet. Shops with a photo are easier for customers to trust.</Alert>
        </div>
      )}
      {form.done && <div className="mb-3"><Alert tone="success">Photo updated.</Alert></div>}
      <ImageField key={form.fieldKey} id="new-photo" label={shop.image_url ? 'Replace photo' : 'Add a photo'}
        hint="JPG, PNG or WebP, up to 5 MB." error={form.error} onChange={form.choose} />
      <Button className="mt-3 w-full" disabled={!form.file || !!form.error || form.busy} onClick={form.submit}>
        {form.busy ? 'Uploading…' : 'Upload photo'}
      </Button>
    </Card>
  )
}

export function BusinessDocumentCard({ shop }: { shop: Shop }) {
  const form = useUploadForm(useUploadShopDocument())
  const [preview, setPreview] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const previewRef = useRef<string | null>(null)

  // Release the downloaded copy when leaving the page.
  useEffect(() => () => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current)
  }, [])

  async function show() {
    setLoading(true)
    setLoadError(null)
    try {
      const blob = await myShopApi.downloadDocument()
      if (previewRef.current) URL.revokeObjectURL(previewRef.current)
      previewRef.current = URL.createObjectURL(blob)
      setPreview(previewRef.current)
    } catch (err) {
      setLoadError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <Card title="Business document">
      <div className="mb-3 flex items-center justify-between gap-2">
        {shop.has_document ? <Badge tone="green">Uploaded</Badge> : <Badge>Not uploaded</Badge>}
        {shop.has_document && !preview && (
          <Button variant="ghost" onClick={show} disabled={loading}>
            {loading ? 'Loading…' : 'Show document'}
          </Button>
        )}
      </div>
      {loadError && <div className="mb-3"><Alert tone="danger">{loadError}</Alert></div>}
      {preview && <img src={preview} alt="Your business document" className="mb-3 w-full rounded-lg border border-slate-200" />}
      <p className="mb-3 text-xs text-slate-500">
        Optional. A photo of your business licence helps WashMate approve your shop. Only WashMate staff can see it.
      </p>
      {form.done && <div className="mb-3"><Alert tone="success">Document uploaded.</Alert></div>}
      <ImageField key={form.fieldKey} id="new-document" label={shop.has_document ? 'Replace document' : 'Upload document'}
        error={form.error} onChange={(file) => { setPreview(null); form.choose(file) }} />
      <Button variant="secondary" className="mt-3 w-full" disabled={!form.file || !!form.error || form.busy} onClick={form.submit}>
        {form.busy ? 'Uploading…' : 'Upload document'}
      </Button>
    </Card>
  )
}
