import React, { useContext, useState } from 'react'
import { AppContext } from '../App'
import { ActiveTripBanner } from '../components/ActiveTripBanner'
import { LanguageSelector } from '../components/LanguageSelector'
import { StatusBadge, AvailabilityBadge } from '../components/StatusBadge'
import { AvailabilityToggle } from '../components/AvailabilityToggle'
import { cacheDriverProfile, cacheActiveAssignment } from '../services/LocalStorageService'
import { supabase } from '../supabase/client'
import { useNavigate } from 'react-router-dom'
import { User, Phone, Mail, LogOut, Globe, Activity } from 'lucide-react'

const InfoRow = ({ icon: Icon, label, value }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '14px 0', borderBottom: '1px solid #F3F4F6' }}>
    <div style={{ width: '38px', height: '38px', borderRadius: '10px', backgroundColor: '#F8F9FA', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: '#6B7280' }}>
      <Icon size={18} />
    </div>
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ fontSize: '11px', color: '#9CA3AF', fontWeight: '500', marginBottom: '2px' }}>{label}</div>
      <div style={{ fontSize: '15px', color: '#1F2937', fontWeight: '600', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{value || '—'}</div>
    </div>
  </div>
)

export const ProfilePage = () => {
  const { driver, activeAssignment, lang, setLang, t, setDriver } = useContext(AppContext)
  const navigate = useNavigate()
  const [logoutLoading, setLogoutLoading] = React.useState(false)
  const [logoutError,setLogoutError]=React.useState(null)

  const handleLogout = async () => {
    setLogoutLoading(true)
    try {
      const {error}=await supabase.auth.signOut()
      if(error)throw error
      cacheDriverProfile(null);cacheActiveAssignment(null)
      navigate('/login',{replace:true})
    } catch(error){setLogoutError(error.message || 'Unable to log out.');setLogoutLoading(false)}
  }

  if (!driver) return (
    <div style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <p style={{ color: '#9CA3AF' }}>{t('loading')}</p>
    </div>
  )

  const name = driver.name ?? driver.full_name ?? t('na')
  const email = driver.email ?? t('na')
  const phone = driver.phone ?? driver.phone_number ?? null
  const status = driver.status ?? 'offline'
  const availabilityMode = driver.availability_mode ?? 'available'

  return (
    <div style={{ minHeight: '100dvh', backgroundColor: '#FFFFFF', paddingBottom: '90px' }}>
      {activeAssignment && <ActiveTripBanner activeAssignment={activeAssignment} />}

      {/* Header */}
      <div style={{
        padding: '48px 24px 28px',
        paddingTop: activeAssignment ? '20px' : 'max(env(safe-area-inset-top), 48px)',
        background: 'linear-gradient(135deg, #0A1707 0%, #153010 100%)',
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '14px',
      }}>
        <div style={{ width: '88px', height: '88px', borderRadius: '50%', backgroundColor: 'rgba(255,255,255,0.25)', border: '3px solid rgba(255,255,255,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <User size={44} color="#FFFFFF" />
        </div>
        <div style={{ textAlign: 'center' }}>
          <h1 style={{ fontSize: '22px', fontWeight: '800', color: '#FFFFFF', margin: '0 0 4px', letterSpacing: '-0.3px' }}>{name}</h1>
          <p style={{ fontSize: '13px', color: 'rgba(255,255,255,0.9)', margin: '0 0 10px', fontFamily: 'monospace' }}>ID: {driver.id?.slice(0, 8).toUpperCase()}</p>
          <div style={{ display: 'flex', gap: '8px', justifyContent: 'center', flexWrap: 'wrap' }}>
            <StatusBadge status={status} t={t} />
            <AvailabilityBadge mode={availabilityMode} />
          </div>
        </div>
      </div>

      <div style={{ padding: '20px 16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>

        {/* ── Availability Card ──────────────────────── */}
        <div style={{
          backgroundColor: '#FFFFFF',
          borderRadius: '16px',
          padding: '18px',
          border: '1px solid #E5E7EB',
          boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
            <div style={{ width: '36px', height: '36px', borderRadius: '10px', backgroundColor: '#F0FDF4', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Activity size={18} color="#153010" />
            </div>
            <div>
              <p style={{ fontSize: '11px', fontWeight: '700', color: '#9CA3AF', letterSpacing: '0.08em', textTransform: 'uppercase', margin: 0 }}>
                Availability Settings
              </p>
            </div>
          </div>

          <AvailabilityToggle
            driver={driver}
            onUpdate={(updated) => {
              if (setDriver) setDriver(updated)
            }}
          />
        </div>

        {/* Driver info */}
        <div style={{ backgroundColor: '#F8F9FA', borderRadius: '16px', padding: '4px 16px' }}>
          <p style={{ fontSize: '11px', fontWeight: '700', color: '#9CA3AF', letterSpacing: '0.08em', textTransform: 'uppercase', margin: '12px 0 0' }}>{t('driverInfo')}</p>
          <InfoRow icon={Mail} label={t('email')} value={email} />
          {phone && <InfoRow icon={Phone} label={t('phone')} value={phone} />}
        </div>

        {/* Language */}
        <div style={{ backgroundColor: '#F8F9FA', borderRadius: '16px', padding: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ width: '38px', height: '38px', borderRadius: '10px', backgroundColor: '#FFFFFF', border: '1px solid #E5E7EB', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#6B7280' }}>
              <Globe size={18} />
            </div>
            <span style={{ fontSize: '15px', fontWeight: '600', color: '#1F2937' }}>{t('language')}</span>
          </div>
          <LanguageSelector lang={lang} setLang={setLang} />
        </div>

        {logoutError && <p role="alert">{logoutError}</p>}
        <button
          onClick={handleLogout}
          disabled={logoutLoading}
          style={{ width: '100%', padding: '18px', backgroundColor: '#FEE2E2', color: '#B91C1C', border: 'none', borderRadius: '14px', fontSize: '16px', fontWeight: '700', cursor: logoutLoading ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', fontFamily: 'inherit', opacity: logoutLoading ? 0.7 : 1 }}
        >
          <LogOut size={20} />
          {logoutLoading ? t('loggingOut') : t('logout')}
        </button>
      </div>
    </div>
  )
}
