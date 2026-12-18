import { supabase } from '../supabase/client'
import { validateProofFile } from '../utils/proofValidation'

/**
 * Compresses an image file using native HTML5 Canvas.
 * Target max width/height: 1920px. Target quality: 0.7.
 */
export const compressImage = (file, maxWidth = 1920, maxHeight = 1920, quality = 0.7) => {
  const validationError = validateProofFile(file)
  if (validationError) return Promise.reject(new Error(validationError))
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.readAsDataURL(file)
    reader.onload = (event) => {
      const img = new Image()
      img.src = event.target.result
      img.onload = () => {
        let width = img.width
        let height = img.height

        if (width > height) {
          if (width > maxWidth) {
            height = Math.round((height *= maxWidth / width))
            width = maxWidth
          }
        } else {
          if (height > maxHeight) {
            width = Math.round((width *= maxHeight / height))
            height = maxHeight
          }
        }

        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) { reject(new Error('Unable to process photo.')); return }
        try { ctx.drawImage(img, 0, 0, width, height) } catch (error) { reject(error); return }

        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error('Canvas is empty'))
              return
            }
            // Create a new File from the blob
            const newFile = new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', {
              type: 'image/jpeg',
              lastModified: Date.now(),
            })
            resolve(newFile)
          },
          'image/jpeg',
          quality
        )
      }
      img.onerror = () => reject(new Error('The photo could not be decoded.'))
    }
    reader.onerror = (error) => reject(error)
  })
}

/**
 * Uploads a file to Supabase Storage and returns the bucket-relative object path.
 */
export const uploadProofToStorage = async (assignmentId, file) => {
  const timestamp = crypto.randomUUID()
  const ext = file.name.split('.').pop() || 'jpg'
  const filePath = `${assignmentId}/${timestamp}.${ext}`

  const { data, error } = await supabase.storage
    .from('collection-proofs')
    .upload(filePath, file, {
      cacheControl: '3600',
      upsert: false,
    })

  if (error) {
    console.error('Storage upload error:', error.message)
    throw error
  }

  return filePath
}

export function extractProofPath(value) {
  if (typeof value !== 'string') return null
  const prefix = '/storage/v1/object/public/collection-proofs/'
  const path = value.startsWith('https://') && value.includes(prefix)
    ? value.split(prefix)[1] : value
  return /^[0-9a-f-]{36}\/[^/]+$/i.test(path) ? path : null
}

export async function getSignedProofUrl(value) {
  const path = extractProofPath(value)
  if (!path) throw new Error('Proof image path is unavailable.')
  const { data, error } = await supabase.storage.from('collection-proofs').createSignedUrl(path, 300)
  if (error || !data?.signedUrl) throw error || new Error('Proof image is unavailable.')
  return data.signedUrl
}
