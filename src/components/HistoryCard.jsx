import React from 'react'
import { formatDate, formatTime } from '../utils/formatters'
import { MapPin, Clock, CheckCircle } from 'lucide-react'

const STATUS_COLORS = {
  completed:   'bg-primary-light text-primary',
  pending:     'bg-yellow-100 text-yellow-700',
  accepted:    'bg-primary-light text-primary',
  in_progress: 'bg-primary-light text-primary',
  rejected:    'bg-red-100 text-red-700',
  expired:     'bg-gray-100 text-gray-700',
  cancelled:   'bg-red-100 text-red-700',
}

const STATUS_KEY_MAP = {
  completed: 'completed', pending: 'pending', accepted: 'accepted',
  in_progress: 'inProgress', rejected: 'rejected', expired: 'expired', cancelled: 'cancelled',
}

export const HistoryCard = ({ assignment, t }) => {
  const { status, assigned_at, completed_at, distance_km, dhalaos } = assignment
  const dhalaoName = dhalaos?.dhalao_name ?? dhalaos?.name ?? t('na')
  const dhalaoAddress = dhalaos?.address ?? ''
  const colorClass = STATUS_COLORS[status] ?? STATUS_COLORS.pending
  const statusLabel = t(STATUS_KEY_MAP[status] ?? status)

  return (
    <div className="bg-card rounded-2xl border border-border shadow-sm p-4 flex flex-col gap-3">
      <div className="flex justify-between items-start">
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-primary-light flex items-center justify-center shrink-0">
            <MapPin size={20} className="text-success" />
          </div>
          <div className="min-w-0">
            <div className="text-[15px] font-semibold text-text-main truncate">{dhalaoName}</div>
            {dhalaoAddress && <div className="text-[12px] text-text-muted truncate mt-0.5">{dhalaoAddress}</div>}
          </div>
        </div>
        <span className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold tracking-wide ${colorClass}`}>
          {statusLabel}
        </span>
      </div>

      <div className="flex gap-4 flex-wrap mt-1">
        <div className="flex items-center gap-1.5">
          <Clock size={14} className="text-text-muted opacity-70" />
          <span className="text-[13px] text-text-muted font-medium">{formatDate(assigned_at)}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Clock size={14} className="text-text-muted opacity-70" />
          <span className="text-[13px] text-text-muted font-medium">{formatTime(assigned_at)}</span>
        </div>
        {distance_km != null && (
          <div className="flex items-center gap-1.5">
            <MapPin size={14} className="text-text-muted opacity-70" />
            <span className="text-[13px] text-text-muted font-medium">{Number(distance_km).toFixed(1)} km</span>
          </div>
        )}
        {completed_at && (
          <div className="flex items-center gap-1.5">
            <CheckCircle size={14} className="text-success" />
            <span className="text-[13px] text-success font-medium">{formatTime(completed_at)}</span>
          </div>
        )}
      </div>
    </div>
  )
}
