import React, { useEffect, useState, useContext } from 'react'
import { AppContext } from '../App'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, RefreshCw, Layers, Image as ImageIcon, AlertCircle, CheckCircle2, Wifi, WifiOff, Trash2 } from 'lucide-react'
import { getAllOfflineActions, removeOfflineAction } from '../services/OfflineService'
import { processQueue, subscribeSyncProgress } from '../services/SyncService'
import { isOnline, subscribeNetworkChange } from '../services/NetworkMonitor'

export const OfflineQueueScreen = () => {
  const navigate = useNavigate()
  const { driver } = useContext(AppContext)
  const [actions, setActions] = useState([])
  const [loading, setLoading] = useState(true)
  const [online, setOnline] = useState(isOnline())
  const [syncState, setSyncState] = useState({ isSyncing: false, currentStep: null })

  const loadQueue = async () => {
    setLoading(true)
    const list = await getAllOfflineActions(driver?.id)
    setActions(list)
    setLoading(false)
  }

  useEffect(() => {
    loadQueue()
    const unsubNet = subscribeNetworkChange(setOnline)
    const unsubSync = subscribeSyncProgress((state) => {
      setSyncState(state)
      loadQueue()
    })
    return () => {
      unsubNet()
      unsubSync()
    }
  }, [driver?.id])

  const handleSyncAll = async () => {
    await processQueue(driver?.id)
    loadQueue()
  }

  const handleDelete = async (actionId, assignmentId) => {
    if (window.confirm('Are you sure you want to discard this offline completed action?')) {
      await removeOfflineAction(actionId, assignmentId)
      loadQueue()
    }
  }

  const totalPhotosCount = actions.reduce((acc, curr) => acc + (curr.photos?.length || 0), 0)

  return (
    <div style={{ minHeight: '100dvh', backgroundColor: '#F8F9FA', paddingBottom: '90px' }}>
      {/* Header */}
      <div style={{
        padding: '44px 20px 20px',
        background: 'linear-gradient(135deg, #0A1707 0%, #153010 100%)',
        color: '#FFFFFF',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button
            onClick={() => navigate('/home')}
            style={{ backgroundColor: 'rgba(255,255,255,0.15)', border: 'none', color: '#FFF', borderRadius: '50%', width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 style={{ fontSize: '18px', fontWeight: '800', margin: 0 }}>Offline Queue</h1>
            <p style={{ fontSize: '12px', color: 'rgba(255,255,255,0.8)', margin: 0 }}>
              {actions.length} pending action(s) saved locally
            </p>
          </div>
        </div>

        <div style={{
          backgroundColor: online ? '#153010' : '#EF4444',
          color: '#FFF',
          padding: '4px 10px',
          borderRadius: '12px',
          fontSize: '11px',
          fontWeight: '700',
          display: 'flex', alignItems: 'center', gap: '4px'
        }}>
          {online ? <Wifi size={12} /> : <WifiOff size={12} />}
          {online ? 'Online' : 'Offline'}
        </div>
      </div>

      <div style={{ padding: '16px' }}>
        {/* Sync Controls & Stats */}
        <div style={{ backgroundColor: '#FFFFFF', borderRadius: '16px', padding: '16px', boxShadow: '0 2px 8px rgba(0,0,0,0.05)', marginBottom: '16px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '16px' }}>
            <div style={{ backgroundColor: '#F3F4F6', borderRadius: '12px', padding: '12px', textAlign: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px', color: '#4B5563', fontSize: '11px', fontWeight: '700', marginBottom: '2px' }}>
                <Layers size={14} /> UNSETTLED JOBS
              </div>
              <div style={{ fontSize: '20px', fontWeight: '800', color: '#1F2937' }}>{actions.length}</div>
            </div>

            <div style={{ backgroundColor: '#F3F4F6', borderRadius: '12px', padding: '12px', textAlign: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px', color: '#4B5563', fontSize: '11px', fontWeight: '700', marginBottom: '2px' }}>
                <ImageIcon size={14} /> QUEUED PHOTOS
              </div>
              <div style={{ fontSize: '20px', fontWeight: '800', color: '#1F2937' }}>{totalPhotosCount}</div>
            </div>
          </div>

          <button
            onClick={handleSyncAll}
            disabled={!online || syncState.isSyncing || actions.length === 0}
            style={{
              width: '100%',
              padding: '14px',
              backgroundColor: online && actions.length > 0 ? '#153010' : '#D1D5DB',
              color: '#FFFFFF',
              border: 'none',
              borderRadius: '12px',
              fontSize: '15px',
              fontWeight: '700',
              cursor: online && actions.length > 0 && !syncState.isSyncing ? 'pointer' : 'not-allowed',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
            }}
          >
            <RefreshCw size={18} className={syncState.isSyncing ? 'animate-spin' : ''} />
            {syncState.isSyncing ? syncState.currentStep || 'Syncing...' : 'Sync All Pending Jobs Now'}
          </button>
        </div>

        {/* Action List */}
        <h2 style={{ fontSize: '14px', fontWeight: '800', color: '#6B7280', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '12px' }}>
          Pending Actions
        </h2>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '40px', color: '#9CA3AF' }}>Loading offline queue...</div>
        ) : actions.length === 0 ? (
          <div style={{ backgroundColor: '#FFFFFF', borderRadius: '16px', padding: '32px', textAlign: 'center', color: '#6B7280' }}>
            <CheckCircle2 size={40} style={{ color: '#153010', margin: '0 auto 12px' }} />
            <div style={{ fontSize: '16px', fontWeight: '700', color: '#1F2937', marginBottom: '4px' }}>Queue Empty</div>
            <div style={{ fontSize: '13px' }}>All offline collections have been synchronized with the server!</div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {actions.map((act) => (
              <div
                key={act.id}
                style={{
                  backgroundColor: '#FFFFFF',
                  borderRadius: '16px',
                  padding: '16px',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
                  borderLeft: `5px solid ${act.status === 'failed' ? '#EF4444' : act.status === 'syncing' ? '#2563EB' : '#F59E0B'}`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <div>
                    <h3 style={{ fontSize: '16px', fontWeight: '800', color: '#1F2937', margin: '0 0 2px' }}>
                      {act.dhalaoName || 'Dhalao Collection'}
                    </h3>
                    <p style={{ fontSize: '12px', color: '#6B7280', margin: 0 }}>
                      Completed Offline: {new Date(act.createdAt).toLocaleTimeString()}
                    </p>
                  </div>

                  <span style={{
                    backgroundColor: act.status === 'failed' ? '#FEE2E2' : act.status === 'syncing' ? '#DBEAFE' : '#FEF3C7',
                    color: act.status === 'failed' ? '#B91C1C' : act.status === 'syncing' ? '#1E40AF' : '#92400E',
                    fontSize: '11px',
                    fontWeight: '700',
                    padding: '4px 8px',
                    borderRadius: '8px',
                    textTransform: 'uppercase',
                  }}>
                    {act.status === 'failed' ? 'Failed' : act.status === 'syncing' ? 'Syncing' : 'Pending Sync'}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '16px', fontSize: '12px', color: '#4B5563', marginBottom: '12px', backgroundColor: '#F9FAFB', padding: '8px 12px', borderRadius: '8px' }}>
                  <div>📷 {act.photos?.length || 0} Photo(s)</div>
                  <div>📍 Lat: {act.latitude ? act.latitude.toFixed(4) : 'N/A'}, Lon: {act.longitude ? act.longitude.toFixed(4) : 'N/A'}</div>
                </div>

                {act.lastError && (
                  <div style={{ backgroundColor: '#FEF2F2', color: '#991B1B', padding: '8px 12px', borderRadius: '8px', fontSize: '12px', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <AlertCircle size={14} className="shrink-0" />
                    <span>{act.lastError}</span>
                  </div>
                )}

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <button
                    onClick={handleSyncAll}
                    disabled={!online || syncState.isSyncing}
                    style={{
                      flex: 1,
                      backgroundColor: '#153010',
                      color: '#FFF',
                      border: 'none',
                      borderRadius: '8px',
                      padding: '10px',
                      fontSize: '13px',
                      fontWeight: '700',
                      cursor: online && !syncState.isSyncing ? 'pointer' : 'not-allowed',
                      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px',
                    }}
                  >
                    <RefreshCw size={14} className={syncState.isSyncing ? 'animate-spin' : ''} />
                    Retry Sync
                  </button>

                  <button
                    onClick={() => handleDelete(act.id, act.assignmentId)}
                    style={{
                      backgroundColor: '#F3F4F6',
                      color: '#6B7280',
                      border: 'none',
                      borderRadius: '8px',
                      padding: '10px',
                      cursor: 'pointer',
                      display: 'flex', alignItems: 'center', justifyContent: 'center'
                    }}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
