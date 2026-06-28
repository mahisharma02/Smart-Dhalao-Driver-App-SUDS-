import React, { useContext, useEffect, useState } from 'react'
import { AppContext } from '../App'
import { StatCard } from '../components/StatCard'
import { supabase } from '../supabase/client'
import { Wallet, Target, Briefcase, CheckCircle, TrendingUp, Award, Star, Clock, Activity, Calendar, XCircle, AlertCircle } from 'lucide-react'

const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export const PerformancePage = () => {
  const { driver, assignments, lang, t } = useContext(AppContext)
  const [monthlyStats, setMonthlyStats] = useState([])

  useEffect(() => {
    const loadStats = async () => {
      if (!driver?.id) return
      const { data } = await supabase
        .from('driver_monthly_stats')
        .select('*')
        .eq('driver_id', driver.id)
        .order('year', { ascending: false })
        .order('month', { ascending: false })
      if (data) setMonthlyStats(data)
    }
    loadStats()

    const channel = supabase
      .channel(`performance-stats-${driver?.id}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'driver_monthly_stats', filter: `driver_id=eq.${driver?.id}`
      }, () => loadStats())
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [driver?.id])

  if (!driver) return null

  const { todayCount, acceptanceRate } = assignments
  const completedThisMonth = driver.monthly_completed_jobs ?? 0
  const lifetimeCompleted = driver.lifetime_completed_jobs ?? 0
  const baseSalary = driver.base_salary ?? 10000
  const bonusEarned = driver.monthly_bonus ?? 0
  const estimatedSalary = driver.total_salary ?? baseSalary
  const rating = driver.performance_rating ?? 5.0
  const badge = driver.current_badge ?? 'Bronze Driver'
  const avgResponse = driver.average_response_time ?? 0
  const avgDistance = driver.average_trip_distance ?? 0.0
  
  // Target Progress
  const targetJobs = 60
  const targetProgress = Math.min((completedThisMonth / targetJobs) * 100, 100)
  const circleCircumference = 2 * Math.PI * 36
  const strokeDashoffset = circleCircumference - (targetProgress / 100) * circleCircumference

  return (
    <div className="pb-[90px] min-h-[100dvh] bg-surface">
      <div className="px-6 pb-4 pt-safe-top pt-12 border-b border-gray-100 bg-white mb-4">
        <h1 className="text-[28px] font-bold text-text-main tracking-tight leading-none mb-4">
          {lang === 'hi' ? 'कमाई और प्रदर्शन' : 'Earnings & Performance'}
        </h1>
      </div>

      <div className="px-6 space-y-4 mb-6">
        {/* Earnings Card */}
        <div className="bg-white rounded-2xl border border-border shadow-sm p-5 relative overflow-hidden">
          <div className="absolute -right-6 -bottom-6 w-24 h-24 bg-primary-light rounded-full blur-2xl pointer-events-none" />
          <div className="flex items-center gap-2 text-text-muted mb-4">
            <Wallet size={18} className="text-success" />
            <span className="text-[13px] font-bold uppercase tracking-wider">{lang === 'hi' ? 'मासिक कमाई' : 'Monthly Earnings'}</span>
          </div>
          
          <div className="flex items-end justify-between relative z-10">
            <div>
              <p className="text-[12px] text-text-muted font-medium mb-0.5">{lang === 'hi' ? 'अनुमानित वेतन' : 'Estimated Salary'}</p>
              <p className="text-[28px] font-bold text-text-main leading-none">₹{estimatedSalary.toLocaleString()}</p>
            </div>
            <div className="text-right">
              <p className="text-[12px] text-text-muted font-medium mb-1 flex justify-end gap-1">
                <span>{lang === 'hi' ? 'मूल वेतन:' : 'Base:'} ₹{baseSalary.toLocaleString()}</span>
              </p>
              <p className="text-[12px] font-bold text-success bg-primary-light px-2 py-1 rounded-md inline-block">
                + ₹{bonusEarned.toLocaleString()} {lang === 'hi' ? 'बोनस' : 'Bonus'}
              </p>
            </div>
          </div>
        </div>

        {/* Monthly Target Progress */}
        <div className="bg-white rounded-2xl border border-border shadow-sm p-5 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2 text-text-muted mb-2">
              <Target size={18} className="text-primary" />
              <span className="text-[13px] font-bold uppercase tracking-wider">{lang === 'hi' ? 'मासिक लक्ष्य' : 'Monthly Target'}</span>
            </div>
            <p className="text-[24px] font-bold text-text-main leading-tight">
              {completedThisMonth} <span className="text-[16px] font-semibold text-text-muted">/ {targetJobs} {lang === 'hi' ? 'जॉब्स' : 'Jobs'}</span>
            </p>
            <p className="text-[13px] font-medium text-primary mt-1">{targetProgress.toFixed(0)}% {lang === 'hi' ? 'पूरा हुआ' : 'Completed'}</p>
          </div>
          
          <div className="relative w-20 h-20 flex items-center justify-center shrink-0">
            <svg className="w-full h-full transform -rotate-90" viewBox="0 0 80 80">
              <circle cx="40" cy="40" r="36" fill="transparent" stroke="#F1F5F9" strokeWidth="8" />
              <circle 
                cx="40" cy="40" r="36" fill="transparent" stroke="#007AFF" strokeWidth="8" 
                strokeDasharray={circleCircumference}
                strokeDashoffset={strokeDashoffset}
                strokeLinecap="round"
                className="transition-all duration-1000 ease-out"
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center flex-col">
              <CheckCircle size={20} className="text-primary" />
            </div>
          </div>
        </div>

        {/* Grid Stats */}
        <div className="grid grid-cols-2 gap-4">
          <StatCard label={t('todayJobs')} value={todayCount} icon={<Briefcase size={18} />} accentClass="text-primary bg-primary-light" />
          <StatCard label={lang === 'hi' ? 'स्वीकृति दर' : 'Acceptance'} value={`${acceptanceRate}%`} icon={<TrendingUp size={18} />} accentClass="text-orange-600 bg-orange-50" />
          
          <StatCard label={lang === 'hi' ? 'कुल जॉब्स' : 'Lifetime Jobs'} value={lifetimeCompleted} icon={<Award size={18} />} accentClass="text-purple-600 bg-purple-50" />
          <StatCard label={lang === 'hi' ? 'रेटिंग' : 'Rating'} value={`${rating.toFixed(1)} ★`} icon={<Star size={18} />} accentClass="text-yellow-600 bg-yellow-50" />
          
          <StatCard label={lang === 'hi' ? 'औसत समय' : 'Avg Time'} value={`${avgResponse}s`} icon={<Clock size={18} />} accentClass="text-teal-600 bg-teal-50" />
          <StatCard label={lang === 'hi' ? 'औसत दूरी' : 'Avg Distance'} value={`${avgDistance} km`} icon={<Activity size={18} />} accentClass="text-rose-600 bg-rose-50" />
        </div>

        {/* Current Badge Footer */}
        <div className="bg-card rounded-2xl border border-border shadow-sm p-5 space-y-3 mt-2">
          <div className="flex justify-between items-center">
            <span className="text-[13px] font-medium text-text-muted">{lang === 'hi' ? 'वर्तमान बैज' : 'Current Badge'}</span>
            <span className="text-[13px] font-bold text-primary flex items-center gap-1.5 bg-primary-light px-2.5 py-1 rounded-lg">
              <Award size={14} /> {badge}
            </span>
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
                    <div className="flex items-center gap-1.5 text-[12px] font-bold text-primary bg-primary-light px-2.5 py-1 rounded-lg">
                      <Award size={14} /> {stat.badge}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 mb-4">
                    <div className="flex items-center gap-2">
                      <CheckCircle size={16} className="text-emerald-600" />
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
                      <span className="text-emerald-600 font-bold">+ ₹{stat.monthly_bonus.toLocaleString()}</span>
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
