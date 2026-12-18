import { demoNamespace } from '../demo/mode.js'
/**
 * PhotoQueueService.js
 * Uses IndexedDB to safely store photo Blobs offline.
 */

const DB_NAME = demoNamespace + 'DhalaoOfflinePhotoDB'
const DB_VERSION = 1
const STORE_NAME = 'offline_photos'

function openDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      return reject(new Error('IndexedDB not supported'))
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = (e) => {
      const db = e.target.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' })
        store.createIndex('assignmentId', 'assignmentId', { unique: false })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

/**
 * Save a photo blob/file to IndexedDB
 */
export async function savePhotoLocally({ photoId, assignmentId, photoType = 'proof', blob, metadata = {} }) {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const store = tx.objectStore(STORE_NAME)
    const record = {
      id: photoId,
      assignmentId,
      photoType, // 'before', 'after', or 'proof'
      blob,
      metadata,
      createdAt: new Date().toISOString()
    }
    const req = store.put(record)
    tx.oncomplete = () => resolve(photoId)
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error || new Error('Photo transaction aborted'))
  })
}

/**
 * Get all photos for a given assignmentId
 */
export async function getPhotosForAssignment(assignmentId) {
  try {
    const db = await openDB()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const store = tx.objectStore(STORE_NAME)
      const index = store.index('assignmentId')
      const req = index.getAll(assignmentId)
      req.onsuccess = () => resolve(req.result || [])
      req.onerror = () => reject(req.error)
    })
  } catch (e) {
    console.error('[PhotoQueueService] Error getting photos:', e)
    return []
  }
}

/**
 * Delete photos for an assignment
 */
export async function deletePhotosForAssignment(assignmentId) {
  try {
    const photos = await getPhotosForAssignment(assignmentId)
    const db = await openDB()
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const store = tx.objectStore(STORE_NAME)
    for (const photo of photos) {
      store.delete(photo.id)
    }
  } catch (e) {
    console.error('[PhotoQueueService] Error deleting photos:', e)
  }
}

/**
 * Helper to convert Blob to Data URL for previewing in UI
 */
export function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(blob)
  })
}
