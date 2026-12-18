export function validateProofFile(file) {
  if (!file || !Number.isFinite(file.size) || file.size <= 0) return 'Choose a non-empty photo.'
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return 'Choose a JPEG, PNG or WebP photo.'
  if (file.size > 20 * 1024 * 1024) return 'Photo must be 20 MB or smaller.'
  return null
}
