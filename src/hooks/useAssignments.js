import { useState, useEffect, useCallback, useRef } from 'react'
import { getAssignmentsByDriver } from '../services/assignmentService'

export const useAssignments = (driverId) => {
  const [assignments, setAssignments] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const request=useRef(0)

  const fetchAssignments = useCallback(async () => {
    const generation=++request.current
    if (!driverId) {setAssignments([]);return}
    setLoading(true)
    setError(null)
    try {
      const { data, error } = await getAssignmentsByDriver(driverId)
      if(error)throw error
      if(generation===request.current)setAssignments(data||[])
    } catch(error) {
      if(generation===request.current)setError(error.message)
    } finally {
      if(generation===request.current)setLoading(false)
    }
  }, [driverId])

  useEffect(() => {
    setAssignments([])
    fetchAssignments()
    window.addEventListener('online',fetchAssignments)
    const visible=()=>{if(document.visibilityState==='visible')fetchAssignments()}
    document.addEventListener('visibilitychange',visible)
    const timer=setInterval(()=>{if(navigator.onLine)fetchAssignments()},15000)
    return ()=>{clearInterval(timer);request.current++;window.removeEventListener('online',fetchAssignments);document.removeEventListener('visibilitychange',visible)}
  },[fetchAssignments])

  return { assignments, loading, error, refetch: fetchAssignments }
}
