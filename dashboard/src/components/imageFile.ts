// Same rules as the backend (upload_service.py): JPG, PNG or WebP, at most 5 MB.
// Checking in the browser first means the user hears about a wrong file BEFORE the account is
// created, instead of ending up with a shop and a failed upload.

export const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp'
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024

export function imageFileProblem(file: File): string | null {
  if (!IMAGE_ACCEPT.split(',').includes(file.type)) return 'Choose a JPG, PNG or WebP image.'
  if (file.size > MAX_IMAGE_BYTES) return 'The image is larger than 5 MB.'
  if (file.size === 0) return 'The file is empty.'
  return null
}
