import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { AuthProvider } from './hooks/useAuth'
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

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>,
)
