import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../supabase/client'

/**
 * Fetches any pending notification for this driver on mount (handles page refresh).
 */
async function fetchPendingNotification(driverId) {
  try {
    const { data, error } = await supabase
      .from('notifications')
      .select('*, dhalaos(*), assignments(distance_km)')
      .eq('driver_id', driverId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (error) {
      console.error('[fetchPendingNotification] Error:', error.message)
      return null
    }

    if (!data) return null

    // Check if it's expired locally (5 mins = 300000 ms)
    const createdAt = new Date(data.created_at).getTime()
    if (Date.now() - createdAt > 300000) {
      return null
    }

    return data
  } catch (err) {
    console.error('[fetchPendingNotification] Exception:', err)
    return null
  }
}

/**
 * Listens for incoming assignment dispatch via Supabase Realtime (notifications table).
 * Returns { activeNotification, dismissNotification }
 */
export const useNotifications = (driverId) => {
  const [activeNotification, setActiveNotification] = useState(null)

  const dismissNotification = useCallback(() => setActiveNotification(null), [])

  useEffect(() => {
    if (!driverId) return

    // Check for pending notification on mount
    fetchPendingNotification(driverId).then((n) => {
      if (n) {
        console.log('[useNotifications] Found pending notification on mount:', n.id)
        setActiveNotification(n)
      }
    })

    // Subscribe to new INSERTs or UPDATEs on notifications table
    console.log(`[useNotifications] Subscribing to notifications for driver: ${driverId}`)
    const channel = supabase
      .channel(`useNotifications-${driverId}`)
      .on(
        'postgres_changes',
        {
          event: '*', // Listen to INSERT and UPDATE
          schema: 'public',
          table: 'notifications',
          filter: `driver_id=eq.${driverId}`,
        },
        async (payload) => {
          console.log('[useNotifications] Realtime Received Payload:', payload)
          const row = payload.new
          
          if (row && row.status === 'pending') {
            console.log('[useNotifications] Notification Inserted/Pending:', row.id)
            
            try {
              // Fetch full notification with dhalao details
              const { data, error } = await supabase
                .from('notifications')
                .select('*, dhalaos(*), assignments(distance_km)')
                .eq('id', row.id)
                .single()

              if (error) {
                console.error('[useNotifications] Failed to fetch full notification details:', error.message)
                return
              }

              if (data) {
                console.log('[useNotifications] Full Notification Data fetched successfully. Triggering Popup.')
                setActiveNotification(data)
              }
            } catch (err) {
              console.error('[useNotifications] Exception in Realtime handler:', err)
            }
          } else if (row && row.status !== 'pending') {
            // If the notification status changes to something else (e.g. expired, rejected), dismiss popup
            console.log('[useNotifications] Notification status changed to', row.status, '- Dismissing popup')
            setActiveNotification((prev) => {
               if (prev && prev.id === row.id) return null
               return prev
            })
          }
        }
      )
      .subscribe((status) => {
        console.log('[useNotifications] Subscription Status:', status)
      })

    return () => {
      console.log(`[useNotifications] Unsubscribing channel for driver: ${driverId}`)
      supabase.removeChannel(channel)
    }
  }, [driverId])

  return { activeNotification, dismissNotification }
}
