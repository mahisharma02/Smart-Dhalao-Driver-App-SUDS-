import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '../supabase/client'
import { getDriverByAuthId } from '../services/driverService'
import { cacheDriverProfile, getCachedDriverProfile } from '../services/LocalStorageService'

export const useDriver = (authUserId) => {
  const [driver, setDriver] = useState(null)
  const [resolvedUser, setResolvedUser] = useState(null)
  const [loading, setLoading] = useState(Boolean(authUserId))
  const [error, setError] = useState(null)
  const version = useRef(0)

  const fetchDriver = useCallback(async (silent = false) => {
    const request = ++version.current
    if (!authUserId) { setDriver(null); setResolvedUser(null); setLoading(false); return }
    if (!silent) { setLoading(true);setError(null) }
    const cached = getCachedDriverProfile()
    if (!navigator.onLine && cached?.auth_user_id === authUserId) {
      setDriver(cached); setResolvedUser(authUserId); setLoading(false); return
    }

    try {
    const { data, error } = await getDriverByAuthId(authUserId)
    if (request !== version.current) return

    if (error && silent && error.code !== 'PGRST116') return
    if (error) {
      setError(error.code === 'PGRST116' ? 'NO_DRIVER_PROFILE' : error.message)
      setDriver(null)
    } else {
      setDriver(data)
      cacheDriverProfile(data)
    }
    } catch (err) {
      if (request === version.current && !silent) { setDriver(null); setError(err.message || 'Could not load driver profile') }
    } finally { if (request === version.current) { setResolvedUser(authUserId); setLoading(false) } }
  }, [authUserId])

  useEffect(() => { fetchDriver(); return () => { version.current++ } }, [fetchDriver])

  useEffect(() => {
    const refresh=()=>fetchDriver(true)
    window.addEventListener('online',refresh)
    const timer=setInterval(()=>{if(navigator.onLine) refresh()},15000)
    return ()=>{clearInterval(timer);window.removeEventListener('online',refresh)}
  }, [fetchDriver])

  // Subscribe to real-time driver updates (status & availability_mode changes from other sessions)
  useEffect(() => {
    if (!authUserId) return

    let channel = null
    let disposed = false

    getDriverByAuthId(authUserId).then(({ data }) => {
      if (disposed || !data?.id) return

      const channelName = `driver-self-update-${data.id}-${Math.random().toString(36).substring(7)}`
      channel = supabase
        .channel(channelName)
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'drivers', filter: `id=eq.${data.id}` },
          (payload) => {
            // Merge the updated fields into driver state
            setDriver((prev) => prev ? { ...prev, ...payload.new } : payload.new)
          }
        )
      
      channel.subscribe(status=>{if(status==='SUBSCRIBED')fetchDriver(true)})
    }).catch(console.warn)

    return () => {
      disposed = true
      if (channel) supabase.removeChannel(channel)
    }
  }, [authUserId,fetchDriver])

  return { driver: driver?.auth_user_id === authUserId ? driver : null, loading: loading || Boolean(authUserId && resolvedUser !== authUserId), error, refetch: fetchDriver, setDriver }
}
