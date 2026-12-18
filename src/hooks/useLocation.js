import { useState, useEffect, useCallback, useRef } from 'react'
import { isDemoMode } from '../demo/mode.js'
import { supabase } from '../supabase/client'
import { startWatching, stopWatching, uploadLocation } from '../services/LocationService'

/**
 * GPS tracking hook.
 * Starts watchPosition on mount, uploads to Supabase every 10s.
 * Returns { location: { latitude, longitude, accuracy } | null }
 */
export const useLocation = (driverId) => {
  const [location, setLocation] = useState(null)
  const driverIdRef = useRef(driverId)

  useEffect(() => { driverIdRef.current = driverId }, [driverId])

  const handleUpdate = useCallback((pos) => {
    setLocation(pos)
    if (driverIdRef.current) {
      uploadLocation(driverIdRef.current, pos)
    }
  }, [])

  useEffect(() => {
    if (isDemoMode) return supabase.subscribePosition(setLocation)
    startWatching(handleUpdate)
    return () => stopWatching()
  }, [handleUpdate])

  return { location }
}
