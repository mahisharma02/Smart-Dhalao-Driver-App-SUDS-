import { supabase } from '../supabase/client'
import { insertAutomationLog } from './AssignmentEngine'

/**
 * Compresses an image file using native HTML5 Canvas.
 * Target max width/height: 1920px. Target quality: 0.7.
 */
export const compressImage = (file, maxWidth = 1920, maxHeight = 1920, quality = 0.7) => {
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
        ctx.drawImage(img, 0, 0, width, height)

        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error('Canvas is empty'))
              return
            }
            // Create a new File from the blob
            const newFile = new File([blob], file.name, {
              type: 'image/jpeg',
              lastModified: Date.now(),
            })
            resolve(newFile)
          },
          'image/jpeg',
          quality
        )
      }
      img.onerror = (error) => reject(error)
    }
    reader.onerror = (error) => reject(error)
  })
}

/**
 * Uploads a file to Supabase Storage and returns the public URL.
 */
export const uploadProofToStorage = async (assignmentId, file) => {
  const timestamp = Date.now()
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

  const { data: publicData } = supabase.storage
    .from('collection-proofs')
    .getPublicUrl(filePath)

  return publicData.publicUrl
}
