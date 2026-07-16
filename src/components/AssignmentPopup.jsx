import React, { useState, useEffect, useCallback, useContext } from 'react'
import { useNavigate } from 'react-router-dom'
import { AppContext } from '../App'
import { acceptAssignment, rejectAssignment, expireAssignment } from '../services/AssignmentEngine'
import { formatDistance, estimateETA, calculateDistance } from '../services/DistanceCalculator'
import { AlertTriangle, MapPin, X, Check } from 'lucide-react'

const pad = (n) => String(n).padStart(2, '0')

export const AssignmentPopup = ({ assignment, onDismiss }) => {
  const { driver, t, driverLocation } = useContext(AppContext)
  const navigate = useNavigate()

  const [secondsLeft, setSecondsLeft] = useState(300)
  const [acting, setActing] = useState(false)

  const dhalao = assignment?.dhalaos ?? {}
  
  // Real-time GPS distance calculation from browser geolocation
  const dLat = driverLocation?.latitude
  const dLon = driverLocation?.longitude
  const tLat = dhalao?.latitude
  const tLon = dhalao?.longitude
  
  const liveDist = calculateDistance(dLat, dLon, tLat, tLon)
  
  // Only fall back to DB value if it's a real positive distance (not 0).
  const dbDist = assignment?.distance_km
  const dbDistValid = dbDist != null && Number(dbDist) > 0.001
  
  // Priority: live GPS → valid DB distance → null (shows "Calculating...")
  const distKm = (liveDist != null && liveDist > 0.001) 
    ? liveDist 
    : dbDistValid 
      ? Number(dbDist) 
      : null
  
  const fillLevel = dhalao.fill_level ?? 0

  useEffect(() => {
    if (!assignment) return
    console.log('[AssignmentPopup] Popup Displayed for assignment:', assignment.id)

    // Calculate remaining seconds based on assigned_at
    // Force UTC parsing by appending Z if missing, otherwise local timezone offset causes instant expiration
    const rawTime = assignment.assigned_at
    const utcTime = (rawTime && !rawTime.endsWith('Z') && !rawTime.includes('+')) ? `${rawTime}Z` : rawTime
    const assignedTime = new Date(utcTime).getTime()
    
    const expiryTime = assignedTime + 300000 // 5 minutes
    const initialSeconds = Math.max(0, Math.floor((expiryTime - Date.now()) / 1000))
    
    setSecondsLeft(initialSeconds)

    const id = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(id)
          return 0
        }
        return prev - 1
      })
    }, 1000)

    return () => clearInterval(id)
  }, [assignment?.id, assignment?.assigned_at])

  useEffect(() => {
    if (secondsLeft === 0 && !acting && assignment) {
      console.log('[AssignmentPopup] Timer hit 0, expiring assignment.')
      handleExpire()
    }
  }, [secondsLeft, acting, assignment]) // eslint-disable-line react-hooks/exhaustive-deps

  const handleAccept = useCallback(async () => {
    if (acting || !assignment) return
    console.log('[AssignmentPopup] Driver accepting assignment:', assignment.id)
    setActing(true)
    const { error } = await acceptAssignment(
      assignment.id,
      null,
      driver.id,
      assignment.dhalao_id
    )
    if (!error) {
      onDismiss()
      navigate('/active-trip')
    }
    setActing(false)
  }, [acting, assignment, driver?.id, navigate, onDismiss])

  const handleReject = useCallback(async () => {
    if (acting || !assignment) return
    console.log('[AssignmentPopup] Driver rejecting assignment:', assignment.id)
    setActing(true)
    await rejectAssignment(
      assignment.id,
      null,
      driver.id,
      assignment.dhalao_id
    )
    onDismiss()
    setActing(false)
  }, [acting, assignment, driver?.id, onDismiss])

  const handleExpire = useCallback(async () => {
    if (!assignment) return
    await expireAssignment(
      assignment.id,
      null,
      driver?.id,
      assignment.dhalao_id
    )
    onDismiss()
  }, [assignment, driver?.id, onDismiss])

  if (!assignment) return null

  const mins = Math.floor(secondsLeft / 60)
  const secs = secondsLeft % 60
  const urgency = secondsLeft <= 30

  return (
    <div className="fixed inset-0 bg-black/70 z-[9999] flex items-end backdrop-blur-sm">
      <div className="w-full max-w-[390px] mx-auto bg-card rounded-t-[24px] pb-safe-bottom overflow-hidden shadow-2xl">
        {/* Emergency header */}
        <div className="bg-danger px-5 py-4 flex items-center gap-3">
          <AlertTriangle size={28} className="text-white" />
          <div className="flex-1">
            <p className="text-red-100 text-[12px] font-bold m-0 tracking-widest uppercase">
              {t('newAssignment')}
            </p>
            <h2 className="text-white text-[20px] font-bold m-0 leading-tight mt-0.5 truncate">
              {dhalao.dhalao_name ?? '—'}
            </h2>
          </div>
          {/* Countdown */}
          <div className={`rounded-[12px] px-3 py-2 text-center min-w-[68px] ${urgency ? 'bg-red-700 border-2 border-red-300' : 'bg-white/20'}`}>
            <p className="text-white text-[22px] font-black m-0 tabular-nums tracking-wide leading-none">
              {pad(mins)}:{pad(secs)}
            </p>
            <p className={`text-[9px] font-bold m-0 tracking-wider mt-1 leading-none ${urgency ? 'text-red-200' : 'text-white/70'}`}>
              {t('timeRemaining')}
            </p>
          </div>
        </div>

        <div className="p-5">
          {/* Address */}
          <div className="flex gap-3 items-start mb-4">
            <div className="w-10 h-10 rounded-[12px] bg-red-50 flex items-center justify-center shrink-0">
              <MapPin size={20} className="text-danger" />
            </div>
            <div>
              <p className="text-[11px] text-text-muted font-bold m-0 tracking-wider uppercase mb-0.5">{t('address')}</p>
              <p className="text-[15px] text-text-main font-semibold m-0 leading-snug">
                {dhalao.address ?? '—'}
              </p>
            </div>
          </div>

          {/* Stats row */}
          <div className="grid grid-cols-3 gap-3 mb-5">
            <StatPill label={t('fillLevel')} value={`${fillLevel}%`} colorClass="text-danger" />
            <StatPill 
              label={t('distance')} 
              value={distKm !== null ? formatDistance(distKm) : 'Calculating...'} 
              colorClass={distKm !== null ? "text-primary" : "text-text-muted text-[11px] font-normal"} 
            />
            <StatPill 
              label={t('eta')} 
              value={distKm !== null ? estimateETA(distKm) : 'Calculating...'} 
              colorClass={distKm !== null ? "text-warning" : "text-text-muted text-[11px] font-normal"} 
            />
          </div>

          {/* Countdown bar */}
          <div className="bg-gray-100 rounded-full h-1.5 mb-5 overflow-hidden">
            <div 
              className={`h-full rounded-full transition-all duration-1000 ease-linear ${urgency ? 'bg-danger' : 'bg-success'}`}
              style={{ width: `${(secondsLeft / 300) * 100}%` }}
            />
          </div>

          {/* Buttons */}
          <div className="flex gap-3">
            <button
              onClick={handleReject}
              disabled={acting}
              className={`flex-1 h-[52px] bg-red-50 text-danger rounded-[16px] flex items-center justify-center gap-2 text-[16px] font-bold transition-opacity ${acting ? 'opacity-60 cursor-not-allowed' : 'active:bg-red-100'}`}
            >
              <X size={20} />
              {t('reject')}
            </button>
            <button
              onClick={handleAccept}
              disabled={acting}
              className={`flex-[2] h-[52px] bg-success text-white rounded-[16px] flex items-center justify-center gap-2 text-[16px] font-bold shadow-md transition-opacity ${acting ? 'opacity-60 cursor-not-allowed' : 'hover:bg-primary-dark active:bg-primary-dark'}`}
            >
              <Check size={20} />
              {t('accept')}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

const StatPill = ({ label, value, colorClass }) => (
  <div className="bg-surface rounded-[12px] p-2.5 text-center flex flex-col items-center justify-center">
    <p className="text-[10px] text-text-muted font-bold m-0 tracking-wider uppercase mb-1 leading-none">{label}</p>
    <p className={`text-[15px] font-bold m-0 leading-none ${colorClass}`}>{value}</p>
  </div>
)
