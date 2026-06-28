import { uploadProofToStorage } from './StorageService'
import { submitCollectionProof } from './AssignmentEngine'

const DB_NAME = 'DhalaoOfflineQueue'
const STORE_NAME = 'uploads'

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = (e) => {
      const db = e.target.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export async function queueUpload(proofData, fileBlob) {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const store = tx.objectStore(STORE_NAME)
    const record = {
      ...proofData,
      fileBlob,
      queuedAt: new Date().toISOString(),
    }
    const req = store.add(record)
    req.onsuccess = () => resolve()
    req.onerror = () => reject(req.error)
  })
}

export async function processQueue() {
  if (!navigator.onLine) return

  const db = await openDB()
  const tx = db.transaction(STORE_NAME, 'readonly')
  const store = tx.objectStore(STORE_NAME)
  const req = store.getAll()

  req.onsuccess = async () => {
    const records = req.result
    for (const record of records) {
      try {
        // Convert Blob back to File
        const file = new File([record.fileBlob], 'proof.jpg', { type: 'image/jpeg' })
        
        // 1. Upload to storage
        const publicUrl = await uploadProofToStorage(record.assignmentId, file)
        
        // 2. Insert DB record
        await submitCollectionProof({
          assignmentId: record.assignmentId,
          driverId: record.driverId,
          dhalaoId: record.dhalaoId,
          photoUrl: publicUrl,
          latitude: record.latitude,
          longitude: record.longitude,
          distanceFromDhalao: record.distanceFromDhalao,
        })

        // 3. Remove from queue
        const delTx = db.transaction(STORE_NAME, 'readwrite')
        delTx.objectStore(STORE_NAME).delete(record.id)
      } catch (err) {
        console.error('Failed to process queued upload:', err)
        // Leave in queue for next time
      }
    }
  }
}

// Setup background sync listener
window.addEventListener('online', processQueue)
