import { queueOfflineCompletion } from './OfflineService'
import { processQueue as processSyncQueue } from './SyncService'

/**
 * Legacy queueUpload wrapper for backward compatibility.
 * Delegates to new production-ready OfflineService.
 */
export async function queueUpload(proofData, fileBlob) {
  return queueOfflineCompletion({
    assignmentId: proofData.assignmentId,
    driverId: proofData.driverId,
    dhalaoId: proofData.dhalaoId,
    latitude: proofData.latitude,
    longitude: proofData.longitude,
    distanceKm: proofData.distanceFromDhalao,
    afterPhotoBlob: fileBlob,
  })
}

/**
 * Legacy processQueue wrapper.
 * Delegates to new production-ready SyncService.
 */
export async function processQueue() {
  return processSyncQueue()
}
