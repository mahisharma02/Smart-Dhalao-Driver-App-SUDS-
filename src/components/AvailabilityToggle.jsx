import React, { useState, useCallback, useRef } from 'react'
import { CheckCircle2, WifiOff, Wifi } from 'lucide-react'
import { setDriverAvailability, getDriverByAuthId } from '../services/driverService'

// Only Available and Offline are driver-selectable.
// Busy is set automatically by the system when a driver accepts an assignment.
const MODES = [
  {
    key: 'available',
    label: 'Available',
    emoji: '🟢',
    icon: Wifi,
    description: 'Receiving new assignments',
    activeStyle: {
      background: 'linear-gradient(135deg, #153010 0%, #1f4a18 100%)',
      color: '#FFFFFF',
      boxShadow: '0 4px 14px rgba(21,48,16,0.35)',
    },
    inactiveStyle: { backgroundColor: '#F3F4F6', color: '#9CA3AF' },
    tagColor: '#153010',
    tagBg: '#DCFCE7',
  },
  {
    key: 'offline',
    label: 'Offline',
    emoji: '🔴',
    icon: WifiOff,
    description: 'Off duty',
    activeStyle: {
      background: 'linear-gradient(135deg, #991B1B 0%, #B91C1C 100%)',
      color: '#FFFFFF',
      boxShadow: '0 4px 14px rgba(153,27,27,0.35)',
    },
    inactiveStyle: { backgroundColor: '#F3F4F6', color: '#9CA3AF' },
    tagColor: '#991B1B',
    tagBg: '#FEE2E2',
  },
]

// Busy state display (shown in header tag when system sets driver as busy)
const BUSY_TAG = { emoji: '🟡', label: 'Busy', tagColor: '#92400E', tagBg: '#FEF3C7' }

/**
 * AvailabilityToggle
 * A 2-segment pill (Available / Offline) for driver-controlled availability.
 * Busy is set automatically by the system — drivers cannot select it manually.
 */
export const AvailabilityToggle = ({ driver, onUpdate }) => {
  const currentMode = driver?.availability_mode ?? 'available'
  const [loading, setLoading] = useState(false)
  const inFlight = useRef(false)
  const [toast, setToast] = useState(null)

  const showToast = (msg, isError = false) => {
    setToast({ msg, isError })
    setTimeout(() => setToast(null), 3500)
  }

  const handleChange = useCallback(async (newMode) => {
    if (newMode === currentMode || inFlight.current || driver?.status === 'assigned' || currentMode === 'busy') return
    if (!navigator.onLine) { showToast('Reconnect to change availability.', true); return }
    inFlight.current = true
    setLoading(true)
    try {
      const { error } = await setDriverAvailability(driver.id, newMode)
      if (error) throw error
      const { data: refreshed, error: refreshError } = await getDriverByAuthId(driver.auth_user_id)
      if (refreshError || !refreshed) throw refreshError || new Error('Unable to refresh driver status.')
      onUpdate?.(refreshed)
      showToast(`Status: ${refreshed.availability_mode}`)
    } catch (error) {
      showToast(`Failed to update status: ${error.message}`, true)
    } finally {
      inFlight.current = false
      setLoading(false)
    }
  }, [driver, currentMode, loading, onUpdate])

  // Determine display state — busy is a system-controlled state
  const isBusy = currentMode === 'busy'
  const activeModeObj = isBusy
    ? BUSY_TAG
    : (MODES.find((m) => m.key === currentMode) ?? MODES[0])

  const isAssigned = driver?.status === 'assigned'
  const isLocked = isAssigned || isBusy

  const lockMessage = isBusy
    ? '🟡 System has set you as Busy — active assignment in progress'
    : isAssigned
      ? '⚠️ Active trip — mode locked during collection'
      : activeModeObj.description

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
        <div>
          <h3 style={{ fontSize: '15px', fontWeight: '800', color: '#1F2937', margin: 0, letterSpacing: '-0.2px' }}>
            Availability
          </h3>
          <p style={{ fontSize: '12px', color: '#6B7280', margin: '2px 0 0', fontWeight: '500' }}>
            {lockMessage}
          </p>
        </div>
        <span style={{
          backgroundColor: activeModeObj.tagBg,
          color: activeModeObj.tagColor,
          fontSize: '12px',
          fontWeight: '800',
          padding: '5px 10px',
          borderRadius: '20px',
          letterSpacing: '-0.1px',
        }}>
          {activeModeObj.emoji} {activeModeObj.label}
        </span>
      </div>

      {/* 2-Segment Toggle (Available / Offline only) */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: '1fr 1fr',
        gap: '8px',
        backgroundColor: '#F3F4F6',
        borderRadius: '16px',
        padding: '6px',
      }}>
        {MODES.map((mode) => {
          const isActive = currentMode === mode.key
          const ModeIcon = mode.icon

          return (
            <button
              key={mode.key}
              onClick={() => handleChange(mode.key)}
              disabled={loading || isLocked}
              style={{
                border: 'none',
                borderRadius: '12px',
                padding: '10px 8px',
                cursor: loading || isLocked ? 'not-allowed' : 'pointer',
                transition: 'all 0.22s cubic-bezier(0.4,0,0.2,1)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '5px',
                fontFamily: 'inherit',
                opacity: isLocked && !isActive ? 0.45 : 1,
                transform: isActive ? 'scale(1.02)' : 'scale(1)',
                ...(isActive ? mode.activeStyle : mode.inactiveStyle),
              }}
            >
              <span style={{ fontSize: '18px', lineHeight: 1 }}>{mode.emoji}</span>
              <span style={{
                fontSize: '11px',
                fontWeight: '700',
                letterSpacing: '-0.1px',
                lineHeight: 1,
                color: isActive ? '#FFFFFF' : '#9CA3AF',
              }}>
                {mode.label}
              </span>
              {isActive && loading && (
                <div style={{
                  width: '14px', height: '14px', borderRadius: '50%',
                  border: '2px solid rgba(255,255,255,0.4)',
                  borderTopColor: '#FFFFFF',
                  animation: 'spin 0.7s linear infinite',
                }} />
              )}
            </button>
          )
        })}
      </div>

      {/* Busy overlay info — shown when system-controlled busy */}
      {isBusy && (
        <div style={{
          marginTop: '10px',
          padding: '9px 12px',
          borderRadius: '10px',
          backgroundColor: '#FEF3C7',
          color: '#92400E',
          fontSize: '12px',
          fontWeight: '600',
          display: 'flex',
          alignItems: 'center',
          gap: '7px',
        }}>
          🟡 You are currently on an active collection. This will change to Available automatically once complete.
        </div>
      )}

      {/* Toast confirmation */}
      {toast && (
        <div style={{
          marginTop: '12px',
          padding: '10px 14px',
          borderRadius: '12px',
          backgroundColor: toast.isError ? '#FEF2F2' : '#F0FDF4',
          color: toast.isError ? '#991B1B' : '#153010',
          fontSize: '13px',
          fontWeight: '600',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          animation: 'fadeIn 0.2s ease',
        }}>
          {toast.isError
            ? '⚠️'
            : <CheckCircle2 size={15} style={{ color: '#153010', flexShrink: 0 }} />}
          {toast.msg}
        </div>
      )}

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }
      `}</style>
    </div>
  )
}
