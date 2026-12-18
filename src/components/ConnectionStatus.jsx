import React, { useState, useEffect } from 'react'
import { WifiOff, RefreshCw, CheckCircle2, AlertTriangle, Layers } from 'lucide-react'
import { subscribeNetworkChange } from '../services/NetworkMonitor'
import { subscribeSyncProgress, processQueue } from '../services/SyncService'
import { getAllOfflineActions } from '../services/OfflineService'
import { useNavigate } from 'react-router-dom'

/**
 * Enhanced ConnectionStatus Banner
 * Displays real-time offline status, sync progress, unsynced queue count, and Retry Sync control.
 */
export const ConnectionStatus = ({ driverId }) => {
  const navigate = useNavigate()
  const [isOnline, setIsOnline] = useState(navigator.onLine)
  const [showReconnected, setShowReconnected] = useState(false)
  const [syncState, setSyncState] = useState({ isSyncing: false, currentStep: null })
  const [unsyncedCount, setUnsyncedCount] = useState(0)

  useEffect(() => {
    // 1. Network listener
    const unsubNet = subscribeNetworkChange((online) => {
      setIsOnline(online)
      if (online) {
        setShowReconnected(true)
        setTimeout(() => setShowReconnected(false), 4000)
      }
    })

    // 2. Sync progress listener
    const unsubSync = subscribeSyncProgress((state) => {
      setSyncState(state)
      fetchQueueCount()
    })

    // 3. Initial queue count check
    fetchQueueCount()
    const interval = setInterval(fetchQueueCount, 3000)

    return () => {
      unsubNet()
      unsubSync()
      clearInterval(interval)
    }
  }, [driverId])

  const fetchQueueCount = async () => {
    const actions = await getAllOfflineActions(driverId)
    setUnsyncedCount(actions.length)
  }

  const handleManualSync = async (e) => {
    e.stopPropagation()
    await processQueue(driverId)
    fetchQueueCount()
  }

  if (isOnline && !showReconnected && !syncState.isSyncing && unsyncedCount === 0) {
    return null
  }

  return (
    <div
      onClick={() => unsyncedCount > 0 && navigate('/offline-queue')}
      style={{
        position: 'fixed', top: 0, left: '50%',
        transform: 'translateX(-50%)',
        width: '100%', maxWidth: '430px',
        zIndex: 9998,
        backgroundColor: !isOnline
          ? '#EF4444' // Red for offline
          : syncState.isSyncing
          ? '#2563EB' // Blue for active sync
          : unsyncedCount > 0
          ? '#F59E0B' // Orange for unsynced pending
          : '#153010', // Dark green for reconnected
        color: '#FFFFFF',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '10px 16px',
        paddingTop: 'max(env(safe-area-inset-top), 10px)',
        fontSize: '13px', fontWeight: '600',
        boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
        cursor: unsyncedCount > 0 ? 'pointer' : 'default',
        transition: 'background-color 0.3s ease',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
        {!isOnline ? (
          <>
            <WifiOff size={16} className="shrink-0 animate-pulse" />
            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              🔴 Offline Mode {unsyncedCount > 0 ? `(${unsyncedCount} pending)` : ''}
            </span>
          </>
        ) : syncState.isSyncing ? (
          <>
            <RefreshCw size={16} className="shrink-0 animate-spin" />
            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {syncState.currentStep || 'Syncing offline queue…'}
            </span>
          </>
        ) : unsyncedCount > 0 ? (
          <>
            <AlertTriangle size={16} className="shrink-0" />
            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              ⚠️ {unsyncedCount} job(s) pending sync
            </span>
          </>
        ) : (
          <>
            <CheckCircle2 size={16} className="shrink-0" />
            <span>🟢 Back Online — All synced</span>
          </>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        {unsyncedCount > 0 && (
          <button
            onClick={handleManualSync}
            disabled={syncState.isSyncing || !isOnline}
            style={{
              backgroundColor: 'rgba(255,255,255,0.25)',
              color: '#FFFFFF',
              border: 'none',
              borderRadius: '6px',
              padding: '4px 10px',
              fontSize: '12px',
              fontWeight: '700',
              cursor: isOnline && !syncState.isSyncing ? 'pointer' : 'not-allowed',
              display: 'flex', alignItems: 'center', gap: '4px',
              whiteSpace: 'nowrap',
            }}
          >
            <RefreshCw size={12} className={syncState.isSyncing ? 'animate-spin' : ''} />
            {syncState.isSyncing ? 'Syncing' : 'Sync Now'}
          </button>
        )}

        {unsyncedCount > 0 && (
          <div style={{
            backgroundColor: 'rgba(0,0,0,0.25)',
            padding: '2px 6px',
            borderRadius: '10px',
            fontSize: '11px',
            fontWeight: '800',
            display: 'flex', alignItems: 'center', gap: '2px'
          }}>
            <Layers size={10} />
            {unsyncedCount}
          </div>
        )}
      </div>
    </div>
  )
}
