import React from 'react'
import { LANGUAGES } from '../utils/i18n'

export const LanguageSelector = ({ lang, setLang }) => (
  <div style={{ display: 'inline-flex', backgroundColor: '#F3F4F6', borderRadius: '12px', padding: '3px', gap: '2px' }}>
    {LANGUAGES.map((l) => {
      const isActive = lang === l.code
      return (
        <button key={l.code} onClick={() => setLang(l.code)} style={{ padding: '8px 18px', borderRadius: '10px', border: 'none', cursor: 'pointer', fontSize: '14px', fontWeight: isActive ? '700' : '500', backgroundColor: isActive ? '#FFFFFF' : 'transparent', color: isActive ? '#153010' : '#6B7280', boxShadow: isActive ? '0 1px 3px rgba(0,0,0,0.1)' : 'none', transition: 'all 0.15s ease', whiteSpace: 'nowrap', fontFamily: 'inherit' }}>
          {l.nativeLabel}
        </button>
      )
    })}
  </div>
)
