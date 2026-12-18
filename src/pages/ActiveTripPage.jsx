import React, { useContext, useEffect, useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet'
import L from 'leaflet'
import { isDemoMode } from '../demo/mode.js'
import { supabase } from '../supabase/client'
import { AppContext } from '../App'
import { LoadingSpinner } from '../components/LoadingSpinner'
import { logNavigationStarted, markArrived } from '../services/AssignmentEngine'
import { queueOfflineCompletion } from '../services/OfflineService'
import { compressImage, uploadProofToStorage } from '../services/StorageService'
import { submitCollectionProof, simulateCollectionCompleted } from '../services/AssignmentEngine'
import { calculateDistance, formatDistance, estimateETA } from '../services/DistanceCalculator'
import { isOnline } from '../services/NetworkMonitor'
import { Navigation, MapPin, ArrowLeft, CheckCircle2, Gauge, Camera, Image as ImageIcon, AlertCircle, WifiOff } from 'lucide-react'

// ── Leaflet custom icons ──────────────────────────────────────
const driverIcon = L.divIcon({
  html: `<div class="w-5 h-5 rounded-full bg-primary border-[3px] border-white shadow-[0_2px_8px_rgba(37,99,235,0.5)]"></div>`,
  className: '',
  iconAnchor: [10, 10],
})

const dhalaoIcon = L.divIcon({
  html: `<div class="w-7 h-7 rounded-full bg-danger border-[3px] border-white shadow-[0_2px_8px_rgba(239,68,68,0.5)] flex items-center justify-center text-[12px]">🗑</div>`,
  className: '',
  iconAnchor: [14, 14],
})

function RecenterMap({ lat, lng }) {
  const map = useMap()
  useEffect(() => {
    if (lat && lng) map.setView([lat, lng], map.getZoom(), { animate: true })
  }, [lat, lng, map])
  return null
}

export const ActiveTripPage = () => {
  const { driver, activeAssignment, tripCompleted, clearTripCompleted, driverLocation, t } = useContext(AppContext)
  const navigate = useNavigate()
  
  const [isUploading, setIsUploading] = useState(false)
  const [uploadError, setUploadError] = useState(null)
  const [validationError, setValidationError] = useState(null)
  const [navStarted, setNavStarted] = useState(false)
  const [arrivedOffline, setArrivedOffline] = useState(false)
  const [localProof, setLocalProof] = useState(null)
  const [completedOnline, setCompletedOnline] = useState(false)
  const [completedOffline, setCompletedOffline] = useState(false)

  const fileInputRef = useRef(null)
  const navLoggedRef = useRef(false)

  const dhalao = activeAssignment?.dhalaos ?? {}
  const proofs = (activeAssignment?.collection_proofs ?? []).filter(p => p.verification_status !== 'rejected')
  if (localProof && !proofs.some(p => p.id === localProof.id)) proofs.push(localProof)
  const hasUploadedProof = proofs.length > 0 && proofs[0].verification_status !== 'rejected'
  
  const dLat = driverLocation?.latitude
  const dLon = driverLocation?.longitude
  const tLat = dhalao.latitude
  const tLon = dhalao.longitude

  const distKm = calculateDistance(dLat, dLon, tLat, tLon)
  const fillLevel = dhalao.fill_level ?? 0

  // ── Redirect logic ──────────────────────────────────────────
  useEffect(() => {
    if (!activeAssignment && !tripCompleted && !completedOffline && !completedOnline) {
      navigate('/home', { replace: true })
    }
  }, [activeAssignment, tripCompleted, completedOffline, completedOnline, navigate])

  useEffect(() => {
    if (!tripCompleted && !completedOnline) return
    const timer = setTimeout(() => {
      clearTripCompleted()
      navigate('/home', { replace: true })
    }, 5000)
    return () => clearTimeout(timer)
  }, [tripCompleted, completedOnline, clearTripCompleted, navigate])

  // ── Actions ────────────────────────────────────────────────
  const handleOpenNavigation = () => {
    if (!navLoggedRef.current) {
      navLoggedRef.current = true
      if (isOnline()) {
        logNavigationStarted(activeAssignment?.id, driver?.id, dhalao.id)
      }
      setNavStarted(true)
    }
    if (isDemoMode) { supabase.travel(); return }
    const url = `https://maps.google.com/maps?daddr=${tLat},${tLon}`
    window.open(url, '_blank')
  }

  const handleArrived = async () => {
    if (distKm == null || distKm > 0.05) {
      setValidationError(t(distKm == null ? 'gpsUnavailable' : 'notAtDhalao'))
      setTimeout(() => setValidationError(null), 4000)
      return
    }
    if (isOnline()) {
      const { error } = await markArrived(activeAssignment.id, driver.id, dhalao.id)
      if (error) setValidationError(error.message || t('error'))
    } else {
      setArrivedOffline(true)
    }
  }

  const handleFileSelect = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (distKm == null || distKm > 0.05) {
      setValidationError(t(distKm == null ? 'gpsUnavailable' : 'notAtDhalao'))
      setTimeout(() => setValidationError(null), 4000)
      return
    }

    setIsUploading(true)
    setUploadError(null)

    try {
      const compressedFile = await compressImage(file)
      
      const proofData = {
        assignmentId: activeAssignment.id,
        driverId: driver.id,
        dhalaoId: dhalao.id,
        dhalaoName: dhalao.dhalao_name,
        latitude: dLat || 0,
        longitude: dLon || 0,
        distanceKm: distKm || 0,
        fillLevelBefore: fillLevel,
        notificationId: activeAssignment.notification_id || null,
        afterPhotoBlob: compressedFile
      }

      if (isOnline()) {
        const publicUrl = await uploadProofToStorage(activeAssignment.id, compressedFile)
        const { data, error } = await submitCollectionProof({
          assignmentId: activeAssignment.id,
          driverId: driver.id,
          dhalaoId: dhalao.id,
          photoUrl: publicUrl,
          latitude: dLat,
          longitude: dLon,
          distanceFromDhalao: distKm
        })
        if (error) throw error
        setLocalProof(data)
      } else {
        // 🔴 Queue Offline Completion
        await queueOfflineCompletion(proofData)
        setCompletedOffline(true)
      }
    } catch (err) {
      console.error(err)
      setUploadError(err?.message || t('uploadFailed', 'Failed to save photo. Please try again.'))
    } finally {
      e.target.value = ''
      setIsUploading(false)
    }
  }

  const handleSimulateSensor = async () => {
    if (!proofs[0]?.id) { setValidationError('Upload collection proof first.'); return }
    setIsUploading(true)
    setValidationError(null)

    try {
    if (isOnline()) {
      const { error } = await simulateCollectionCompleted({
        assignmentId: activeAssignment.id,
        dhalaoId: dhalao.id,
        driverId: driver.id,
        distanceKm: distKm,
        fillLevelBefore: fillLevel,
        proofId: proofs[0]?.id,
        dhalaoName: dhalao.dhalao_name,
        notificationId: activeAssignment.notification_id || null
      })
      setIsUploading(false)
      if (error) {
        setValidationError(error.message || t('error'))
      } else setCompletedOnline(true)
    } else {
      // 🔴 Complete Collection Offline
      await queueOfflineCompletion({
        assignmentId: activeAssignment.id,
        driverId: driver.id,
        dhalaoId: dhalao.id,
        dhalaoName: dhalao.dhalao_name,
        latitude: dLat || 0,
        longitude: dLon || 0,
        distanceKm: distKm || 0,
        fillLevelBefore: fillLevel,
        notificationId: activeAssignment.notification_id || null,
        proofId: proofs[0]?.id
      })
      setIsUploading(false)
      setCompletedOffline(true)
    }
    } catch (error) {
      setValidationError(error.message || t('error'))
    } finally { setIsUploading(false) }
  }

  // ── SCREENS ────────────────────────────────────────────────
  
  if (completedOffline) {
    return (
      <div className="h-[100dvh] bg-card flex flex-col items-center justify-center p-8 text-center">
        <div className="w-24 h-24 rounded-full bg-amber-100 flex items-center justify-center mb-6">
          <WifiOff size={52} className="text-amber-600 animate-pulse" />
        </div>
        <h1 className="text-[26px] font-extrabold text-text-main tracking-tight mb-2">🎉 Collection Saved Offline</h1>
        <p className="text-[15px] text-text-muted mb-6 leading-relaxed max-w-[320px]">
          Your collection completed proof has been saved securely on this device. It will automatically synchronize when internet returns!
        </p>
        
        <div className="bg-surface rounded-[16px] border border-border p-5 w-full max-w-[320px] flex flex-col gap-3 mb-8">
          <div className="flex justify-between items-center">
            <span className="text-[14px] text-text-muted font-medium">Status</span>
            <span className="text-[14px] text-amber-600 font-bold">Pending Sync ⏳</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-[14px] text-text-muted font-medium">Dhalao</span>
            <span className="text-[14px] text-text-main font-semibold truncate max-w-[160px]">{dhalao?.dhalao_name}</span>
          </div>
        </div>

        <button
          onClick={() => navigate('/home', { replace: true })}
          className="btn-primary bg-primary hover:bg-primary-dark w-full max-w-[320px] h-14 rounded-[16px] text-[16px] uppercase tracking-wide font-bold"
        >
          Return To Home
        </button>
      </div>
    )
  }

  if (tripCompleted || completedOnline) {
    return (
      <div className="h-[100dvh] bg-card flex flex-col items-center justify-center p-8 text-center">
        <div className="w-24 h-24 rounded-full bg-accent flex items-center justify-center mb-6">
          <CheckCircle2 size={56} className="text-success" />
        </div>
        <h1 className="text-[28px] font-bold text-text-main tracking-tight mb-2">🎉 {t('tripCompleted')}</h1>
        <p className="text-[15px] text-text-muted mb-8">{t('sensorConfirmed')}</p>
        
        <div className="bg-surface rounded-[16px] border border-border p-5 w-full max-w-[300px] flex flex-col gap-3">
          <div className="flex justify-between items-center">
            <span className="text-[14px] text-text-muted font-medium">{t('fillLevel')}</span>
            <span className="text-[16px] text-success font-bold">0%</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-[14px] text-text-muted font-medium">{t('status', 'Status')}</span>
            <span className="text-[14px] text-text-main font-semibold">{t('available')}</span>
          </div>
        </div>

        <p className="text-[13px] text-text-muted mt-6 animate-pulse">{t('returnHome')}</p>
      </div>
    )
  }

  if (hasUploadedProof) {
    const proofUrl = proofs[0].photo_url
    return (
      <div className="h-[100dvh] bg-card flex flex-col items-center justify-center p-8">
        <div className="w-20 h-20 rounded-full bg-accent flex items-center justify-center mb-5">
          <CheckCircle2 size={46} className="text-success" />
        </div>
        <h1 className="text-[24px] font-bold text-text-main text-center mb-5">{t('photoUploaded')}</h1>
        
        {proofUrl && (
          <div className="rounded-[16px] overflow-hidden border-4 border-surface w-44 h-44 shadow-sm mb-5">
            <img src={proofUrl} alt="Proof" className="w-full h-full object-cover" />
          </div>
        )}

        <div className="bg-surface border border-border rounded-[16px] p-5 w-full max-w-[320px] flex flex-col gap-3 mb-6">
          <div className="flex justify-between items-center">
            <span className="text-[13px] text-text-muted font-medium">{t('fillLevel')}</span>
            <span className="text-[15px] text-danger font-bold">{fillLevel}%</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-[13px] text-text-muted font-medium">{t('currentAssignment', 'Assignment')}</span>
            <span className="text-[14px] text-text-main font-semibold truncate max-w-[150px] text-right">{dhalao?.dhalao_name}</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-[13px] text-text-muted font-medium">{t('driverName', 'Driver Name')}</span>
            <span className="text-[14px] text-text-main font-semibold truncate max-w-[150px] text-right">{driver?.name ?? driver?.full_name}</span>
          </div>
        </div>

        {validationError && (
          <div className="bg-red-50 p-4 rounded-xl text-red-700 flex gap-2 items-center w-full max-w-[320px] mb-6">
            <AlertCircle size={20} className="shrink-0" />
            <span className="text-[14px] font-semibold">{validationError}</span>
          </div>
        )}
        
        <button
          onClick={handleSimulateSensor}
          disabled={isUploading}
          className="btn-primary bg-success hover:bg-primary-dark active:bg-primary-dark w-full max-w-[320px] h-14 shadow-md rounded-[16px] text-[16px] uppercase tracking-wide"
        >
          {isUploading ? <LoadingSpinner size={24} color="#FFF" /> : <CheckCircle2 size={24} />}
          {isUploading ? t('loading') : t('collectionCompletedAction', 'COLLECTION COMPLETED')}
        </button>
      </div>
    )
  }

  if (activeAssignment?.status === 'arrived' || arrivedOffline) {
    return (
      <div className="h-[100dvh] bg-card flex flex-col p-6 pt-safe-top pt-12">
        <button onClick={() => navigate('/home')} className="w-10 h-10 rounded-xl bg-surface flex items-center justify-center mb-6 text-text-main">
          <ArrowLeft size={20} />
        </button>
        
        <h1 className="text-[28px] font-bold text-text-main mb-2 tracking-tight">{t('collectionVerification')}</h1>
        <p className="text-[15px] text-text-muted leading-relaxed mb-8">{t('uploadProofInstruction')}</p>

        {validationError && (
          <div className="bg-red-50 p-4 rounded-xl text-red-700 flex gap-2 items-center mb-5">
            <AlertCircle size={20} className="shrink-0" />
            <span className="text-[14px] font-semibold">{validationError}</span>
          </div>
        )}
        
        {uploadError && (
          <div className="bg-red-50 p-4 rounded-xl text-red-700 flex gap-2 items-center mb-5">
            <AlertCircle size={20} className="shrink-0" />
            <span className="text-[14px] font-semibold">{uploadError}</span>
          </div>
        )}

        <input
          type="file"
          accept="image/*"
          capture="environment"
          ref={fileInputRef}
          className="hidden"
          onChange={handleFileSelect}
        />

        <div className="flex flex-col gap-4 mt-auto mb-safe-bottom mb-6">
          {isDemoMode && <button disabled={isUploading} className="btn-secondary w-full h-12 rounded-xl" onClick={async () => {
            const canvas = document.createElement('canvas')
            canvas.width = 640; canvas.height = 400
            const ctx = canvas.getContext('2d')
            ctx.fillStyle = '#e8efe7'; ctx.fillRect(0,0,640,400)
            ctx.fillStyle = '#153010'; ctx.font = 'bold 28px sans-serif'; ctx.fillText('DEMO COLLECTION PROOF', 60,180)
            ctx.font = '20px sans-serif'; ctx.fillText('Synthetic sample – no real collection', 60,220)
            const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/jpeg'))
            if (blob) handleFileSelect({target:{files:[new File([blob],'sample-proof.jpg',{type:'image/jpeg'})],value:''}})
          }}>Use sample proof photo</button>}
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            className="btn-primary w-full h-14 rounded-[16px] text-[16px] shadow-md"
          >
            {isUploading ? <LoadingSpinner size={24} color="#FFF" /> : <Camera size={24} />}
            {isUploading ? t('uploading') : t('openCamera')}
          </button>

          <button
            onClick={() => {
              if (fileInputRef.current) {
                fileInputRef.current.removeAttribute('capture')
                fileInputRef.current.click()
                fileInputRef.current.setAttribute('capture', 'environment')
              }
            }}
            disabled={isUploading}
            className="btn-secondary w-full h-14 rounded-[16px] text-[16px]"
          >
            <ImageIcon size={24} className="text-text-muted" />
            {t('chooseGallery')}
          </button>


        </div>
      </div>
    )
  }

  // ── MAP VIEW (En route) ───────────────────────────────────
  if (!activeAssignment) {
    return (
      <div className="h-[100dvh] flex items-center justify-center">
        <LoadingSpinner message={t('loading')} />
      </div>
    )
  }

  const defaultLat = tLat ?? 20.5937
  const defaultLon = tLon ?? 78.9629
  const isNear = distKm != null && distKm <= 0.05

  return (
    <div className="h-[100dvh] flex flex-col bg-card relative">
      <div className="absolute top-0 left-0 right-0 z-[1000] p-3 pt-safe-top pt-3 flex items-center gap-3">
        <button
          onClick={() => navigate('/home')}
          className="w-10 h-10 rounded-[12px] bg-white/95 shadow-sm flex items-center justify-center text-text-main"
        >
          <ArrowLeft size={20} />
        </button>
        <div className="flex-1 bg-white/95 rounded-[14px] py-2 px-3.5 shadow-sm">
          <p className="text-[11px] text-text-muted font-bold m-0 uppercase tracking-wide">{t('activeTrip')}</p>
          <p className="text-[15px] font-bold text-text-main m-0 truncate">{dhalao.dhalao_name ?? '—'}</p>
        </div>
      </div>

      <div className="h-[70vh] w-full">
        <MapContainer center={[defaultLat, defaultLon]} zoom={15} className="h-full w-full" zoomControl={false}>
          <TileLayer attribution='&copy; OSM' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          {dLat && dLon && (
            <>
              <Marker position={[dLat, dLon]} icon={driverIcon}><Popup>{t('yourLocation')}</Popup></Marker>
              <RecenterMap lat={dLat} lng={dLon} />
            </>
          )}
          {tLat && tLon && (
            <Marker position={[tLat, tLon]} icon={dhalaoIcon}><Popup>{dhalao.dhalao_name}</Popup></Marker>
          )}
        </MapContainer>
      </div>

      {validationError && (
        <div className="absolute bottom-[32vh] left-5 right-5 bg-red-50 p-3 rounded-xl text-red-700 z-[1000] flex gap-2 items-center shadow-sm">
          <AlertCircle size={18} className="shrink-0" />
          <span className="text-[13px] font-semibold">{validationError}</span>
        </div>
      )}

      <div className="h-[30vh] bg-card rounded-t-[24px] p-5 pb-safe-bottom shadow-[0_-4px_24px_rgba(0,0,0,0.06)] z-[1010] -mt-6 flex flex-col justify-between relative">
        <div>
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-[12px] bg-red-50 flex items-center justify-center shrink-0">
              <MapPin size={20} className="text-danger" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[16px] font-bold text-text-main m-0 truncate">{dhalao.dhalao_name ?? '—'}</p>
              <p className="text-[13px] text-text-muted mt-0.5 truncate">{dhalao.address ?? '—'}</p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 mb-4">
            <TripStat icon={<Gauge size={16} />} label={t('fillLevel')} value={`${fillLevel}%`} colorClass="text-danger" />
            <TripStat 
              icon={<MapPin size={16} />} 
              label={t('distance')} 
              value={distKm !== null ? formatDistance(distKm) : 'Calculating...'} 
              colorClass={distKm !== null ? "text-primary" : "text-text-muted text-[11px] font-normal"} 
            />
            <TripStat 
              icon={<Navigation size={16} />} 
              label={t('eta')} 
              value={distKm !== null ? estimateETA(distKm) : 'Calculating...'} 
              colorClass={distKm !== null ? "text-warning" : "text-text-muted text-[11px] font-normal"} 
            />
          </div>
        </div>

        <div>
          {(navStarted || isNear) ? (
            <button onClick={handleArrived} className="btn-primary bg-success hover:bg-primary-dark active:bg-primary-dark w-full h-14 rounded-[16px] text-[16px] shadow-sm">
              <CheckCircle2 size={20} />
              {t('arrivedAtDhalao')}
            </button>
          ) : (
            <button onClick={handleOpenNavigation} className="btn-primary w-full h-14 rounded-[16px] text-[16px] shadow-sm">
              <Navigation size={20} />
              {isDemoMode ? 'Simulate navigation' : t('openNavigation')}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

const TripStat = ({ icon, label, value, colorClass }) => (
  <div className="bg-surface rounded-[12px] p-2.5 text-center flex flex-col items-center justify-center">
    <div className="text-text-muted opacity-70 mb-1">{icon}</div>
    <p className="text-[10px] text-text-muted font-bold uppercase tracking-wider mb-0.5 leading-none">{label}</p>
    <p className={`text-[14px] font-bold m-0 leading-none ${colorClass}`}>{value}</p>
  </div>
)
