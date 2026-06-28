import { useState, useEffect } from 'react'
import { supabase } from '../supabase/client'

export const useAuth = () => {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const handleSession = async (sess) => {
      if (sess && sess.user?.user_metadata?.role !== 'driver') {
        await supabase.auth.signOut()
        setSession(null)
      } else {
        setSession(sess)
      }
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      handleSession(session).then(() => setLoading(false))
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      handleSession(session)
    })
    return () => subscription.unsubscribe()
  }, [])

  return { session, user: session?.user ?? null, loading }
}
