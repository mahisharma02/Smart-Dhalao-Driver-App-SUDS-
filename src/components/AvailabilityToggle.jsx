import React, { useState, useCallback } from 'react'
import { CheckCircle2, WifiOff, Clock, Wifi } from 'lucide-react'
import { setDriverAvailability, handleDriverGoingOffline } from '../services/driverService'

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
    key: 'busy',
    label: 'Busy',
    emoji: '🟡',
    icon: Clock,
    description: 'No new assignments',
    activeStyle: {
      background: 'linear-gradient(135deg, #B45309 0%, #D97706 100%)',
      color: '#FFFFFF',
      boxShadow: '0 4px 14px rgba(180,83,9,0.35)',
    },
    inactiveStyle: { backgroundColor: '#F3F4F6', color: '#9CA3AF' },
    tagColor: '#92400E',
    tagBg: '#FEF3C7',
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

/**
 * AvailabilityToggle
 * A 3-segment pill that lets drivers control their availability.
 * Calls setDriverAvailability RPC; handles offline auto-reassignment.
 */
export const AvailabilityToggle = ({ driver, onUpdate }) => {
  const currentMode = driver?.availability_mode ?? 'available'
  const [loading, setLoading] = useState(false)
  const [toast, setToast] = useState(null)

  const showToast = (msg, isError = false) => {
    setToast({ msg, isError })
    setTimeout(() => setToast(null), 3500)
  }

  const handleChange = useCallback(async (newMode) => {
    if (newMode === currentMode || loading) return

    setLoading(true)

    // If going offline, also cancel pending notifications and trigger reassignment
    if (newMode === 'offline') {
      await handleDriverGoingOffline(driver.id)
    }

    const { data, error } = await setDriverAvailability(driver.id, newMode)

    setLoading(false)

    if (error) {
      showToast(`Failed to update status: ${error.message}`, true)
      return
    }

    const modeObj = MODES.find((m) => m.key === newMode)
    showToast(`${modeObj?.emoji} Status set to ${modeObj?.label}`)

    // Optimistic: propagate update to parent
    if (onUpdate) onUpdate({ ...driver, availability_mode: newMode })
  }, [driver, currentMode, loading, onUpdate])

  const activeModeObj = MODES.find((m) => m.key === currentMode) ?? MODES[0]
  const isAssigned = driver?.status === 'assigned'

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
        <div>
          <h3 style={{ fontSize: '15px', fontWeight: '800', color: '#1F2937', margin: 0, letterSpacing: '-0.2px' }}>
            Availability
          </h3>
          <p style={{ fontSize: '12px', color: '#6B7280', margin: '2px 0 0', fontWeight: '500' }}>
            {isAssigned
              ? '⚠️ Active trip — mode locked during collection'
              : activeModeObj.description}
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

      {/* 3-Segment Toggle */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: '1fr 1fr 1fr',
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
              disabled={loading || isAssigned}
              style={{
                border: 'none',
                borderRadius: '12px',
                padding: '10px 8px',
                cursor: loading || isAssigned ? 'not-allowed' : 'pointer',
                transition: 'all 0.22s cubic-bezier(0.4,0,0.2,1)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '5px',
                fontFamily: 'inherit',
                opacity: isAssigned && !isActive ? 0.45 : 1,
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
