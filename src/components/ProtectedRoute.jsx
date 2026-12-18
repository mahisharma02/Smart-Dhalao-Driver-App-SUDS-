import React from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { useDriver } from '../hooks/useDriver'
import { LoadingSpinner } from './LoadingSpinner'
import { supabase } from '../supabase/client'

export const ProtectedRoute = ({ children }) => {
  const { session, user, loading: authLoading } = useAuth()
  
  // We only fetch the driver if we have a user ID. 
  // If session is null, useDriver shouldn't do anything (or returns null).
  const { driver, loading: profileLoading, error: driverError, refetch: refetchDriver, setDriver } = useDriver(user?.id)

  // 1. Do NOT redirect while ANY loading is true. 
  // Show a loading spinner until BOTH finish.
  if (authLoading || (session && profileLoading)) {
    return (
      <div style={{ height: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#F8F9FA' }}>
        <LoadingSpinner />
      </div>
    )
  }

  // 2. Only redirect if session == null AFTER loading completes.
  if (!session) {
    return <Navigate to="/login" replace />
  }

  // 3. If driver fetch fails or profile is missing, DO NOT redirect to login.
  // Show an error screen and let the user retry or manually logout.
  if (driverError || !driver) {
    return (
      <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '0 24px', backgroundColor: '#F8F9FA', textAlign: 'center' }}>
        <div style={{ width: '64px', height: '64px', borderRadius: '16px', backgroundColor: '#FEE2E2', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '24px' }}>
          <span style={{ fontSize: '28px' }}>⚠️</span>
        </div>
        <h2 style={{ fontSize: '22px', fontWeight: '800', color: '#1F2937', marginBottom: '8px' }}>Access Denied</h2>
        <p style={{ fontSize: '15px', color: '#6B7280', marginBottom: '32px', maxWidth: '300px' }}>
          {driverError === 'NO_DRIVER_PROFILE' 
            ? 'Your driver profile could not be found. Please wait for approval.' 
            : 'An error occurred while loading your profile.'}
        </p>
        <div style={{ display: 'flex', gap: '12px', width: '100%', maxWidth: '300px' }}>
          <button 
            onClick={refetchDriver}
            style={{ flex: 1, padding: '14px', backgroundColor: '#FFFFFF', color: '#1F2937', border: '1px solid #E5E7EB', borderRadius: '12px', fontSize: '15px', fontWeight: '600', cursor: 'pointer' }}
          >
            Retry
          </button>
          <button 
            onClick={() => supabase.auth.signOut()}
            style={{ flex: 1, padding: '14px', backgroundColor: '#153010', color: '#FFFFFF', border: 'none', borderRadius: '12px', fontSize: '15px', fontWeight: '600', cursor: 'pointer' }}
          >
            Logout
          </button>
        </div>
      </div>
    )
  }

  // 4. Session exists AND driver profile loaded successfully.
  // Pass the resolved session, user, and driver down to the authenticated app.
  console.log('PROTECTED ROUTE PASSED')
  return React.cloneElement(children, { session, user, driver, setDriver })
}
