/**
 * SyncService.js
 * Automatically processes offline queues when online.
 * Ensures transaction safety and idempotency.
 */

import { isOnline, subscribeNetworkChange } from './NetworkMonitor'
import { getAllOfflineActions, updateActionStatus, removeOfflineAction } from './OfflineService'
import { getPhotosForAssignment } from './PhotoQueueService'
import { uploadProofToStorage } from './StorageService'
import { submitCollectionProof, markArrived } from './AssignmentEngine'
import { supabase } from '../supabase/client'

let isSyncing = false
let syncListeners = []
let currentDriverId = null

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

export async function processQueue(driverId = currentDriverId) {
  if (!driverId || !supabase || !isOnline() || isSyncing) return { success: true, processedCount: 0 }

  isSyncing = true
  notifySyncState({ isSyncing: true, currentStep: 'Fetching pending queue...' })

  let processedCount = 0

  try {
    const actions = await getAllOfflineActions(driverId)
    const pendingActions = actions.filter(a => a.driverId === driverId && ['pending', 'failed', 'syncing'].includes(a.status))

    if (pendingActions.length === 0) {
      isSyncing = false
      notifySyncState({ isSyncing: false, currentStep: null })
      return { success: true, processedCount: 0 }
    }

    for (let i = 0; i < pendingActions.length; i++) {
      if (currentDriverId !== driverId) break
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
    const { data: assignmentCheck, error: assignmentError } = await supabase
      .from('assignments')
      .select('status, driver_id, dhalao_id, collection_proofs(id, verification_status)')
      .eq('id', assignmentId).eq('driver_id', driverId)
      .single()

    if (assignmentError || !assignmentCheck || assignmentCheck.dhalao_id !== dhalaoId) throw new Error('Unable to verify assignment ownership on server.')
    if (assignmentCheck.status === 'completed') {
      console.log(`[SyncService] Assignment ${assignmentId} already completed on server. Cleaning up local queue.`)
      await removeOfflineAction(actionId, assignmentId)
      return
    }

    // 2. Upload photos if stored offline
    if (!['accepted', 'arrived'].includes(assignmentCheck.status)) throw new Error('Assignment is no longer active.')
    if (assignmentCheck.status === 'accepted') {
      const { error } = await markArrived(assignmentId, driverId, dhalaoId, latitude, longitude)
      if (error) throw error
    }
    let uploadedProofId = assignmentCheck.collection_proofs?.find(p => p.verification_status !== 'rejected')?.id ?? null
    const photos = await getPhotosForAssignment(assignmentId)

    for (const photo of uploadedProofId ? [] : photos) {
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
        latitude: latitude ?? photo.metadata?.latitude,
        longitude: longitude ?? photo.metadata?.longitude,
        distanceFromDhalao: distanceKm,
      })

      if (proofRes.error || !proofRes.data?.id) throw new Error(proofRes.error?.message || 'Could not save proof.')
      uploadedProofId = proofRes.data.id
    }

    if (!uploadedProofId) throw new Error('A collection photograph is required before completing this job.')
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

// Start only after a verified driver signs in. Scope sync to that driver's queue.
export function startQueueSync(driverId) {
  if (!driverId) return () => {}
  currentDriverId = driverId
  const unsubscribe = subscribeNetworkChange(online => {
    if (online) void processQueue(driverId)
  })
  return () => {
    unsubscribe()
    if (currentDriverId === driverId) currentDriverId = null
  }
}
