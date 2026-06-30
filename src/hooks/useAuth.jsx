import { useState, useEffect, createContext, useContext } from 'react'
import { supabase } from '../supabase/client'

const AuthContext = createContext(null)

export const AuthProvider = ({ children }) => {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const handleSession = async (sess, eventName = 'UNKNOWN') => {
      console.log(`[useAuth] Event: ${eventName}, Session exists:`, !!sess);
      if (sess) {
        console.log(`[useAuth] User role:`, sess.user?.user_metadata?.role);
      }
      
      if (sess && sess.user?.user_metadata?.role !== 'driver') {
        console.warn('[useAuth] User role is not driver, but leaving session intact for LoginPage to handle.');
        setSession(sess)
      } else {
        setSession(sess)
      }
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      handleSession(session, 'INITIAL_GET_SESSION').then(() => setLoading(false))
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      console.log(`7. Check the auth state listener (onAuthStateChange). Event: ${event}`);
      handleSession(session, event)
    })
    return () => subscription.unsubscribe()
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
