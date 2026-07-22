/**
 * NetworkMonitor.js
 * Provides real-time network connectivity status and subscriber callbacks.
 */

let listeners = []
let isOnlineState = typeof navigator !== 'undefined' ? navigator.onLine : true

function notifyListeners(status) {
  isOnlineState = status
  listeners.forEach((fn) => {
    try {
      fn(status)
    } catch (e) {
      console.error('[NetworkMonitor] Listener error:', e)
    }
  })
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => notifyListeners(true))
  window.addEventListener('offline', () => notifyListeners(false))
}

export function isOnline() {
  return typeof navigator !== 'undefined' ? navigator.onLine : true
}

export function subscribeNetworkChange(callback) {
  listeners.push(callback)
  // Immediate invocation with current status
  callback(isOnline())

  return function unsubscribe() {
    listeners = listeners.filter((fn) => fn !== callback)
  }
}

/**
 * Optional active ping test to verify true internet reachability.
 */
export async function checkActualConnectivity() {
  if (!navigator.onLine) return false
  try {
    const res = await fetch('/favicon.ico?_t=' + Date.now(), { method: 'HEAD', cache: 'no-store' })
    return res.ok || res.status < 400
  } catch (err) {
    return false
  }
}
