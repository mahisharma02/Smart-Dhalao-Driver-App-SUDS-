/**
 * SyncService.js
 * Automatically processes offline queues when online.
 * Ensures transaction safety and idempotency.
 */

import { isOnline, subscribeNetworkChange } from './NetworkMonitor'
import { getAllOfflineActions, updateActionStatus, removeOfflineAction } from './OfflineService'
import { getPhotosForAssignment } from './PhotoQueueService'
import { uploadProofToStorage } from './StorageService'
import { submitCollectionProof } from './AssignmentEngine'
import { supabase } from '../supabase/client'

let isSyncing = false
let syncListeners = []

export function subscribeSyncProgress(callback) {
  syncListeners.push(callback)
  return () => {
    syncListeners = syncListeners.filter((fn) => fn !== callback)
  }
}

function notifySyncState(state) {
  syncListeners.forEach((fn) => {
    try {
      fn(state)
    } catch (e) {
      console.error('[SyncService] Listener error:', e)
    }
  })
}

export async function processQueue() {
  if (!isOnline() || isSyncing) return { success: true, processedCount: 0 }

  isSyncing = true
  notifySyncState({ isSyncing: true, currentStep: 'Fetching pending queue...' })

  let processedCount = 0

  try {
    const actions = await getAllOfflineActions()
    const pendingActions = actions.filter((a) => a.status === 'pending' || a.status === 'failed')

    if (pendingActions.length === 0) {
      isSyncing = false
      notifySyncState({ isSyncing: false, currentStep: null })
      return { success: true, processedCount: 0 }
    }

    for (let i = 0; i < pendingActions.length; i++) {
      const action = pendingActions[i]
      notifySyncState({
        isSyncing: true,
        currentStep: `Syncing action ${i + 1} of ${pendingActions.length} (${action.dhalaoName || 'Job'})...`
      })

      await syncSingleAction(action)
      processedCount++
    }

    notifySyncState({ isSyncing: false, currentStep: 'All items synced successfully!' })
    return { success: true, processedCount }
  } catch (err) {
    console.error('[SyncService] Sync queue error:', err)
    notifySyncState({ isSyncing: false, currentStep: 'Sync failed: ' + (err.message || 'Network error') })
    return { success: false, error: err }
  } finally {
    isSyncing = false
  }
}

async function syncSingleAction(action) {
  const { id: actionId, assignmentId, driverId, dhalaoId, latitude, longitude, distanceKm } = action

  await updateActionStatus(actionId, 'syncing')

  try {
    // 1. Check if assignment is ALREADY completed on backend (Idempotency Guard)
    const { data: assignmentCheck } = await supabase
      .from('assignments')
      .select('status')
      .eq('id', assignmentId)
      .single()

    if (assignmentCheck && assignmentCheck.status === 'completed') {
      console.log(`[SyncService] Assignment ${assignmentId} already completed on server. Cleaning up local queue.`)
      await removeOfflineAction(actionId, assignmentId)
      return
    }

    // 2. Upload photos if stored offline
    let uploadedProofId = null
    const photos = await getPhotosForAssignment(assignmentId)

    for (const photo of photos) {
      if (!photo.blob) continue

      // Convert Blob back to File
      const fileName = `${photo.photoType || 'proof'}_${Date.now()}.jpg`
      const file = new File([photo.blob], fileName, { type: 'image/jpeg' })

      // Upload to Supabase Storage
      const publicUrl = await uploadProofToStorage(assignmentId, file)

      // Submit collection proof row
      const proofRes = await submitCollectionProof({
        assignmentId,
        driverId,
        dhalaoId,
        photoUrl: publicUrl,
        latitude: latitude || photo.metadata?.latitude,
        longitude: longitude || photo.metadata?.longitude,
        distanceFromDhalao: distanceKm,
      })

      if (proofRes && proofRes.id) {
        uploadedProofId = proofRes.id
      }
    }

    // 3. Call complete_collection RPC
    const { data: rpcRes, error: rpcErr } = await supabase.rpc('complete_collection', {
      p_assignment_id: assignmentId,
      p_driver_id: driverId,
      p_dhalao_id: dhalaoId,
      p_proof_id: uploadedProofId
    })

    if (rpcErr || (rpcRes && rpcRes.success === false)) {
      const errMsg = rpcErr?.message || rpcRes?.error || 'RPC complete_collection failed'
      throw new Error(errMsg)
    }

    // 4. Clean up queue and local storage on success
    await removeOfflineAction(actionId, assignmentId)
    console.log(`[SyncService] Successfully synced offline job ${assignmentId}`)
  } catch (err) {
    console.error(`[SyncService] Failed to sync action ${actionId}:`, err)
    await updateActionStatus(actionId, 'failed', err.message || 'Synchronization failed')
    throw err
  }
}

// Auto-trigger sync when network status changes to online
subscribeNetworkChange((online) => {
  if (online) {
    console.log('[SyncService] Network restored. Triggering background queue sync...')
    processQueue()
  }
})
