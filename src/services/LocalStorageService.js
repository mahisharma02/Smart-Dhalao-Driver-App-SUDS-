/**
 * LocalStorageService.js
 * Manages caching active assignments, driver profile, and local UI states.
 */

const KEYS = {
  ACTIVE_ASSIGNMENT: 'dhalao_cache_active_assignment',
  DRIVER_PROFILE: 'dhalao_cache_driver_profile',
  DHALAOS_LIST: 'dhalao_cache_dhalaos_list',
  OFFLINE_COMPLETED_JOBS: 'dhalao_offline_completed_jobs',
}

export function cacheActiveAssignment(assignment) {
  try {
    if (!assignment) {
      localStorage.removeItem(KEYS.ACTIVE_ASSIGNMENT)
      return
    }
    localStorage.setItem(KEYS.ACTIVE_ASSIGNMENT, JSON.stringify({
      data: assignment,
      cachedAt: new Date().toISOString()
    }))
  } catch (e) {
    console.error('[LocalStorageService] Failed to cache active assignment:', e)
  }
}

export function getCachedActiveAssignment(driverId) {
  try {
    const raw = localStorage.getItem(KEYS.ACTIVE_ASSIGNMENT)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return driverId && parsed.data?.driver_id === driverId ? parsed.data : null
  } catch (e) {
    return null
  }
}

export function cacheDriverProfile(profile) {
  if (!profile) {
    localStorage.removeItem(KEYS.DRIVER_PROFILE)
    return
  }
  try {
    localStorage.setItem(KEYS.DRIVER_PROFILE, JSON.stringify(profile))
  } catch (e) {
    console.error('[LocalStorageService] Failed to cache driver profile:', e)
  }
}

export function getCachedDriverProfile() {
  try {
    const raw = localStorage.getItem(KEYS.DRIVER_PROFILE)
    return raw ? JSON.parse(raw) : null
  } catch (e) {
    return null
  }
}

export function cacheDhalaos(dhalaos) {
  if (!dhalaos) return
  try {
    localStorage.setItem(KEYS.DHALAOS_LIST, JSON.stringify(dhalaos))
  } catch (e) {
    console.error('[LocalStorageService] Failed to cache dhalaos:', e)
  }
}

export function getCachedDhalaos() {
  try {
    const raw = localStorage.getItem(KEYS.DHALAOS_LIST)
    return raw ? JSON.parse(raw) : []
  } catch (e) {
    return []
  }
}

// ── Offline Completed Assignment local status tracking ──────
export function markAssignmentCompletedOffline(assignmentId, payload) {
  try {
    const existing = getOfflineCompletedJobs()
    existing[assignmentId] = {
      ...payload,
      completedOfflineAt: new Date().toISOString(),
      syncStatus: 'pending'
    }
    localStorage.setItem(KEYS.OFFLINE_COMPLETED_JOBS, JSON.stringify(existing))
  } catch (e) {
    console.error('[LocalStorageService] Failed to mark job completed offline:', e)
  }
}

export function getOfflineCompletedJobs() {
  try {
    const raw = localStorage.getItem(KEYS.OFFLINE_COMPLETED_JOBS)
    return raw ? JSON.parse(raw) : {}
  } catch (e) {
    return {}
  }
}

export function removeOfflineCompletedJob(assignmentId) {
  try {
    const existing = getOfflineCompletedJobs()
    delete existing[assignmentId]
    localStorage.setItem(KEYS.OFFLINE_COMPLETED_JOBS, JSON.stringify(existing))
  } catch (e) {
    console.error('[LocalStorageService] Failed to remove offline completed job:', e)
  }
}
