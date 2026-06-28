import React, { useState, useEffect } from 'react'
import { WifiOff } from 'lucide-react'

/**
 * Slim banner that appears when the browser goes offline.
 * Monitors the native online/offline events.
 */
export const ConnectionStatus = () => {
  const [isOnline, setIsOnline] = useState(navigator.onLine)
  const [showReconnected, setShowReconnected] = useState(false)

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true)
      setShowReconnected(true)
      setTimeout(() => setShowReconnected(false), 3000)
    }
    const handleOffline = () => setIsOnline(false)

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  if (isOnline && !showReconnected) return null

  return (
    <div
      style={{
        position: 'fixed', top: 0, left: '50%',
        transform: 'translateX(-50%)',
        width: '100%', maxWidth: '430px',
        zIndex: 9998,
        backgroundColor: isOnline ? '#153010' : '#EF4444',
        color: '#FFFFFF',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        gap: '8px',
        padding: '10px 16px',
        paddingTop: 'max(env(safe-area-inset-top), 10px)',
        fontSize: '13px', fontWeight: '600',
      }}
    >
      <WifiOff size={15} />
      {isOnline ? '✓ Reconnected' : 'Connection Lost — Trying to reconnect…'}
    </div>
  )
}
