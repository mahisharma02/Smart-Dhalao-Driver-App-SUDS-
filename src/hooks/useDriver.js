import { useState, useEffect, useCallback } from 'react'
import { getDriverByAuthId } from '../services/driverService'

export const useDriver = (authUserId) => {
  const [driver, setDriver] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const fetchDriver = useCallback(async () => {
    console.log('HOOK START')
    console.log('auth user id:', authUserId)
    if (!authUserId) { setDriver(null); return }
    console.log('DRIVER PROFILE LOADING')
    setLoading(true)
    setError(null)
    
    console.log('query executed')
    const { data, error } = await getDriverByAuthId(authUserId)
    
    if (error) {
      console.log('query error:', error)
      setError(error.code === 'PGRST116' ? 'NO_DRIVER_PROFILE' : error.message)
      setDriver(null)
    } else {
      console.log('rows returned:', data ? 1 : 0)
      console.log('driver object:', data)
      console.log('DRIVER PROFILE FOUND')
      setDriver(data)
    }
    console.log('hook finished')
    setLoading(false)
  }, [authUserId])

  useEffect(() => { fetchDriver() }, [fetchDriver])

  return { driver, loading, error, refetch: fetchDriver }
}
