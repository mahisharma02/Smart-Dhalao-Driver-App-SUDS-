import React, { createContext, useMemo, useCallback } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './hooks/useAuth'
import { useDriver } from './hooks/useDriver'
import { useAssignments } from './hooks/useAssignments'
import { useLanguage } from './hooks/useLanguage'
import { useRealtime } from './hooks/useRealtime'
import { useNotifications } from './hooks/useNotifications'
import { useLocation } from './hooks/useLocation'
import { useActiveAssignment } from './hooks/useActiveAssignment'
import { BottomNav } from './components/BottomNav'
import { LoadingSpinner } from './components/LoadingSpinner'
import { AssignmentPopup } from './components/AssignmentPopup'
import { ConnectionStatus } from './components/ConnectionStatus'
import { SplashScreen } from './pages/SplashScreen'
import { LoginPage } from './pages/LoginPage'
import { HomePage } from './pages/HomePage'
import { MapPage } from './pages/MapPage'
import { HistoryPage } from './pages/HistoryPage'
import { HistoryDetail } from './pages/HistoryDetail'
import { ProfilePage } from './pages/ProfilePage'
import { PerformancePage } from './pages/PerformancePage'
import { ActiveTripPage } from './pages/ActiveTripPage'

export const AppContext = createContext(null)

// ── Auth guard ─────────────────────────────────────────────────
// RequireAuth was removed to prevent redundant useAuth calls and multiple auth listeners.
// The root App component already guarantees session existence before rendering AuthenticatedApp.

// ── Shell with BottomNav ───────────────────────────────────────
function AppShell({ children }) {
  const { t } = React.useContext(AppContext)
  return (
    <>
      {children}
      <BottomNav t={t} />
    </>
  )
}

// ── Inner app (needs auth context) ────────────────────────────
function AuthenticatedApp({ session, user }) {
  const { driver, loading: driverLoading, error: driverError, refetch: refetchDriver } = useDriver(user?.id)
  const assignmentData = useAssignments(driver?.id)
  const { lang, setLang, t } = useLanguage()
  const { location: driverLocation } = useLocation(driver?.id)
  const { activeNotification, dismissNotification } = useNotifications(driver?.id)
  const { activeAssignment, tripCompleted, clearTripCompleted, reload: reloadActiveAssignment } = useActiveAssignment(driver?.id)

  // Sync driver record when realtime says it updated
  const handleDriverUpdate = useCallback(() => {
    refetchDriver()
  }, [refetchDriver])

  useRealtime(driver?.id, {
    onAssignmentChange: () => { assignmentData.refetch(); reloadActiveAssignment() },
    onDriverUpdate: handleDriverUpdate,
  })

  const contextValue = useMemo(() => ({
    session, user, driver, driverLoading, driverError,
    assignments: assignmentData,
    lang, setLang, t,
    driverLocation,
    activeAssignment, tripCompleted, clearTripCompleted, reloadActiveAssignment,
  }), [
    session, user, driver, driverLoading, driverError,
    assignmentData, lang, setLang, t,
    driverLocation,
    activeAssignment, tripCompleted, clearTripCompleted, reloadActiveAssignment,
  ])

  // Wait for the driver profile to load before rendering the dashboard
  if (driverLoading) {
    return (
      <div style={{ height: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#F8F9FA' }}>
        <LoadingSpinner />
      </div>
    )
  }

  // If driver fetch fails or profile is permanently missing (e.g. PGRST116)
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

  return (
    <AppContext.Provider value={contextValue}>
      {/* Global overlays */}
      <ConnectionStatus />
      {activeNotification && (
        <AssignmentPopup notification={activeNotification} onDismiss={dismissNotification} />
      )}

      <Routes>
        <Route path="/" element={<Navigate to="/home" replace />} />
        <Route path="/login" element={<Navigate to="/home" replace />} />
        <Route path="/home"    element={<AppShell><HomePage /></AppShell>} />
        <Route path="/map"     element={<AppShell><MapPage /></AppShell>} />
        <Route path="/performance" element={<AppShell><PerformancePage /></AppShell>} />
        <Route path="/history" element={<AppShell><HistoryPage /></AppShell>} />
        <Route path="/history/:id" element={<HistoryDetail />} />
        <Route path="/profile" element={<AppShell><ProfilePage /></AppShell>} />
        {/* Full-screen — no BottomNav */}
        <Route path="/active-trip" element={<ActiveTripPage />} />
        <Route path="*" element={<Navigate to="/home" replace />} />
      </Routes>
    </AppContext.Provider>
  )
}

// ── Root ───────────────────────────────────────────────────────
export default function App() {
  const { session, user, loading } = useAuth()
  const { lang, setLang, t } = useLanguage()

  // Minimal context for pre-auth screens (Login, Splash)
  const shellContext = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t])

  if (loading) return (
    <div style={{ height: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <LoadingSpinner />
    </div>
  )

  return (
    <BrowserRouter>
      {/* We use a single Router tree so LoginPage doesn't unmount prematurely when session is created */}
      <Routes>
        <Route path="/" element={<SplashScreen />} />
        
        {/* If user navigates to /login, show LoginPage. It handles its own routing on success. */}
        <Route path="/login" element={
          <AppContext.Provider value={shellContext}>
            <LoginPage />
          </AppContext.Provider>
        } />
        
        {/* All other routes require authentication */}
        <Route path="/*" element={
          session ? (
            <AuthenticatedApp session={session} user={user} />
          ) : (
            <Navigate to="/login" replace />
          )
        } />
      </Routes>
    </BrowserRouter>
  )
}
