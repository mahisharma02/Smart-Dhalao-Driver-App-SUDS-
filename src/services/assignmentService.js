import { supabase } from '../supabase/client'

export const getAssignmentsByDriver = async (driverId) => {
  const { data, error } = await supabase
    .from('assignments')
    .select(`id, status, assigned_at, accepted_at, completed_at, distance_km,
             dhalaos ( id, dhalao_name, address, latitude, longitude )`)
    .eq('driver_id', driverId)
    .neq('status', 'pending')
    .order('assigned_at', { ascending: false })
  return { data, error }
}

export const getActiveAssignment = async (driverId) => {
  const { data, error } = await supabase
    .from('assignments')
    .select(`id, status, assigned_at, accepted_at, distance_km,
             dhalaos ( id, dhalao_name, address, latitude, longitude, fill_level, last_emptied )`)
    .eq('driver_id', driverId)
    .eq('status', 'accepted')
    .order('accepted_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  return { data, error }
}

export const getCompletedAssignments = async (driverId) => {
  const { data, error } = await supabase
    .from('assignments')
    .select(`id, status, assigned_at, accepted_at, completed_at, distance_km,
             dhalaos ( id, dhalao_name, address )`)
    .eq('driver_id', driverId)
    .eq('status', 'completed')
    .order('completed_at', { ascending: false })
  return { data, error }
}

export const getTodayAssignments = async (driverId) => {
  const start = new Date(); start.setHours(0, 0, 0, 0)
  const { data, error } = await supabase
    .from('assignments')
    .select('id, status, assigned_at')
    .eq('driver_id', driverId)
    .gte('assigned_at', start.toISOString())
  return { data, error }
}
