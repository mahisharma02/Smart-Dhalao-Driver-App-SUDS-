import React, { useContext } from 'react'
import { useNavigate } from 'react-router-dom'
import { AppContext } from '../App'
import { Navigation, ChevronRight } from 'lucide-react'

/**
 * Compact sticky banner shown at the top of Home/History/Profile
 * when the driver has an active trip. Tapping navigates to /active-trip.
 */
export const ActiveTripBanner = ({ activeAssignment }) => {
  const { t } = useContext(AppContext)
  const navigate = useNavigate()

  if (!activeAssignment) return null

  const dhalao = activeAssignment.dhalaos ?? {}
  const name = dhalao.dhalao_name ?? '—'

  return (
    <div
      onClick={() => navigate('/active-trip')}
      style={{
        position: 'sticky', top: 0, zIndex: 100,
        backgroundColor: '#2563EB',
        padding: '10px 16px',
        display: 'flex', alignItems: 'center', gap: '10px',
        cursor: 'pointer',
        userSelect: 'none',
      }}
    >
      <div style={{ width: '32px', height: '32px', borderRadius: '10px', backgroundColor: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Navigation size={16} color="#FFFFFF" />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ color: 'rgba(255,255,255,0.8)', fontSize: '10px', fontWeight: '600', margin: 0, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
          {t('activeTrip')}
        </p>
        <p style={{ color: '#FFFFFF', fontSize: '14px', fontWeight: '700', margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {name}
        </p>
      </div>
      <ChevronRight size={18} color="rgba(255,255,255,0.7)" />
    </div>
  )
}
