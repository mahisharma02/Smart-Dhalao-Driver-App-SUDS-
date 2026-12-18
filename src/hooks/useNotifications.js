import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '../supabase/client'
import { isPendingNotification } from '../utils/notificationState'

export const useNotifications = (driverId) => {
  const [activeNotification, setActiveNotification] = useState(null)
  const generation = useRef(0)
  const dismissNotification = useCallback(() => {
    generation.current++
    setActiveNotification(null)
  }, [])

  useEffect(() => {
    setActiveNotification(null)
    if (!driverId) return
    let stopped = false
    const refresh = async () => {
      const version = ++generation.current
      try {
        const { data, error } = await supabase
          .from('notifications')
          .select('*, assignments!inner(*, dhalaos(*))')
          .eq('driver_id', driverId)
          .eq('status', 'pending')
          .eq('assignments.status', 'pending')
          .gt('expires_at', new Date().toISOString())
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()
        if (error) throw error
        if (!stopped && version === generation.current) {
          setActiveNotification(isPendingNotification(data, driverId) ? data : null)
        }
      } catch (error) {
        // A temporary network failure must not clear an otherwise valid request.
        console.error('Notification refresh failed:', error.message)
      }
    }
    const channel = supabase
      .channel(`useNotifications-${driverId}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'notifications',
        filter: `driver_id=eq.${driverId}`,
      }, refresh)
      .subscribe(status => { if (status === 'SUBSCRIBED') refresh() })
    refresh()
    const timer = setInterval(refresh, 15000)
    const onVisible = () => { if (document.visibilityState === 'visible') refresh() }
    window.addEventListener('online', refresh)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      stopped = true
      generation.current++
      clearInterval(timer)
      window.removeEventListener('online', refresh)
      document.removeEventListener('visibilitychange', onVisible)
      supabase.removeChannel(channel)
    }
  }, [driverId])

  return { activeNotification: activeNotification?.driver_id === driverId ? activeNotification : null, dismissNotification }
}
