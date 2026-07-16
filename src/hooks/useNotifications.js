import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../supabase/client'

/**
 * Fetches any pending assignment for this driver on mount (handles page refresh).
 */
async function fetchPendingAssignment(driverId) {
  const { data } = await supabase
    .from('assignments')
    .select('*, dhalaos(*)')
    .eq('driver_id', driverId)
    .eq('status', 'pending')
    .order('assigned_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (!data) return null

  // Check if it's expired locally (5 mins = 300000 ms)
  const assignedAt = new Date(data.assigned_at).getTime()
  if (Date.now() - assignedAt > 300000) {
    return null
  }

  return data
}

/**
 * Listens for incoming assignment dispatch via Supabase Realtime.
 * Returns { activeNotification, dismissNotification }
 */
export const useNotifications = (driverId) => {
  const [activeNotification, setActiveNotification] = useState(null)

  const dismissNotification = useCallback(() => setActiveNotification(null), [])

  useEffect(() => {
    if (!driverId) return

    // Check for pending assignment on mount (page-refresh resilience)
    fetchPendingAssignment(driverId).then((a) => {
      if (a) setActiveNotification(a)
    })

    // Subscribe to new INSERTs or UPDATEs on assignments table
    const channel = supabase
      .channel(`useNotifications-${driverId}`)
      .on(
        'postgres_changes',
        {
          event: '*', // Listen to INSERT and UPDATE
          schema: 'public',
          table: 'assignments',
          filter: `driver_id=eq.${driverId}`,
        },
        async (payload) => {
          const row = payload.new
          if (row.status === 'pending') {
            // Fetch full assignment with dhalao details
            const { data } = await supabase
              .from('assignments')
              .select('*, dhalaos(*)')
              .eq('id', row.id)
              .single()

            if (data) setActiveNotification(data)
          } else {
            // If the assignment status changes to something else (e.g. expired, rejected), dismiss popup
            setActiveNotification((prev) => {
               if (prev && prev.id === row.id) return null
               return prev
            })
          }
        }
      )
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [driverId])

  return { activeNotification, dismissNotification }
}
