import { useState, useEffect, createContext, useContext } from 'react'
import { supabase } from '../supabase/client'

const AuthContext = createContext(null)

export const AuthProvider = ({ children }) => {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    let receivedEvent = false
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      receivedEvent = true
      if (active) {
        setSession(nextSession)
        setLoading(false)
      }
    })
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active || receivedEvent) return
      if (error) console.warn('Could not restore session:', error.message)
      setSession(data?.session ?? null)
    }).catch((error) => {
      if (active && !receivedEvent) {
        console.warn('Could not restore session:', error.message)
        setSession(null)
      }
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false; subscription.unsubscribe() }
  }, [])

  return (
    <AuthContext.Provider value={{ session, user: session?.user ?? null, loading }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (context === null) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
