import { useState, useEffect, useCallback } from 'react'
import { getDriverByAuthId } from '../services/driverService'

export const useDriver = (authUserId) => {
  const [driver, setDriver] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const fetchDriver = useCallback(async () => {
    if (!authUserId) { setDriver(null); return }
    console.log('DRIVER PROFILE LOADING')
    setLoading(true)
    setError(null)
    const { data, error } = await getDriverByAuthId(authUserId)
    if (error) {
      setError(error.code === 'PGRST116' ? 'NO_DRIVER_PROFILE' : error.message)
      setDriver(null)
    } else {
      console.log('DRIVER PROFILE FOUND')
      setDriver(data)
    }
    setLoading(false)
  }, [authUserId])

  useEffect(() => { fetchDriver() }, [fetchDriver])

  return { driver, loading, error, refetch: fetchDriver }
}
