import React, { useContext, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AppContext } from '../App'
import { StatusBadge, AvailabilityBadge } from '../components/StatusBadge'
import { LanguageSelector } from '../components/LanguageSelector'
import { Bell, Navigation, MapPin, Layers, WifiOff } from 'lucide-react'
import { getGreetingKey } from '../utils/formatters'
import { formatDistance } from '../services/DistanceCalculator'
import { cacheActiveAssignment, cacheDriverProfile } from '../services/LocalStorageService'
import { getAllOfflineActions } from '../services/OfflineService'
import { isOnline } from '../services/NetworkMonitor'

export const HomePage = () => {
  const { driver, activeAssignment, activeNotification, lang, setLang, t } = useContext(AppContext)
  const navigate = useNavigate()
  const [offlineCount, setOfflineCount] = useState(0)

  useEffect(() => {
    if (activeAssignment) cacheActiveAssignment(activeAssignment)
    if (driver) cacheDriverProfile(driver)

    const checkQueue = async () => {
      const actions = await getAllOfflineActions()
      setOfflineCount(actions.length)
    }
    checkQueue()
    const interval = setInterval(checkQueue, 3000)
    return () => clearInterval(interval)
  }, [activeAssignment, driver])

  const firstName = driver?.name?.split(' ')[0] ?? driver?.full_name?.split(' ')[0] ?? 'Driver'
  const status = driver?.status ?? 'offline'
  const availabilityMode = driver?.availability_mode ?? 'available'
  const lastSync = new Date().toLocaleTimeString(lang === 'hi' ? 'hi-IN' : 'en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })

  return (
    <div className="pb-[90px] min-h-[100dvh] bg-surface flex flex-col">
      {/* Header Area */}
      <div className="px-6 pt-safe-top pt-12 pb-6 bg-white border-b border-gray-100">
        <div className="flex justify-between items-start mb-4">
          <div>
            <p className="text-[15px] font-medium text-text-muted mb-1">{t(getGreetingKey())},</p>
            <h1 className="text-[32px] font-black text-text-main tracking-tight leading-none mb-3">{firstName} 👋</h1>
            {/* Status + Availability badge row */}
            <div className="flex items-center gap-2 flex-wrap">
              <StatusBadge status={status} t={t} />
              <AvailabilityBadge mode={availabilityMode} />
              {!isOnline() && (
                <span className="bg-red-100 text-red-700 text-[11px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                  <WifiOff size={10} /> Offline
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-col items-end gap-2">
            <LanguageSelector lang={lang} setLang={setLang} />
            <span className="text-[11px] font-medium text-text-muted mt-2">{t('lastSync')} {lastSync}</span>
          </div>
        </div>

        {/* Availability shortcut — if busy/offline, show a prompt */}
        {(availabilityMode === 'busy' || availabilityMode === 'offline') && !activeAssignment && (
          <div
            onClick={() => navigate('/profile')}
            className="mt-2 rounded-[14px] p-3 flex items-center justify-between cursor-pointer border"
            style={{
              backgroundColor: availabilityMode === 'busy' ? '#FFFBEB' : '#FEF2F2',
              borderColor: availabilityMode === 'busy' ? '#FDE68A' : '#FECACA',
            }}
          >
            <p className="text-[13px] font-semibold m-0" style={{ color: availabilityMode === 'busy' ? '#92400E' : '#991B1B' }}>
              {availabilityMode === 'busy'
                ? '🟡 You are set to Busy — tap to change availability'
                : '🔴 You are Offline — tap to go Available'}
            </p>
            <span className="text-[12px] font-bold" style={{ color: availabilityMode === 'busy' ? '#D97706' : '#DC2626' }}>
              Change →
            </span>
          </div>
        )}

        {/* Offline Queue Quick Banner */}
        {offlineCount > 0 && (
          <div
            onClick={() => navigate('/offline-queue')}
            className="mt-3 bg-amber-50 border border-amber-200 rounded-[14px] p-3 flex items-center justify-between cursor-pointer shadow-sm"
          >
            <div className="flex items-center gap-2 text-amber-900 font-bold text-[13px]">
              <Layers size={16} className="text-amber-600" />
              <span>{offlineCount} Collection(s) Pending Offline Sync</span>
            </div>
            <span className="bg-amber-500 text-white font-extrabold text-[11px] px-2 py-1 rounded-lg">
              View Queue
            </span>
          </div>
        )}
      </div>

      {/* Main Content Area */}
      <div className="flex-1 px-6 py-6 flex flex-col justify-center">
        {activeNotification ? (
          <div className="bg-danger text-white rounded-[24px] p-6 shadow-xl relative overflow-hidden">
            <div className="absolute -right-8 -top-8 w-40 h-40 bg-white/10 rounded-full blur-2xl pointer-events-none" />
            <div className="flex items-center gap-2 mb-6">
              <div className="w-2.5 h-2.5 rounded-full bg-white animate-pulse" />
              <p className="text-[14px] font-black uppercase tracking-wider opacity-90 m-0">{t('newAssignment')}</p>
            </div>
            <div className="flex items-start gap-4 relative z-10 mb-6">
              <MapPin size={28} className="text-white shrink-0 mt-1 opacity-90" />
              <div className="flex-1 min-w-0">
                <p className="text-[24px] font-black m-0 leading-tight mb-1">
                  {activeNotification.assignments?.dhalaos?.dhalao_name ?? '—'}
                </p>
                <p className="text-[15px] opacity-80 leading-snug">
                  {activeNotification.assignments?.dhalaos?.address ?? ''}
                </p>
              </div>
            </div>
            <div className="flex gap-3 mt-4 relative z-10">
              <button
                onClick={() => {}}
                className="w-full bg-white text-danger flex items-center justify-center gap-2 font-black text-[16px] py-4 rounded-xl shadow-md"
              >
                View Pending Assignment
              </button>
            </div>
          </div>
        ) : activeAssignment ? (
          <div
            onClick={() => navigate('/active-trip')}
            className="bg-primary text-white rounded-[24px] p-6 shadow-md relative overflow-hidden cursor-pointer"
          >
            <div className="absolute -right-8 -top-8 w-40 h-40 bg-white/10 rounded-full blur-2xl pointer-events-none" />
            <div className="flex items-center gap-2 mb-6">
              <div className="w-2.5 h-2.5 rounded-full bg-white animate-pulse" />
              <p className="text-[14px] font-black uppercase tracking-wider opacity-90 m-0">{t('currentAssignment')}</p>
            </div>
            <div className="flex items-start gap-4 relative z-10 mb-8">
              <MapPin size={28} className="text-white shrink-0 mt-1 opacity-90" />
              <div className="flex-1 min-w-0">
                <p className="text-[24px] font-black m-0 leading-tight mb-1">
                  {activeAssignment.dhalaos?.dhalao_name ?? '—'}
                </p>
                <p className="text-[15px] opacity-80 leading-snug">
                  {activeAssignment.dhalaos?.address ?? ''}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-between bg-white/10 rounded-xl p-4 mb-6">
              <div className="text-center flex-1 border-r border-white/20">
                <p className="text-[11px] font-bold uppercase opacity-70 mb-1">{lang === 'hi' ? 'दूरी' : 'Distance'}</p>
                <p className="text-[18px] font-bold">{formatDistance(activeAssignment.distance_km)}</p>
              </div>
              <div className="text-center flex-1">
                <p className="text-[11px] font-bold uppercase opacity-70 mb-1">{lang === 'hi' ? 'भराव' : 'Fill Level'}</p>
                <p className="text-[18px] font-bold text-red-200">{activeAssignment.dhalaos?.fill_level ?? 0}%</p>
              </div>
            </div>
            <button className="w-full bg-white text-primary flex items-center justify-center gap-2 font-black text-[16px] py-4 rounded-xl transition-transform active:scale-[0.98]">
              <Navigation size={20} />
              {t('goToTrip')}
            </button>
          </div>
        ) : (
          <div className="bg-white rounded-[24px] p-8 border border-border shadow-sm flex flex-col items-center justify-center text-center gap-5 my-auto">
            <div className="w-20 h-20 rounded-full bg-accent flex items-center justify-center mb-2">
              <Bell size={36} className="text-primary opacity-80" />
            </div>
            <p className="text-[22px] font-black text-text-main m-0 leading-tight">{t('waitingForAssignment')}</p>
            <p className="text-[15px] text-text-muted m-0 leading-relaxed max-w-[260px]">
              {lang === 'hi'
                ? 'जब किसी धलाव को खाली करने की आवश्यकता होगी तो आपको सूचित किया जाएगा।'
                : 'You will receive a notification as soon as a nearby Dhalao requires collection.'}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
