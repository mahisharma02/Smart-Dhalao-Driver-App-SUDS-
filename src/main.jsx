import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { AuthProvider } from './hooks/useAuth'
import { isDemoMode } from './demo/mode.js'
import { configurationError } from './supabase/client'
import 'leaflet/dist/leaflet.css'
import { Capacitor } from '@capacitor/core'

// Initialize Capacitor plugins on native platform
if (Capacitor.isNativePlatform()) {
  // Dynamically import native-only plugins to avoid web errors
  Promise.all([
    import('@capacitor/app').then(({ App: CapApp }) => {
      // Handle Android back button — go back in history instead of closing app
      CapApp.addListener('backButton', ({ canGoBack }) => {
        if (canGoBack) {
          window.history.back()
        } else {
          CapApp.exitApp()
        }
      })
    }),
    import('@capacitor/status-bar').then(({ StatusBar, Style }) => {
      StatusBar.setStyle({ style: Style.Dark })
      StatusBar.setBackgroundColor({ color: '#153010' })
    }),
    import('@capacitor/splash-screen').then(({ SplashScreen }) => {
      // Auto-hides after launchShowDuration from config
      SplashScreen.hide()
    }),
  ]).catch(console.error)
}

// Remove obsolete authenticated-response cache from older deployments.
if (!isDemoMode && 'caches' in window) window.caches.delete('supabase-cache').catch(console.warn)

createRoot(document.getElementById('root')).render(
  configurationError ? (
    <main style={{ padding: '32px 24px', fontFamily: 'system-ui' }}>
      <h1>Application configuration unavailable</h1>
      <p>The deployment is missing valid backend settings. Please contact the administrator.</p>
      <p>{configurationError}</p>
      <button onClick={() => location.reload()}>Retry</button>
    </main>
  ) : <StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>,
)
