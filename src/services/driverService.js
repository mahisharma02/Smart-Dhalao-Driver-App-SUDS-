import { supabase } from '../supabase/client'

export const getDriverByAuthId = async (authUserId) => {
  const { data, error } = await supabase
    .from('drivers')
    .select('*')
    .eq('auth_user_id', authUserId)
    .single()
  return { data, error }
}

export const updateDriverStatus = async (driverId, status) => {
  const { data, error } = await supabase
    .from('drivers')
    .update({ status })
    .eq('id', driverId)
    .select()
    .single()
  return { data, error }
}

export const updateDriverLocation = async (driverId, latitude, longitude) => {
  const { data, error } = await supabase
    .from('driver_locations')
    .upsert(
      { driver_id: driverId, latitude, longitude, updated_at: new Date().toISOString() },
      { onConflict: 'driver_id' }
    )
  return { data, error }
}
