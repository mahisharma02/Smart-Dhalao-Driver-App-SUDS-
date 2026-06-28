import React, { useContext, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AppContext } from '../App'
import { ActiveTripBanner } from '../components/ActiveTripBanner'
import { HistoryCard } from '../components/HistoryCard'
import { LoadingSpinner } from '../components/LoadingSpinner'
import { getAssignmentsByDriver } from '../services/assignmentService'
import { supabase } from '../supabase/client'
import { Clock } from 'lucide-react'

export const HistoryPage = () => {
  const { driver, activeAssignment, lang, t } = useContext(AppContext)
  const navigate = useNavigate()
  const [assignments, setAssignments] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const load = async () => {
    if (!driver?.id) return
    setLoading(true)
    
    // Fetch individual assignments
    const { data: assignData, error: assignErr } = await getAssignmentsByDriver(driver.id)
    if (assignErr) setError(assignErr.message)
    else setAssignments(assignData ?? [])

    setLoading(false)
  }

  useEffect(() => {
    if (!driver?.id) return
    load()

    // Realtime: re-fetch when assignments change for this driver
    const channel = supabase
      .channel(`history-assignments-${driver.id}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'assignments',
        filter: `driver_id=eq.${driver.id}`
      }, () => load())
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [driver?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div style={{ minHeight: '100dvh', backgroundColor: '#FFFFFF', paddingBottom: '90px' }}>
      {activeAssignment && <ActiveTripBanner activeAssignment={activeAssignment} />}

      <div style={{ padding: '48px 24px 12px', paddingTop: activeAssignment ? '16px' : 'max(env(safe-area-inset-top), 48px)', borderBottom: '1px solid #F3F4F6' }}>
        <h1 style={{ fontSize: '24px', fontWeight: '800', color: '#1F2937', margin: 0, letterSpacing: '-0.5px' }}>{lang === 'hi' ? 'रिपोर्ट्स' : 'Trip History'}</h1>
      </div>

      <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '24px' }}>
        {loading && <LoadingSpinner message={t('loading')} />}
        {!loading && error && (
          <div style={{ backgroundColor: '#FEE2E2', borderRadius: '14px', padding: '16px', color: '#B91C1C', fontSize: '14px', fontWeight: '500' }}>{t('error')}</div>
        )}

        {/* Individual Trips Log */}
        <div>
          {!loading && !error && assignments.length === 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', paddingTop: '40px', gap: '14px' }}>
              <div style={{ width: '64px', height: '64px', borderRadius: '18px', backgroundColor: '#F3F4F6', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Clock size={32} color="#D1D5DB" />
              </div>
              <p style={{ fontSize: '15px', fontWeight: '600', color: '#9CA3AF', margin: 0 }}>{t('noHistory')}</p>
            </div>
          )}

          {!loading && !error && assignments.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {assignments.map((a) => (
                <div key={a.id} onClick={() => navigate(`/history/${a.id}`)} style={{ cursor: 'pointer' }}>
                  <HistoryCard assignment={a} t={t} />
                </div>
              ))}
            </div>
          )}
        </div>

      </div>
    </div>
  )
}
