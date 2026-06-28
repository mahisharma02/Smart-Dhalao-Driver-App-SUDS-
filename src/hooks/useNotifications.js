import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../supabase/client'

/**
 * Fetches any pending notification for this driver on mount (handles page refresh).
 */
async function fetchPendingNotification(driverId) {
  const { data } = await supabase
    .from('notifications')
    .select('*, dhalaos(*), assignments(distance_km)')
    .eq('driver_id', driverId)
    .eq('status', 'pending')
    .gt('expires_at', new Date().toISOString()) // not yet expired server-side
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  return data
}

/**
 * Listens for incoming assignment notifications via Supabase Realtime.
 * Returns { activeNotification, dismissNotification }
 */
export const useNotifications = (driverId) => {
  const [activeNotification, setActiveNotification] = useState(null)

  const dismissNotification = useCallback(() => setActiveNotification(null), [])

  useEffect(() => {
    if (!driverId) return

    // Check for pending notification on mount (page-refresh resilience)
    fetchPendingNotification(driverId).then((n) => {
      if (n) setActiveNotification(n)
    })

    // Subscribe to new INSERTs on notifications table
    const channel = supabase
      .channel(`useNotifications-${driverId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'notifications',
          filter: `driver_id=eq.${driverId}`,
        },
        async (payload) => {
          const notif = payload.new
          if (notif.status !== 'pending') return

          // Fetch full notification with dhalao details
          const { data } = await supabase
            .from('notifications')
            .select('*, dhalaos(*), assignments(distance_km)')
            .eq('id', notif.id)
            .single()

          if (data) setActiveNotification(data)
        }
      )
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [driverId])

  return { activeNotification, dismissNotification }
}
