import React from 'react'

export const LoadingSpinner = ({ message }) => (
  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', minHeight: '200px', gap: '16px' }}>
    <div style={{ width: '44px', height: '44px', border: '4px solid #E5E7EB', borderTop: '4px solid #22C55E', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
    {message && <p style={{ fontSize: '14px', color: '#6B7280', margin: 0 }}>{message}</p>}
    <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
  </div>
)
