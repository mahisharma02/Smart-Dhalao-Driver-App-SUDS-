import React, { createContext, useMemo, useEffect, useState } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useAssignments } from './hooks/useAssignments'
import { useLanguage } from './hooks/useLanguage'
import { useRealtime } from './hooks/useRealtime'
import { useNotifications } from './hooks/useNotifications'
import { useLocation } from './hooks/useLocation'
import { useActiveAssignment } from './hooks/useActiveAssignment'
import { BottomNav } from './components/BottomNav'
import { AssignmentPopup } from './components/AssignmentPopup'
import { ConnectionStatus } from './components/ConnectionStatus'
import { SplashScreen } from './pages/SplashScreen'
import { LoginPage } from './pages/LoginPage'
import { DemoPage } from './pages/DemoPage'
import { HomePage } from './pages/HomePage'
import { MapPage } from './pages/MapPage'
import { HistoryPage } from './pages/HistoryPage'
import { HistoryDetail } from './pages/HistoryDetail'
import { ProfilePage } from './pages/ProfilePage'
import { PerformancePage } from './pages/PerformancePage'
import { ActiveTripPage } from './pages/ActiveTripPage'
import { OfflineQueueScreen } from './pages/OfflineQueueScreen'
import { ProtectedRoute } from './components/ProtectedRoute'
import { startQueueSync } from './services/SyncService'

export const AppContext = createContext(null)

// 📱 Shell with BottomNav
function AppShell({ children }) {
  const { t } = React.useContext(AppContext)
  return (
    <>
      {children}
      <BottomNav t={t} />
    </>
  )
}

// 🔒 Inner app (receives session, user, and driver from ProtectedRoute)
function AuthenticatedApp({ session, user, driver: initialDriver, setDriver }) {
  const assignmentData = useAssignments(initialDriver?.id)
  const { lang, setLang, t } = useLanguage()
  const { location: driverLocation } = useLocation(initialDriver?.id)
  const { activeNotification, dismissNotification } = useNotifications(initialDriver?.id)
  const [popupOpen,setPopupOpen]=useState(true)
  useEffect(()=>{setPopupOpen(true)},[activeNotification?.id])
  const { activeAssignment, tripCompleted, clearTripCompleted, reload: reloadActiveAssignment } = useActiveAssignment(initialDriver?.id)

  // ProtectedRoute owns the resolved driver profile; avoid a second fetch and conflicting state.
  const effectiveDriver = initialDriver
  useEffect(() => startQueueSync(effectiveDriver?.id), [effectiveDriver?.id])

  useRealtime(effectiveDriver?.id, {
    onAssignmentChange: () => assignmentData.refetch(),
    onDriverUpdate: (payload) => {
      // Merge realtime driver updates (status, availability_mode, etc.)
      if (payload?.new) {
        setDriver((prev) => prev ? { ...prev, ...payload.new } : payload.new)
      }
    },
  })

  const contextValue = useMemo(() => ({
    session, user,
    driver: effectiveDriver,
    setDriver,
    driverLoading: false, driverError: null,
    assignments: assignmentData,
    lang, setLang, t,
    driverLocation,
    activeAssignment, tripCompleted, clearTripCompleted, reloadActiveAssignment,
    activeNotification, dismissNotification, showPendingAssignment:()=>setPopupOpen(true),
  }), [
    session, user, effectiveDriver, setDriver,
    assignmentData, lang, setLang, t,
    driverLocation,
    activeAssignment, tripCompleted, clearTripCompleted, reloadActiveAssignment,
    activeNotification, dismissNotification,
  ])

  return (
    <AppContext.Provider value={contextValue}>
      {/* Global overlays */}
      <ConnectionStatus driverId={effectiveDriver?.id} />
      {activeNotification && popupOpen && (
        <AssignmentPopup key={activeNotification.id} assignment={activeNotification} onDismiss={dismissNotification} onClose={()=>setPopupOpen(false)} />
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
        <Route path="/offline-queue" element={<OfflineQueueScreen />} />
        {/* Full-screen – no BottomNav */}
        <Route path="/active-trip" element={<ActiveTripPage />} />
        <Route path="*" element={<Navigate to="/home" replace />} />
      </Routes>
    </AppContext.Provider>
  )
}

// 🚀 Root
export default function App() {
  const { lang, setLang, t } = useLanguage()
  const shellContext = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t])

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<SplashScreen />} />
        <Route path="/demo" element={<DemoPage />} />

        <Route path="/login" element={
          <AppContext.Provider value={shellContext}>
            <LoginPage />
          </AppContext.Provider>
        } />

        {/* All other routes require authentication via ProtectedRoute */}
        <Route path="/*" element={
          <ProtectedRoute>
            <AuthenticatedApp />
          </ProtectedRoute>
        } />
      </Routes>
    </BrowserRouter>
  )
}
