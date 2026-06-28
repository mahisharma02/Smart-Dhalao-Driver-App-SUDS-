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
const RequireAuth = ({ children }) => {
  const { session, loading } = useAuth()
  if (loading) return (
    <div style={{ height: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <LoadingSpinner />
    </div>
  )
  if (!session) return <Navigate to="/login" replace />
  return children
}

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

  return (
    <AppContext.Provider value={contextValue}>
      {/* Global overlays */}
      <ConnectionStatus />
      {activeNotification && (
        <AssignmentPopup notification={activeNotification} onDismiss={dismissNotification} />
      )}

      <Routes>
        <Route path="/" element={<SplashScreen />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/home"    element={<RequireAuth><AppShell><HomePage /></AppShell></RequireAuth>} />
        <Route path="/map"     element={<RequireAuth><AppShell><MapPage /></AppShell></RequireAuth>} />
        <Route path="/performance" element={<RequireAuth><AppShell><PerformancePage /></AppShell></RequireAuth>} />
        <Route path="/history" element={<RequireAuth><AppShell><HistoryPage /></AppShell></RequireAuth>} />
        <Route path="/history/:id" element={<RequireAuth><HistoryDetail /></RequireAuth>} />
        <Route path="/profile" element={<RequireAuth><AppShell><ProfilePage /></AppShell></RequireAuth>} />
        {/* Full-screen — no BottomNav */}
        <Route path="/active-trip" element={<RequireAuth><ActiveTripPage /></RequireAuth>} />
        <Route path="*" element={<Navigate to="/" replace />} />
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
      {session ? (
        <AuthenticatedApp session={session} user={user} />
      ) : (
        <AppContext.Provider value={shellContext}>
          <Routes>
            <Route path="/" element={<SplashScreen />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
        </AppContext.Provider>
      )}
    </BrowserRouter>
  )
}
