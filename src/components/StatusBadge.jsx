import React from 'react'

const STATUS_CONFIG = {
  available: { label: 'available', baseClass: 'bg-accent text-primary', dotClass: 'bg-success' },
  busy:      { label: 'busy',      baseClass: 'bg-amber-100 text-amber-700', dotClass: 'bg-amber-500' },
  assigned:  { label: 'on trip',   baseClass: 'bg-blue-100 text-blue-700', dotClass: 'bg-blue-500' },
  offline:   { label: 'offline',   baseClass: 'bg-gray-100 text-gray-700', dotClass: 'bg-gray-400' },
  completed: { label: 'completed', baseClass: 'bg-accent text-primary', dotClass: 'bg-primary' },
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

/**
 * AvailabilityBadge — shows availability_mode separate from engine status
 */
const AVAIL_CONFIG = {
  available: { emoji: '🟢', label: 'Available', bg: '#DCFCE7', color: '#153010' },
  busy:      { emoji: '🟡', label: 'Busy',      bg: '#FEF3C7', color: '#92400E' },
  offline:   { emoji: '🔴', label: 'Offline',   bg: '#FEE2E2', color: '#991B1B' },
}

export const AvailabilityBadge = ({ mode = 'available' }) => {
  const cfg = AVAIL_CONFIG[mode] ?? AVAIL_CONFIG.offline
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: '4px',
      backgroundColor: cfg.bg, color: cfg.color,
      borderRadius: '20px', padding: '4px 10px',
      fontSize: '12px', fontWeight: '700',
    }}>
      {cfg.emoji} {cfg.label}
    </span>
  )
}
