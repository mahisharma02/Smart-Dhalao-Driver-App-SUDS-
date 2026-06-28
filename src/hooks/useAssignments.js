import { useState, useEffect, useCallback } from 'react'
import { getAssignmentsByDriver } from '../services/assignmentService'
import { isToday } from '../utils/formatters'

export const useAssignments = (driverId) => {
  const [assignments, setAssignments] = useState([])
  const [todayCount, setTodayCount] = useState(0)
  const [completedCount, setCompletedCount] = useState(0)
  const [acceptanceRate, setAcceptanceRate] = useState('0%')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const fetchAssignments = useCallback(async () => {
    if (!driverId) return
    setLoading(true)
    setError(null)
    const { data, error } = await getAssignmentsByDriver(driverId)
    if (error) { setError(error.message); setLoading(false); return }
    const all = data || []
    setAssignments(all)
    setTodayCount(all.filter((a) => isToday(a.assigned_at)).length)
    const completed = all.filter((a) => a.status === 'completed')
    setCompletedCount(completed.length)
    const actionable = all.filter((a) => !['expired', 'cancelled'].includes(a.status))
    setAcceptanceRate(actionable.length > 0
      ? `${Math.round((completed.length / actionable.length) * 100)}%`
      : '0%')
    setLoading(false)
  }, [driverId])

  useEffect(() => { fetchAssignments() }, [fetchAssignments])

  return { assignments, todayCount, completedCount, acceptanceRate, loading, error, refetch: fetchAssignments }
}
