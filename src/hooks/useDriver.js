import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../supabase/client'
import { getDriverByAuthId } from '../services/driverService'

export const useDriver = (authUserId) => {
  const [driver, setDriver] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const fetchDriver = useCallback(async () => {
    if (!authUserId) { setDriver(null); return }
    setLoading(true)
    setError(null)

    const { data, error } = await getDriverByAuthId(authUserId)

    if (error) {
      setError(error.code === 'PGRST116' ? 'NO_DRIVER_PROFILE' : error.message)
      setDriver(null)
    } else {
      setDriver(data)
    }
    setLoading(false)
  }, [authUserId])

  useEffect(() => { fetchDriver() }, [fetchDriver])

  // Subscribe to real-time driver updates (status & availability_mode changes from other sessions)
  useEffect(() => {
    if (!authUserId) return

    let channel = null

    getDriverByAuthId(authUserId).then(({ data }) => {
      if (!data?.id) return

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
      
      channel.subscribe()
    })

    return () => {
      if (channel) supabase.removeChannel(channel)
    }
  }, [authUserId])

  return { driver, loading, error, refetch: fetchDriver, setDriver }
}
