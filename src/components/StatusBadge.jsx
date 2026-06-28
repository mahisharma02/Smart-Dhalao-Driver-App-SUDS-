import React from 'react'

const STATUS_CONFIG = {
  available: { label: 'available', baseClass: 'bg-primary-light text-primary', dotClass: 'bg-success' },
  busy:      { label: 'busy',      baseClass: 'bg-orange-100 text-orange-700', dotClass: 'bg-warning' },
  offline:   { label: 'offline',   baseClass: 'bg-gray-100 text-gray-700', dotClass: 'bg-gray-400' },
  completed: { label: 'completed', baseClass: 'bg-primary-light text-primary', dotClass: 'bg-primary' },
  expired:   { label: 'expired',   baseClass: 'bg-red-100 text-red-700', dotClass: 'bg-danger' },
}

export const StatusBadge = ({ status = 'offline', t }) => {
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.offline
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-semibold ${cfg.baseClass}`}>
      <span className={`w-2 h-2 rounded-full shrink-0 ${cfg.dotClass}`} />
      {t ? t(cfg.label) : cfg.label}
    </span>
  )
}
