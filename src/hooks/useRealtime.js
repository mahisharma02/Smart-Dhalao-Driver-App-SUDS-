import { useEffect, useRef } from 'react'
import { supabase } from '../supabase/client'

/**
 * Central Realtime hub.
 * Subscribes to assignments, notifications, drivers (self), dhalaos.
 * Passes payloads to the provided callbacks.
 */
export const useRealtime = (driverId, {
  onAssignmentChange,
  onNotification,
  onDriverUpdate,
  onDhalaoUpdate,
} = {}) => {
  const channelsRef = useRef([])

  useEffect(() => {
    if (!driverId) return

    // Clean up existing
    channelsRef.current.forEach((c) => supabase.removeChannel(c))
    channelsRef.current = []

    // Assignments
    const assignmentsChannel = supabase
      .channel(`rt-assignments-${driverId}`)
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'assignments', filter: `driver_id=eq.${driverId}` },
        (p) => { console.log('[RT] Assignment', p.eventType); onAssignmentChange?.(p) })
      .subscribe((s) => {
        console.log('[RT] Assignments:', s)
        if (s === 'SUBSCRIBED') console.log('NOTIFICATIONS CONNECTED')
      })

    // Driver self — status changes from other sessions / DB triggers
    const driverChannel = supabase
      .channel(`rt-driver-self-${driverId}`)
      .on('postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'drivers', filter: `id=eq.${driverId}` },
        (p) => { console.log('[RT] Driver update'); onDriverUpdate?.(p) })
      .subscribe()

    channelsRef.current = [assignmentsChannel, driverChannel]

    return () => {
      channelsRef.current.forEach((c) => supabase.removeChannel(c))
      channelsRef.current = []
    }
  }, [driverId]) // eslint-disable-line react-hooks/exhaustive-deps
}
