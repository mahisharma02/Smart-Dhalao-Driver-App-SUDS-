import { supabase } from '../supabase/client'

export const getNotifications = async (driverId) => {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('driver_id', driverId)
    .order('created_at', { ascending: false })
    .limit(20)
  return { data, error }
}

export const markNotificationRead = async (notificationId) => {
  const { data, error } = await supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('id', notificationId)
  return { data, error }
}
