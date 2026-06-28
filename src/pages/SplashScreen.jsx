import React, { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

export const SplashScreen = () => {
  const { session, loading } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    if (loading) return
    const timer = setTimeout(() => { navigate(session ? '/home' : '/login', { replace: true }) }, 2000)
    return () => clearTimeout(timer)
  }, [session, loading, navigate])

  return (
    <div style={{ height: '100dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', gap: '20px', userSelect: 'none' }}>
      <div style={{ width: '96px', height: '96px', borderRadius: '28px', backgroundColor: '#22C55E', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 8px 32px rgba(34,197,94,0.3)' }}>
        <svg width="52" height="52" viewBox="0 0 52 52" fill="none">
          <rect x="4" y="18" width="28" height="22" rx="3" fill="white" />
          <path d="M32 24 L46 24 L46 40 L32 40 Z" fill="white" opacity="0.8" />
          <path d="M32 24 L44 24 L44 32 L32 32 Z" fill="#15803D" />
          <circle cx="14" cy="41" r="4" fill="#1F2937" /><circle cx="38" cy="41" r="4" fill="#1F2937" />
          <circle cx="14" cy="41" r="2" fill="#F3F4F6" /><circle cx="38" cy="41" r="2" fill="#F3F4F6" />
        </svg>
      </div>
      <div style={{ textAlign: 'center' }}>
        <h1 style={{ fontSize: '28px', fontWeight: '800', color: '#1F2937', margin: 0, letterSpacing: '-0.5px' }}>Dhalao Driver</h1>
        <p style={{ fontSize: '14px', color: '#6B7280', margin: '6px 0 0', fontWeight: '500' }}>Smart Waste Collection System</p>
      </div>
      <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
        {[0, 1, 2].map((i) => (
          <div key={i} style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#22C55E', opacity: 0.3, animation: `pulse 1.2s ease-in-out ${i * 0.2}s infinite` }} />
        ))}
      </div>
      <style>{`@keyframes pulse { 0%, 80%, 100% { opacity: 0.3; transform: scale(0.9); } 40% { opacity: 1; transform: scale(1.1); } }`}</style>
    </div>
  )
}
