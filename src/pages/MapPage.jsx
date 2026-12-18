import React, { useContext, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { MapContainer, TileLayer, Marker, Popup, useMap, Polyline } from 'react-leaflet'
import L from 'leaflet'
import { AppContext } from '../App'
import { isDemoMode } from '../demo/mode.js'
import { uploadLocation } from '../services/LocationService'
import { calculateDistance, formatDistance, estimateETA } from '../services/DistanceCalculator'
import { MapPin, RefreshCw, AlertTriangle, Navigation, Gauge } from 'lucide-react'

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

function LiveCenter({ lat, lng }) {
  const map = useMap()
  const firstRef = useRef(false)
  useEffect(() => {
    if (lat && lng && !firstRef.current) {
      firstRef.current = true
      map.setView([lat, lng], 15)
    }
  }, [lat, lng, map])
  return null
}

export const MapPage = () => {
  const { driver, activeAssignment, driverLocation, t } = useContext(AppContext)
  const navigate = useNavigate()

  const [gpsState, setGpsState] = useState('waiting')
  const [localLocation, setLocalLocation] = useState(null)
  const watchRef = useRef(null)
  const mounted = useRef(false)
  
  const dhalao = activeAssignment?.dhalaos
  const tLat = dhalao?.latitude
  const tLon = dhalao?.longitude
  const fillLevel = dhalao?.fill_level ?? 0
  const hasAssignment = !!activeAssignment

  const initGps = () => {
    if (isDemoMode) { setGpsState("granted"); setLocalLocation(driverLocation); return }
    if (watchRef.current !== null) { navigator.geolocation?.clearWatch(watchRef.current); watchRef.current = null }
    setGpsState('waiting')
    if (!navigator.geolocation) {
      setGpsState('error')
      return
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!mounted.current) return
        setGpsState('granted')
        handleNewPosition(pos)
        startContinuousTracking()
      },
      (err) => {
        if (!mounted.current) return
        if (err.code === 1) {
          setGpsState('denied')
        } else {
          setGpsState('error')
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    )
  }

  useEffect(() => { if (isDemoMode) setLocalLocation(driverLocation) }, [driverLocation])

  const startContinuousTracking = () => {
    if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current)
    watchRef.current = navigator.geolocation.watchPosition(
      (pos) => handleNewPosition(pos),
      (err) => console.error('Watch position error:', err),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
    )
  }

  const handleNewPosition = (pos) => {
    const coords = { latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy }
    setLocalLocation(coords)
    if (driver?.id) {
      uploadLocation(driver.id, coords)
    }
  }

  useEffect(() => {
    mounted.current = true
    initGps()
    return () => { mounted.current = false; if (watchRef.current !== null) navigator.geolocation?.clearWatch(watchRef.current); watchRef.current = null }
  }, [])

  const dLat = localLocation?.latitude
  const dLon = localLocation?.longitude
  const distKm = (dLat && dLon && tLat && tLon) ? calculateDistance(dLat, dLon, tLat, tLon) : null
  const center = dLat && dLon ? [dLat, dLon] : (tLat && tLon ? [tLat, tLon] : [20.5937, 78.9629])

  if (gpsState === 'denied') {
    return (
      <div className="h-[100dvh] flex flex-col items-center justify-center p-6 text-center bg-red-50">
        <AlertTriangle size={48} className="text-danger mb-4" />
        <h2 className="text-[20px] font-bold text-text-main mb-2">Location Permission Required</h2>
        <p className="text-[15px] text-text-muted mb-6">Enable Location to use navigation and track assignments.</p>
        <button onClick={initGps} className="btn-danger w-full max-w-[280px]">
          <Navigation size={20} />
          Enable Location
        </button>
      </div>
    )
  }

  if (gpsState === 'error') {
    return (
      <div className="h-[100dvh] flex flex-col items-center justify-center p-6 text-center bg-yellow-50">
        <MapPin size={48} className="text-warning mb-4" />
        <h2 className="text-[20px] font-bold text-text-main mb-2">Unable to determine your location.</h2>
        <p className="text-[15px] text-text-muted mb-6">Please check your GPS signal and try again.</p>
        <button onClick={initGps} className="btn-primary bg-warning hover:bg-yellow-600 active:bg-yellow-700 w-full max-w-[280px]">
          <RefreshCw size={20} />
          Refresh Location
        </button>
      </div>
    )
  }

  return (
    <div className="h-[100dvh] flex flex-col bg-surface relative overflow-hidden">
      {/* Header overlay for non-assignment or general map view */}
      {!hasAssignment && (
        <div className="absolute top-0 left-0 right-0 z-[1000] p-4 pt-safe-top pt-10">
          <div className="bg-white/95 rounded-[16px] p-4 shadow-sm backdrop-blur-md flex justify-between items-center">
            <div>
              <h1 className="text-[20px] font-bold text-text-main leading-none m-0">{t('mapTitle')}</h1>
              {gpsState === 'waiting' ? (
                <p className="text-[12px] font-medium text-warning mt-1 m-0">Waiting for GPS...</p>
              ) : (dLat && dLon && (
                <p className="text-[12px] font-medium text-text-muted mt-1 m-0">{dLat.toFixed(5)}, {dLon.toFixed(5)}</p>
              ))}
            </div>
            <div className="w-10 h-10 rounded-full bg-accent flex items-center justify-center">
              <MapPin size={20} className="text-primary" />
            </div>
          </div>
        </div>
      )}

      {/* Map Area */}
      <div className={`w-full ${hasAssignment ? 'h-[70vh]' : 'flex-1 pb-[64px]'}`}>
        <MapContainer center={center} zoom={14} className="h-full w-full" zoomControl={false}>
          <TileLayer attribution='&copy; OSM' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          {dLat && dLon && (
            <>
              <Marker position={[dLat, dLon]} icon={driverIcon}><Popup>{t('yourLocation')}</Popup></Marker>
              <LiveCenter lat={dLat} lng={dLon} />
              {hasAssignment && tLat && tLon && (
                <Polyline positions={[[dLat, dLon], [tLat, tLon]]} color="#3B82F6" weight={4} opacity={0.7} dashArray="10, 10" />
              )}
            </>
          )}
          {hasAssignment && tLat && tLon && (
            <Marker position={[tLat, tLon]} icon={dhalaoIcon}>
              <Popup>{dhalao?.dhalao_name}</Popup>
            </Marker>
          )}
        </MapContainer>
      </div>

      {/* 30% Bottom Sheet for Active Assignment */}
      {hasAssignment && (
        <div className="h-[30vh] bg-card rounded-t-[24px] p-5 pb-safe-bottom shadow-[0_-4px_24px_rgba(0,0,0,0.06)] z-[1010] -mt-6 flex flex-col justify-between relative">
          <div>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-[12px] bg-red-50 flex items-center justify-center shrink-0">
                <MapPin size={20} className="text-danger" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[16px] font-bold text-text-main m-0 truncate">{dhalao?.dhalao_name ?? '—'}</p>
                <p className="text-[13px] text-text-muted mt-0.5 truncate">{dhalao?.address ?? '—'}</p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 mb-4">
              <div className="bg-surface rounded-[12px] p-2.5 text-center flex flex-col items-center justify-center">
                <Gauge size={16} className="text-text-muted opacity-70 mb-1" />
                <p className="text-[10px] text-text-muted font-bold uppercase tracking-wider mb-0.5 leading-none">{t('fillLevel')}</p>
                <p className="text-[14px] font-bold text-danger m-0 leading-none">{fillLevel}%</p>
              </div>
              <div className="bg-surface rounded-[12px] p-2.5 text-center flex flex-col items-center justify-center">
                <MapPin size={16} className="text-text-muted opacity-70 mb-1" />
                <p className="text-[10px] text-text-muted font-bold uppercase tracking-wider mb-0.5 leading-none">{t('distance')}</p>
                <p className="text-[14px] font-bold text-primary m-0 leading-none">{formatDistance(distKm)}</p>
              </div>
              <div className="bg-surface rounded-[12px] p-2.5 text-center flex flex-col items-center justify-center">
                <Navigation size={16} className="text-text-muted opacity-70 mb-1" />
                <p className="text-[10px] text-text-muted font-bold uppercase tracking-wider mb-0.5 leading-none">{t('eta')}</p>
                <p className="text-[14px] font-bold text-warning m-0 leading-none">{estimateETA(distKm) ?? '—'}</p>
              </div>
            </div>
          </div>

          <button onClick={() => navigate('/active-trip')} className="btn-primary w-full h-14 rounded-[16px] text-[16px] shadow-sm">
            {t('goToTrip', 'View Trip')}
          </button>
        </div>
      )}
    </div>
  )
}
