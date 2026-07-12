import { supabase } from '../supabase/client'

let watchId = null
let lastUploadTime = 0
let latestPosition = null
const UPLOAD_INTERVAL_MS = 10_000 // 10 seconds

/**
 * Start watching GPS position.
 * @param {Function} onUpdate - called with { latitude, longitude, accuracy } on every GPS change
 */
export function startWatching(onUpdate) {
  if (!navigator.geolocation) {
    console.warn('[LocationService] Geolocation not supported')
    return
  }
  if (watchId !== null) return // already watching

  watchId = navigator.geolocation.watchPosition(
    (position) => {
      const { latitude, longitude, accuracy } = position.coords
      console.log('GPS Update Received\nLatitude:', latitude, '\nLongitude:', longitude, '\nAccuracy:', accuracy, '\nTimestamp:', position.timestamp)
      latestPosition = { latitude, longitude, accuracy }
      onUpdate(latestPosition)
    },
    (err) => console.error('[LocationService] GPS error:', err.message),
    { enableHighAccuracy: true, timeout: 15_000, maximumAge: 5_000 }
  )
}

/** Stop watching GPS position. */
export function stopWatching() {
  if (watchId !== null) {
    navigator.geolocation.clearWatch(watchId)
    watchId = null
    latestPosition = null
  }
}

/**
 * Upload driver location to Supabase (throttled to every 10s).
 * @param {string} driverId
 * @param {{ latitude: number, longitude: number, accuracy?: number }} position
 */
export async function uploadLocation(driverId, position) {
  if (!driverId || !position) return
  const now = Date.now()
  if (now - lastUploadTime < UPLOAD_INTERVAL_MS) return
  lastUploadTime = now

  const { latitude, longitude, accuracy } = position

  // Upsert driver_locations
  const { error: error1 } = await supabase.from('driver_locations').upsert(
    { driver_id: driverId, latitude, longitude, accuracy: accuracy ?? null, updated_at: new Date().toISOString() },
    { onConflict: 'driver_id' }
  )
  if (error1) console.error('[LocationService] SQL error upserting driver_locations:', error1)

  // Also keep drivers.latitude/longitude in sync
  const { error: error2 } = await supabase
    .from('drivers')
    .update({ latitude, longitude })
    .eq('id', driverId)
  if (error2) console.error('[LocationService] SQL error updating drivers:', error2)

  if (!error1 && !error2) {
    console.log('Driver saved to DB')
  }
}

/** Get a single GPS fix (one-shot). */
export function getCurrentPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('Geolocation not supported')); return }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy }),
      (err) => reject(err),
      { enableHighAccuracy: true, timeout: 10_000 }
    )
  })
}
