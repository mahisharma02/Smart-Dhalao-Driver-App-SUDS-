import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { isDemoMode } from '../demo/mode.js'
import { supabase } from '../supabase/client'
import { LanguageSelector } from '../components/LanguageSelector'
import { useLanguage } from '../hooks/useLanguage'
import { useAuth } from '../hooks/useAuth'
import { Eye, EyeOff, Mail, Lock } from 'lucide-react'

export const LoginPage = () => {
  const { lang, setLang, t } = useLanguage()
  const { session } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // Automatically navigate when session becomes available
  useEffect(() => {
    if (session) {
      navigate('/home', { replace: true })
    }
  }, [session, navigate])

  const handleLogin = async (e) => {
    e.preventDefault()
    if (!email.trim() || !password.trim()) return
    console.log('LOGIN START')
    setLoading(true)
    setError('')
    
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
      if (error) setError(error.status === 400 || error.status === 401 ? t('invalidCredentials') : t('loginError'))
    } catch {
      setError(t('loginError'))
    } finally {
      setLoading(false)
    }
  }

  const inputStyle = { width: '100%', fontSize: '16px', border: '1.5px solid #E5E7EB', borderRadius: '14px', backgroundColor: '#F8F9FA', color: '#1F2937', outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit' }

  return (
    <div style={{ minHeight: '100dvh', backgroundColor: '#FFFFFF', display: 'flex', flexDirection: 'column', padding: '0 24px' }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 'max(env(safe-area-inset-top), 16px)', paddingBottom: '8px' }}>
        <LanguageSelector lang={lang} setLang={setLang} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: '32px', paddingBottom: '40px', gap: '16px' }}>
        <div style={{ width: '80px', height: '80px', borderRadius: '22px', backgroundColor: '#153010', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 6px 24px rgba(21,48,16,0.25)' }}>
          <svg width="44" height="44" viewBox="0 0 52 52" fill="none">
            <rect x="4" y="18" width="28" height="22" rx="3" fill="white" />
            <path d="M32 24 L46 24 L46 40 L32 40 Z" fill="white" opacity="0.8" />
            <path d="M32 24 L44 24 L44 32 L32 32 Z" fill="#1D4214" />
            <circle cx="14" cy="41" r="4" fill="#1F2937" /><circle cx="38" cy="41" r="4" fill="#1F2937" />
            <circle cx="14" cy="41" r="2" fill="#F3F4F6" /><circle cx="38" cy="41" r="2" fill="#F3F4F6" />
          </svg>
        </div>
        <div style={{ textAlign: 'center' }}>
          <h1 style={{ fontSize: '26px', fontWeight: '800', color: '#1F2937', margin: 0, letterSpacing: '-0.5px' }}>{t('appName')}</h1>
          <p style={{ fontSize: '14px', color: '#6B7280', margin: '6px 0 0', fontWeight: '500' }}>Smart Waste Collection System</p>
        </div>
      </div>
      {isDemoMode && <div className="rounded-xl bg-green-50 border border-green-200 p-3 mb-4 text-sm text-green-900">
        <p className="font-bold">Demo mode · sample data only</p>
        <p>Choose a driver to fill in the public sample credentials.</p>
        <div className="flex gap-2 mt-2">{[1,2].map(n => <button type="button" key={n} className="flex-1 rounded-lg bg-white border border-green-300 p-2 font-semibold" onClick={() => { setEmail(`demo.driver${n}@example.test`); setPassword('Demo1234!') }}>Demo Driver {n}</button>)}</div>
      </div>}
      <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <label style={{ fontSize: '14px', fontWeight: '600', color: '#374151' }}>{t('email')}</label>
          <div style={{ position: 'relative' }}>
            <span style={{ position: 'absolute', left: '16px', top: '50%', transform: 'translateY(-50%)', color: '#9CA3AF', display: 'flex' }}><Mail size={18} /></span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t('emailPlaceholder')} autoComplete="email" required style={{ ...inputStyle, padding: '16px 16px 16px 46px' }} onFocus={(e) => (e.target.style.borderColor = '#153010')} onBlur={(e) => (e.target.style.borderColor = '#E5E7EB')} />
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <label style={{ fontSize: '14px', fontWeight: '600', color: '#374151' }}>{t('password')}</label>
          <div style={{ position: 'relative' }}>
            <span style={{ position: 'absolute', left: '16px', top: '50%', transform: 'translateY(-50%)', color: '#9CA3AF', display: 'flex' }}><Lock size={18} /></span>
            <input type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t('passwordPlaceholder')} autoComplete="current-password" required style={{ ...inputStyle, padding: '16px 48px 16px 46px' }} onFocus={(e) => (e.target.style.borderColor = '#153010')} onBlur={(e) => (e.target.style.borderColor = '#E5E7EB')} />
            <button type="button" onClick={() => setShowPassword((v) => !v)} style={{ position: 'absolute', right: '16px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', padding: '4px', color: '#9CA3AF', display: 'flex' }}>
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </div>
        {error && <div style={{ backgroundColor: '#FEE2E2', border: '1px solid #FECACA', borderRadius: '12px', padding: '12px 16px', fontSize: '14px', color: '#B91C1C', fontWeight: '500' }}>{error}</div>}
        <button type="submit" disabled={loading} style={{ width: '100%', padding: '18px', backgroundColor: loading ? '#2E5C22' : '#153010', color: '#FFFFFF', border: 'none', borderRadius: '14px', fontSize: '17px', fontWeight: '700', cursor: loading ? 'not-allowed' : 'pointer', marginTop: '8px', fontFamily: 'inherit' }}>
          {loading ? t('loggingIn') : t('login')}
        </button>
      </form>
      <a href={isDemoMode ? "/login" : "/demo"} style={{ display: 'block', textAlign: 'center', color: '#153010', fontWeight: 700, textDecoration: 'underline', padding: '22px 0' }}>{isDemoMode ? "Back to official driver login" : "Explore interactive demo"}</a>
      <div style={{ marginTop: 'auto', textAlign: 'center', padding: '32px 0 max(env(safe-area-inset-bottom), 24px)', fontSize: '12px', color: '#9CA3AF' }}>
        Municipal Corporation – Driver Portal
      </div>
    </div>
  )
}
