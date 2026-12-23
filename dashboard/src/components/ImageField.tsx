import { useEffect, useRef, useState } from 'react'
import { FieldFrame } from './ui'
import { IMAGE_ACCEPT } from './imageFile'

interface Props {
  id: string
  label: string
  hint?: string
  error?: string
  onChange: (file: File | null) => void
}

/** A file input for one image, with a preview of the chosen picture. */
export function ImageField({ id, label, hint, error, onChange }: Props) {
  const [preview, setPreview] = useState<string | null>(null)
  const previewRef = useRef<string | null>(null)

  // Release the last preview (a temporary blob: URL) when the field goes away.
  useEffect(
    () => () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current)
    },
    [],
  )

  function handleChange(file: File | null) {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current)
    const url = file && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : null
    previewRef.current = url
    setPreview(url)
    onChange(file)
  }

  return (
    <FieldFrame id={id} label={label} hint={hint} error={error}>
      <div className="flex items-center gap-4">
        <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-dashed border-slate-300 bg-slate-50">
          {preview ? (
            <img src={preview} alt="" className="size-full object-cover" />
          ) : (
            <span className="text-xs text-slate-400">No image</span>
          )}
        </div>
        <input
          id={id}
          type="file"
          accept={IMAGE_ACCEPT}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-brand-800 hover:file:bg-brand-100"
          onChange={(e) => handleChange(e.target.files?.[0] ?? null)}
        />
      </div>
    </FieldFrame>
  )
}
