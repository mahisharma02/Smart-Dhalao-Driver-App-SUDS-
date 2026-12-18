import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '../supabase/client'
import { cacheActiveAssignment, getCachedActiveAssignment, getOfflineCompletedJobs } from '../services/LocalStorageService'
import { isOnline } from '../services/NetworkMonitor'

/**
 * Fetches the driver's current accepted/arrived assignment with full dhalao & proof details.
 */
async function fetchActiveAssignment(driverId) {
  if (!driverId) return null
  if (!isOnline()) {
    return getCachedActiveAssignment(driverId)
  }

  try {
    const { data, error } = await supabase
      .from('assignments')
      .select(`
        id, driver_id, status, assigned_at, accepted_at, distance_km,
        dhalaos ( id, dhalao_name, address, latitude, longitude, fill_level, last_emptied ),
        collection_proofs ( id, verification_status, photo_url )
      `)
      .eq('driver_id', driverId)
      .in('status', ['accepted', 'arrived'])
      .order('accepted_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (error) throw error
    return data
  } catch (err) {
    console.warn('[useActiveAssignment] Network error, loading cached assignment:', err)
    return getCachedActiveAssignment(driverId)
  }
}

/**
 * Tracks the driver's active (accepted/arrived) assignment.
 */
export const useActiveAssignment = (driverId) => {
  const [activeAssignment, setActiveAssignment] = useState(() => getCachedActiveAssignment(driverId))
  const [tripCompleted, setTripCompleted] = useState(false)
  const dhalaoChannelRef = useRef(null)
  const requestVersion = useRef(0)
  const activeIdRef = useRef(activeAssignment?.id)

  const load = useCallback(async () => {
    const version = ++requestVersion.current
    const data = await fetchActiveAssignment(driverId)
    if (version !== requestVersion.current) return null
    if (isOnline()) cacheActiveAssignment(data)
    // Check if job was completed offline and pending sync
    const offlineCompleted = getOfflineCompletedJobs()
    if (data && offlineCompleted[data.id]) {
      // Mark as completing/unsynced in UI
      data.completedOfflinePendingSync = true
    }
    activeIdRef.current = data?.id
    if (data) setTripCompleted(false)
    setActiveAssignment(data)
    return data
  }, [driverId])

  // Subscribe to dhalaos changes for the active assignment's dhalao
  const subscribeToDhalao = useCallback((dhalaoId) => {
    if (dhalaoChannelRef.current) {
      supabase.removeChannel(dhalaoChannelRef.current)
      dhalaoChannelRef.current = null
    }
    if (!dhalaoId) return

    const channel = supabase
      .channel(`active-dhalao-${dhalaoId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'dhalaos',
          filter: `id=eq.${dhalaoId}`,
        },
        (payload) => {
          const updated = payload.new
          setActiveAssignment((prev) =>
            prev ? { ...prev, dhalaos: updated } : prev
          )
        }
      )
      .subscribe()

    dhalaoChannelRef.current = channel
  }, [])

  // Watch assignments table for status changes
  useEffect(() => {
    if (!driverId) return

    load()

    const channel = supabase
      .channel(`active-assignment-driver-${driverId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'assignments',
          filter: `driver_id=eq.${driverId}`,
        },
        (payload) => {
          const updated = payload.new
          if (['accepted', 'arrived'].includes(updated.status)) {
            load()
          } else if (updated.id === activeIdRef.current && ['completed', 'rejected', 'expired', 'cancelled'].includes(updated.status)) {
            requestVersion.current++
            activeIdRef.current = null
            cacheActiveAssignment(null)
            setTripCompleted(updated.status === 'completed')
            setActiveAssignment(null)
          }
        }
      )
      .subscribe(status => { if (status === 'SUBSCRIBED') load() })

    return () => {
      requestVersion.current++
      supabase.removeChannel(channel)
      if (dhalaoChannelRef.current) {
        supabase.removeChannel(dhalaoChannelRef.current)
        dhalaoChannelRef.current = null
      }
    }
  }, [driverId, load])

  // Watch collection_proofs for this driver
  useEffect(() => {
    if (!driverId) return

    const channel = supabase
      .channel(`active-proof-driver-${driverId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'collection_proofs',
          filter: `driver_id=eq.${driverId}`,
        },
        () => load()
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'collection_proofs',
          filter: `driver_id=eq.${driverId}`,
        },
        () => load()
      )
      .subscribe(status => { if (status === 'SUBSCRIBED') load() })

    return () => supabase.removeChannel(channel)
  }, [driverId, load])

  // When active assignment changes, subscribe to its dhalao
  useEffect(() => {
    subscribeToDhalao(activeAssignment?.dhalaos?.id ?? null)
  }, [activeAssignment?.dhalaos?.id, subscribeToDhalao])

  const clearTripCompleted = useCallback(() => {
    setTripCompleted(false)
  }, [])

  useEffect(() => {
    const reconnect = () => load()
    window.addEventListener('online', reconnect)
    const interval=setInterval(()=>{if(isOnline())load()},15000)
    return () => {window.removeEventListener('online', reconnect);clearInterval(interval)}
  }, [load])

  return { activeAssignment, tripCompleted, clearTripCompleted, reload: load }
}
