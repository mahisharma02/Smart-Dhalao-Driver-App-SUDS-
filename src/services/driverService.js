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
  const { data, error } = await supabase.rpc('record_driver_location', {
    p_driver_id: driverId, p_latitude: latitude, p_longitude: longitude,
  })
  if (!error && !data?.success) return { data: null, error: { message: data?.error || 'GPS save failed' } }
  return { data, error }
}

/**
 * Set driver availability_mode via DB RPC.
 * Drivers can only manually set: 'available' | 'offline'
 * 'busy' is set automatically by the system when an assignment is accepted
 * and cleared automatically when collection is completed.
 */
export const setDriverAvailability = async (driverId, mode) => {
  const { data, error } = await supabase
    .rpc('set_driver_availability', {
      p_driver_id: driverId,
      p_mode: mode,
    })

  if (error) return { data: null, error }
  if (data?.success === false) {
    return { data: null, error: { message: data.error || 'Failed to update availability' } }
  }
  return { data, error: null }
}

/**
 * Called when a driver goes offline.
 * Cancels pending notifications and triggers auto-reassignment.
 */
export const handleDriverGoingOffline = async (driverId) => {
  const { data, error } = await supabase
    .rpc('handle_driver_offline', { p_driver_id: driverId })

  if (error) {
    console.error('[driverService] handle_driver_offline failed:', error.message)
    return { data: null, error }
  }
  return { data, error: null }
}
