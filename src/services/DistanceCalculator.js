/**
 * Haversine formula — returns distance in kilometres between two GPS points.
 */
export function calculateDistance(lat1, lon1, lat2, lon2) {
  if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return null
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return R * c // km
}

/**
 * Format distance for display. Returns "0.3 km" or "350 m".
 */
export function formatDistance(km) {
  if (km == null) return '—'
  if (km < 1) return `${Math.round(km * 1000)} m`
  return `${km.toFixed(1)} km`
}

/**
 * Estimate travel time in minutes.
 * Assumes average urban speed of 25 km/h.
 */
export function estimateETA(km, speedKmh = 25) {
  if (km == null) return null
  const hours = km / speedKmh
  const minutes = Math.round(hours * 60)
  return minutes < 1 ? '< 1 min' : `${minutes} min`
}

/**
 * Check if driver has arrived (within 30 metres of destination).
 */
export function hasArrived(driverLat, driverLon, destLat, destLon) {
  const dist = calculateDistance(driverLat, driverLon, destLat, destLon)
  return dist !== null && dist <= 0.03 // 30 m
}
