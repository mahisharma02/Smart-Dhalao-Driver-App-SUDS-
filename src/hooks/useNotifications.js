import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../supabase/client'

/**
 * Fetches any pending notification for this driver on mount (handles page refresh).
 */
async function fetchPendingNotification(driverId) {
  try {
    const { data, error } = await supabase
      .from('notifications')
      .select('*, assignments(*, dhalaos(*))')
      .eq('driver_id', driverId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (error) {
      console.error('[AUDIT] [fetchPendingNotification] Error:', error.message)
      return null
    }

    if (!data) return null

    // Return the notification (we rely on the backend to mark it expired if it timed out)
    return data
  } catch (err) {
    console.error('[AUDIT] [fetchPendingNotification] Exception:', err)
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
        console.log('[AUDIT] [useNotifications] Found pending notification on mount:', n.id)
        setActiveNotification(n)
      }
    })

    // Subscribe to new INSERTs or UPDATEs on notifications table
    console.log(`[AUDIT] [useNotifications] Subscribing to notifications for driver: ${driverId}`)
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
          console.log('[AUDIT] [useNotifications] Realtime Received Payload on notifications:', payload)
          const row = payload.new
          
          if (row) {
            let status = row.status
            
            // Fallback just in case REPLICA IDENTITY FULL hasn't been set yet
            if (status === undefined && payload.eventType === 'UPDATE') {
              console.log('[AUDIT] [useNotifications] Status missing in payload. Fetching manually...')
              const { data } = await supabase.from('notifications').select('status').eq('id', row.id).single()
              status = data?.status
            }
            
            if (status === 'pending') {
              console.log('[AUDIT] [useNotifications] Pending Notification Found:', row.id)
              
              try {
                // Fetch full notification with assignment & dhalao details
                const { data, error } = await supabase
                  .from('notifications')
                  .select('*, assignments(*, dhalaos(*))')
                  .eq('id', row.id)
                  .single()

                if (error) {
                  console.error('[AUDIT] [useNotifications] Failed to fetch full notification details:', error.message)
                  return
                }

                if (data) {
                  console.log('[AUDIT] [useNotifications] Popup Opened for notification:', data.id)
                  setActiveNotification(data)
                }
              } catch (err) {
                console.error('[AUDIT] [useNotifications] Exception in Realtime handler:', err)
              }
            } else if (status && status !== 'pending') {
              console.log('[AUDIT] [useNotifications] Notification status changed to', status, '- Dismissing popup')
              setActiveNotification((prev) => {
                 if (prev && prev.id === row.id) return null
                 return prev
              })
            }
          }
        }
      )
      .subscribe((status) => {
        console.log('[AUDIT] [useNotifications] Realtime Connected Status:', status)
      })

    return () => {
      console.log(`[AUDIT] [useNotifications] Unsubscribing channel for driver: ${driverId}`)
      supabase.removeChannel(channel)
    }
  }, [driverId])

  return { activeNotification, dismissNotification }
}
