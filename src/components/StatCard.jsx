import React from 'react'

export const StatCard = ({ label, value, icon, accentClass = 'text-primary bg-primary-light' }) => (
  <div className="bg-card rounded-2xl border border-border shadow-sm p-4 flex flex-col gap-2 flex-1 min-w-0">
    <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${accentClass}`}>
      {icon}
    </div>
    <div className="text-[26px] font-bold text-text-main leading-tight">{value}</div>
    <div className="text-[12px] font-medium text-text-muted leading-snug">{label}</div>
  </div>
)
