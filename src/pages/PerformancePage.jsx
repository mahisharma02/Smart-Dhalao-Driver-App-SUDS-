import React, { useContext, useEffect, useState } from 'react'
import { AppContext } from '../App'
import { indiaMonthRange } from '../utils/monthRange'
import { supabase } from '../supabase/client'
import { CheckCircle2, CheckCircle, TrendingUp, Award, Calendar, XCircle, AlertCircle } from 'lucide-react'

const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export const PerformancePage = () => {
  const { driver, lang, t, assignments } = useContext(AppContext)
  const [monthlyStats, setMonthlyStats] = useState([])
  const [completedCount,setCompletedCount] = useState(null)
  const [statsError,setStatsError] = useState(null)

  useEffect(() => {
    let stopped=false
    const loadStats = async () => {
      if (!driver?.id) return
      const range=indiaMonthRange()
      const {count,error:countError}=await supabase.from('assignments').select('id',{head:true,count:'exact'}).eq('driver_id',driver.id).eq('status','completed').gte('completed_at',range.start).lt('completed_at',range.end)
      const { data, error } = await supabase
        .from('driver_monthly_stats')
        .select('*')
        .eq('driver_id', driver.id)
        .order('year', { ascending: false })
        .order('month', { ascending: false })
      if(stopped)return
      if (error || countError) {setStatsError((error||countError).message);return}
      setStatsError(null);setCompletedCount(count ?? 0);setMonthlyStats(data||[])
    }
    loadStats().catch(e=>{if(!stopped)setStatsError(e.message)})

    const channel = supabase
      .channel(`performance-stats-${driver?.id}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'driver_monthly_stats', filter: `driver_id=eq.${driver?.id}`
      }, () => loadStats())
      .subscribe(status=>{if(status==='SUBSCRIBED')loadStats()})
    const interval=setInterval(loadStats,15000)
    window.addEventListener('online',loadStats)
    return ()=>{stopped=true;clearInterval(interval);window.removeEventListener('online',loadStats);supabase.removeChannel(channel)}
  }, [driver?.id,assignments?.assignments])

  if (!driver) return null

  const completedThisMonth = completedCount ?? '—'

  const now = new Date()
  const range=indiaMonthRange(now)
  const currentMonth = monthNames[range.month]
  const currentYear = range.year
  const lastUpdated = now.toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { day: '2-digit', month: 'short', year: 'numeric' })

  return (
    <div className="pb-[90px] min-h-[100dvh] bg-surface">
      <div className="px-6 pb-4 pt-safe-top pt-12 border-b border-gray-100 bg-white mb-4">
        <h1 className="text-[28px] font-bold text-text-main tracking-tight leading-none mb-4">
          {lang === 'hi' ? 'कमाई और प्रदर्शन' : 'Earnings & Performance'}
        </h1>
      </div>

      <div className="px-6 space-y-4 mb-6">
        {statsError && <p role="alert">Unable to refresh performance data.</p>}
        {/* Tasks Completed This Month */}
        <div className="bg-white rounded-2xl border border-border shadow-sm p-5">
          <div className="flex items-center gap-2 text-text-muted mb-4">
            <CheckCircle2 size={18} className="text-primary" />
            <span className="text-[13px] font-bold uppercase tracking-wider">
              {lang === 'hi' ? 'इस माह पूरे किए गए कार्य' : 'Tasks Completed This Month'}
            </span>
          </div>
          <div className="flex items-end justify-between">
            <div>
              <p className="text-[12px] text-text-muted font-medium mb-0.5">
                {lang === 'hi' ? 'कुल पूर्ण' : 'Total Completed'}
              </p>
              <p className="text-[36px] font-black text-text-main leading-none">
                {completedThisMonth}
                <span className="text-[16px] font-semibold text-text-muted ml-2">
                  {lang === 'hi' ? 'कार्य' : 'Tasks'}
                </span>
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] text-text-muted font-medium mb-1">
                {lang === 'hi' ? 'यह महीना' : 'This Month'}
              </p>
              <p className="text-[13px] font-bold text-primary bg-accent px-2.5 py-1 rounded-lg inline-block">
                {currentMonth} {currentYear}
              </p>
              <p className="text-[11px] text-text-muted mt-1.5">
                {lang === 'hi' ? 'अंतिम अपडेट:' : 'Last updated:'} {lastUpdated}
              </p>
            </div>
          </div>
        </div>

        {/* Monthly Ledgers Section (Moved from History) */}
        {monthlyStats.length > 0 && (
          <div className="mt-8">
            <div className="flex items-center gap-2 mb-4 pl-1">
              <Calendar size={18} className="text-gray-500" />
              <h2 className="text-[15px] font-bold text-gray-700 uppercase tracking-wide">
                {lang === 'hi' ? 'मासिक प्रदर्शन' : 'Monthly Ledgers'}
              </h2>
            </div>
            
            <div className="flex flex-col gap-4">
              {monthlyStats.map(stat => (
                <div key={stat.id} className="bg-gray-50 border border-gray-200 rounded-2xl p-4">
                  <div className="flex justify-between items-center mb-4 border-b border-gray-200 pb-3">
                    <div className="text-[16px] font-bold text-gray-800">
                      {monthNames[stat.month - 1]} {stat.year}
                    </div>
                    <div className="flex items-center gap-1.5 text-[12px] font-bold text-primary bg-accent px-2.5 py-1 rounded-lg">
                      <Award size={14} /> {stat.badge}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 mb-4">
                    <div className="flex items-center gap-2">
                      <CheckCircle size={16} className="text-primary" />
                      <div>
                        <div className="text-[11px] text-gray-500 font-semibold">{lang === 'hi' ? 'पूरा किया' : 'Completed'}</div>
                        <div className="text-[15px] font-bold text-gray-800">{stat.completed_jobs}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <TrendingUp size={16} className="text-amber-600" />
                      <div>
                        <div className="text-[11px] text-gray-500 font-semibold">{lang === 'hi' ? 'स्वीकृति दर' : 'Acceptance'}</div>
                        <div className="text-[15px] font-bold text-gray-800">{stat.acceptance_rate}%</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <XCircle size={16} className="text-red-600" />
                      <div>
                        <div className="text-[11px] text-gray-500 font-semibold">{lang === 'hi' ? 'अस्वीकृत' : 'Rejected'}</div>
                        <div className="text-[15px] font-bold text-gray-800">{stat.rejected_jobs}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <AlertCircle size={16} className="text-gray-500" />
                      <div>
                        <div className="text-[11px] text-gray-500 font-semibold">{lang === 'hi' ? 'समाप्त' : 'Expired'}</div>
                        <div className="text-[15px] font-bold text-gray-800">{stat.expired_jobs}</div>
                      </div>
                    </div>
                  </div>

                  <div className="bg-white rounded-xl p-3 border border-gray-200">
                    <div className="flex justify-between mb-2 text-[13px]">
                      <span className="text-gray-500 font-medium">{lang === 'hi' ? 'मूल वेतन' : 'Base Salary'}</span>
                      <span className="text-gray-800 font-semibold">₹{stat.base_salary.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between mb-3 text-[13px]">
                      <span className="text-gray-500 font-medium">{lang === 'hi' ? 'बोनस' : 'Bonus Earned'}</span>
                      <span className="text-primary font-bold">+ ₹{stat.monthly_bonus.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between border-t border-dashed border-gray-300 pt-2 text-[15px]">
                      <span className="text-gray-700 font-bold">{lang === 'hi' ? 'कुल वेतन' : 'Total Salary'}</span>
                      <span className="text-gray-800 font-black">₹{stat.total_salary.toLocaleString()}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
