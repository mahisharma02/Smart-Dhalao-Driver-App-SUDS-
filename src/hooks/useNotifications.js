import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../supabase/client'

/**
 * Fetches any pending assignment for this driver on mount (handles page refresh).
 */
async function fetchPendingAssignment(driverId) {
  try {
    const { data, error } = await supabase
      .from('assignments')
      .select('*, dhalaos(*)')
      .eq('driver_id', driverId)
      .eq('status', 'pending')
      .order('assigned_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (error) {
      console.error('[fetchPendingAssignment] Error:', error.message)
      return null
    }

    if (!data) return null

    // Check if it's expired locally (5 mins = 300000 ms)
    // Force UTC parsing by appending Z if missing, otherwise local timezone offset causes instant expiration
    const rawTime = data.assigned_at
    const utcTime = (rawTime && !rawTime.endsWith('Z') && !rawTime.includes('+')) ? `${rawTime}Z` : rawTime
    const assignedAt = new Date(utcTime).getTime()
    
    if (Date.now() - assignedAt > 300000) {
      return null
    }

    return data
  } catch (err) {
    console.error('[fetchPendingAssignment] Exception:', err)
    return null
  }
}

/**
 * Listens for incoming assignment dispatch via Supabase Realtime (assignments table).
 * Returns { activeNotification, dismissNotification }
 */
export const useNotifications = (driverId) => {
  const [activeNotification, setActiveNotification] = useState(null)

  const dismissNotification = useCallback(() => setActiveNotification(null), [])

  useEffect(() => {
    if (!driverId) return

    // Check for pending assignment on mount
    fetchPendingAssignment(driverId).then((a) => {
      if (a) {
        console.log('[useNotifications] Found pending assignment on mount:', a.id)
        setActiveNotification(a)
      }
    })

    // Subscribe to new INSERTs or UPDATEs on assignments table
    console.log(`[useNotifications] Subscribing to assignments for driver: ${driverId}`)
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
          console.log('[useNotifications] Realtime Received Payload:', payload)
          const row = payload.new
          
          if (row) {
            let status = row.status
            
            // If REPLICA IDENTITY FULL is missing on the DB, UPDATE payloads will omit the status column
            if (status === undefined && payload.eventType === 'UPDATE') {
              console.log('[useNotifications] Status missing in payload (Replica Identity issue). Fetching manually...')
              const { data } = await supabase.from('assignments').select('status').eq('id', row.id).single()
              status = data?.status
            }
            
            if (status === 'pending') {
              console.log('[useNotifications] Pending Assignment Found:', row.id)
              
              try {
                // Fetch full assignment with dhalao details
                const { data, error } = await supabase
                  .from('assignments')
                  .select('*, dhalaos(*)')
                  .eq('id', row.id)
                  .single()

                if (error) {
                  console.error('[useNotifications] Failed to fetch full assignment details:', error.message)
                  return
                }

                if (data) {
                  console.log('[useNotifications] Popup Opened for assignment:', data.id)
                  setActiveNotification(data)
                }
              } catch (err) {
                console.error('[useNotifications] Exception in Realtime handler:', err)
              }
            } else if (status && status !== 'pending') {
              console.log('[useNotifications] Assignment status changed to', status, '- Dismissing popup')
              setActiveNotification((prev) => {
                 if (prev && prev.id === row.id) return null
                 return prev
              })
            }
          }
        }
      )
      .subscribe((status) => {
        console.log('[useNotifications] Realtime Connected Status:', status)
      })

    return () => {
      console.log(`[useNotifications] Unsubscribing channel for driver: ${driverId}`)
      supabase.removeChannel(channel)
    }
  }, [driverId])

  return { activeNotification, dismissNotification }
}
