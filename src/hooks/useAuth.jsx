import { useState, useEffect, createContext, useContext } from 'react'
import { supabase } from '../supabase/client'

const AuthContext = createContext(null)

export const AuthProvider = ({ children }) => {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const handleSession = async (sess) => {
      if (sess) console.log('SESSION CREATED')
      setSession(sess)
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      handleSession(session).then(() => {
        console.log('AUTH CONTEXT READY')
        setLoading(false)
      })
    })
    
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      handleSession(session)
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
