import { useState, useEffect, useCallback } from 'react'
import { getAssignmentsByDriver } from '../services/assignmentService'

export const useAssignments = (driverId) => {
  const [assignments, setAssignments] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const fetchAssignments = useCallback(async () => {
    if (!driverId) return
    setLoading(true)
    setError(null)
    const { data, error } = await getAssignmentsByDriver(driverId)
    if (error) { setError(error.message); setLoading(false); return }
    setAssignments(data || [])
    setLoading(false)
  }, [driverId])

  useEffect(() => { fetchAssignments() }, [fetchAssignments])

  return { assignments, loading, error, refetch: fetchAssignments }
}
