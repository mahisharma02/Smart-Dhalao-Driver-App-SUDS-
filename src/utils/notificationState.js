export function notificationSecondsLeft(notification, now = Date.now()) {
  const raw = notification?.expires_at
  if (typeof raw !== 'string') return 0
  const expiry = Date.parse(/(Z|[+-]\d{2}:?\d{2})$/i.test(raw) ? raw : raw + 'Z')
  return Number.isFinite(expiry) ? Math.max(0, Math.ceil((expiry - now) / 1000)) : 0
}

export function isPendingNotification(notification, driverId, now = Date.now()) {
  return Boolean(notification && notification.driver_id === driverId &&
    notification.status === 'pending' && notification.assignments?.status === 'pending' &&
    notificationSecondsLeft(notification, now) > 0)
}
