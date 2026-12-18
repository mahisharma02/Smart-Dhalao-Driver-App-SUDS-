/**
 * Haversine formula — returns distance in kilometres between two GPS points.
 */
export function calculateDistance(lat1, lon1, lat2, lon2) {
  if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return null
  if ([lat1, lon1, lat2, lon2].some(v => String(v).trim() === '')) return null
  const [l1, ln1, l2, ln2] = [lat1, lon1, lat2, lon2].map(Number)
  if (![l1, ln1, l2, ln2].every(Number.isFinite) || Math.abs(l1) > 90 || Math.abs(l2) > 90 || Math.abs(ln1) > 180 || Math.abs(ln2) > 180) return null
  const R = 6371
  const dLat = ((l2 - l1) * Math.PI) / 180
  const dLon = ((ln2 - ln1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((l1 * Math.PI) / 180) *
      Math.cos((l2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2)
  const clamped = Math.min(1, Math.max(0, a))
  const c = 2 * Math.atan2(Math.sqrt(clamped), Math.sqrt(1 - clamped))
  return R * c // km
}

/**
 * Format distance for display. Returns "0.3 km" or "350 m".
 */
export function formatDistance(km) {
  if (km == null || !Number.isFinite(Number(km)) || Number(km) < 0) return '—'
  km = Number(km)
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
 * Check if driver has arrived (within 50 metres of destination).
 */
export function hasArrived(driverLat, driverLon, destLat, destLon) {
  const dist = calculateDistance(driverLat, driverLon, destLat, destLon)
  return dist !== null && dist <= 0.05 // 50 m
}
