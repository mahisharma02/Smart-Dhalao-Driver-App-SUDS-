/**
 * LocalStorageService.js
 * Manages caching active assignments, driver profile, and local UI states.
 */

import { isDemoMode } from '../demo/mode.js'
const memory = new Map()
const storage = isDemoMode ? {
  getItem: key => memory.get(key) ?? null,
  setItem: (key, value) => memory.set(key, value),
  removeItem: key => memory.delete(key)
} : {
  getItem: key => globalThis.localStorage.getItem(key),
  setItem: (key, value) => globalThis.localStorage.setItem(key, value),
  removeItem: key => globalThis.localStorage.removeItem(key)
}

const KEYS = {
  ACTIVE_ASSIGNMENT: 'dhalao_cache_active_assignment',
  DRIVER_PROFILE: 'dhalao_cache_driver_profile',
  DHALAOS_LIST: 'dhalao_cache_dhalaos_list',
  OFFLINE_COMPLETED_JOBS: 'dhalao_offline_completed_jobs',
}

export function cacheActiveAssignment(assignment) {
  try {
    if (!assignment) {
      storage.removeItem(KEYS.ACTIVE_ASSIGNMENT)
      return
    }
    storage.setItem(KEYS.ACTIVE_ASSIGNMENT, JSON.stringify({
      data: assignment,
      cachedAt: new Date().toISOString()
    }))
  } catch (e) {
    console.error('[LocalStorageService] Failed to cache active assignment:', e)
  }
}

export function getCachedActiveAssignment(driverId) {
  try {
    const raw = storage.getItem(KEYS.ACTIVE_ASSIGNMENT)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return driverId && parsed.data?.driver_id === driverId ? parsed.data : null
  } catch (e) {
    return null
  }
}

export function cacheDriverProfile(profile) {
  if (!profile) {
    storage.removeItem(KEYS.DRIVER_PROFILE)
    return
  }
  try {
    storage.setItem(KEYS.DRIVER_PROFILE, JSON.stringify(profile))
  } catch (e) {
    console.error('[LocalStorageService] Failed to cache driver profile:', e)
  }
}

export function getCachedDriverProfile() {
  try {
    const raw = storage.getItem(KEYS.DRIVER_PROFILE)
    return raw ? JSON.parse(raw) : null
  } catch (e) {
    return null
  }
}

export function cacheDhalaos(dhalaos) {
  if (!dhalaos) return
  try {
    storage.setItem(KEYS.DHALAOS_LIST, JSON.stringify(dhalaos))
  } catch (e) {
    console.error('[LocalStorageService] Failed to cache dhalaos:', e)
  }
}

export function getCachedDhalaos() {
  try {
    const raw = storage.getItem(KEYS.DHALAOS_LIST)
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
    storage.setItem(KEYS.OFFLINE_COMPLETED_JOBS, JSON.stringify(existing))
  } catch (e) {
    console.error('[LocalStorageService] Failed to mark job completed offline:', e)
  }
}

export function getOfflineCompletedJobs() {
  try {
    const raw = storage.getItem(KEYS.OFFLINE_COMPLETED_JOBS)
    return raw ? JSON.parse(raw) : {}
  } catch (e) {
    return {}
  }
}

export function removeOfflineCompletedJob(assignmentId) {
  try {
    const existing = getOfflineCompletedJobs()
    delete existing[assignmentId]
    storage.setItem(KEYS.OFFLINE_COMPLETED_JOBS, JSON.stringify(existing))
  } catch (e) {
    console.error('[LocalStorageService] Failed to remove offline completed job:', e)
  }
}
