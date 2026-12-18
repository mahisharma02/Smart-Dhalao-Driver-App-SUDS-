import { demoNamespace } from '../demo/mode.js'
/**
 * OfflineService.js
 * Manages the offline action queue in IndexedDB/LocalStorage.
 */

import { savePhotoLocally, deletePhotosForAssignment } from './PhotoQueueService'
import { markAssignmentCompletedOffline, removeOfflineCompletedJob } from './LocalStorageService'

const DB_NAME = demoNamespace + 'DhalaoOfflineActionsDB'
const DB_VERSION = 1
const STORE_NAME = 'actions'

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
        store.createIndex('status', 'status', { unique: false })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

/**
 * Queue an offline collection completion
 */
export async function queueOfflineCompletion({
  assignmentId,
  driverId,
  dhalaoId,
  dhalaoName,
  latitude,
  longitude,
  distanceKm,
  fillLevelBefore,
  notificationId,
  proofId,
  beforePhotoBlob,
  afterPhotoBlob,
}) {
  if (!assignmentId || !driverId || !dhalaoId) throw new Error('Missing collection identifiers.')
  if (!proofId && !afterPhotoBlob && !beforePhotoBlob) throw new Error('A collection photo is required.')
  const actionId = `completion_${assignmentId}`
  const photosMeta = []

  // 1. Save photos if provided
  if (beforePhotoBlob) {
    const photoId = `photo_before_${assignmentId}_${Date.now()}`
    await savePhotoLocally({
      photoId,
      assignmentId,
      photoType: 'before',
      blob: beforePhotoBlob,
      metadata: { latitude, longitude }
    })
    photosMeta.push({ photoId, photoType: 'before' })
  }

  if (afterPhotoBlob) {
    const photoId = `photo_after_${assignmentId}_${Date.now()}`
    await savePhotoLocally({
      photoId,
      assignmentId,
      photoType: 'after',
      blob: afterPhotoBlob,
      metadata: { latitude, longitude }
    })
    photosMeta.push({ photoId, photoType: 'after' })
  }

  // 2. Build action record
  const action = {
    id: actionId,
    type: 'COMPLETE_COLLECTION',
    assignmentId,
    driverId,
    dhalaoId,
    dhalaoName,
    latitude,
    longitude,
    distanceKm,
    fillLevelBefore,
    notificationId,
    proofId,
    photos: photosMeta,
    status: 'pending',
    retryCount: 0,
    lastError: null,
    createdAt: new Date().toISOString(),
  }

  // 3. Save to IndexedDB
  const db = await openDB()
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const store = tx.objectStore(STORE_NAME)
    const req = store.put(action)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error || new Error('Queue transaction aborted'))
  })

  // 4. Mark assignment completed in LocalStorage UI cache
  markAssignmentCompletedOffline(assignmentId, {
    actionId,
    dhalaoName,
    photoCount: photosMeta.length
  })

  return actionId
}

/**
 * Get all queued offline actions
 */
export async function getAllOfflineActions(driverId) {
  try {
    const db = await openDB()
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const store = tx.objectStore(STORE_NAME)
      const req = store.getAll()
      req.onsuccess = () => resolve((req.result || []).filter(action => !driverId || action.driverId === driverId))
      req.onerror = () => reject(req.error)
    })
  } catch (e) {
    console.error('[OfflineService] Error getting offline actions:', e)
    return []
  }
}

/**
 * Update offline action status (e.g. 'syncing', 'failed', 'completed')
 */
export async function updateActionStatus(actionId, status, errorMsg = null) {
  try {
    const db = await openDB()
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const store = tx.objectStore(STORE_NAME)
    const getReq = store.get(actionId)

    getReq.onsuccess = () => {
      const action = getReq.result
      if (!action) return
      action.status = status
      if (errorMsg) {
        action.lastError = errorMsg
        action.retryCount = (action.retryCount || 0) + 1
      }
      store.put(action)
    }
  } catch (e) {
    console.error('[OfflineService] Error updating action status:', e)
  }
}

/**
 * Remove an action after successful sync
 */
export async function removeOfflineAction(actionId, assignmentId) {
  try {
    const db = await openDB()
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const store = tx.objectStore(STORE_NAME)
    store.delete(actionId)

    // Remove photos & local storage flag
    await deletePhotosForAssignment(assignmentId)
    removeOfflineCompletedJob(assignmentId)
  } catch (e) {
    console.error('[OfflineService] Error removing offline action:', e)
  }
}
