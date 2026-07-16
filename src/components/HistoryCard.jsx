import React from 'react'
import { formatDate, formatTime } from '../utils/formatters'
import { MapPin, Clock, CheckCircle } from 'lucide-react'

const getStatusDetails = (status) => {
  if (!status) return { label: "Unknown", colorClass: "bg-gray-100 text-gray-600" };
  switch (status.toUpperCase()) {
    case "PENDING":
      return { label: "Pending", colorClass: "bg-yellow-100 text-yellow-700" };
    case "ACCEPTED":
      return { label: "Accepted", colorClass: "bg-blue-100 text-blue-700" };
    case "COMPLETED":
      return { label: "Completed", colorClass: "bg-green-100 text-green-700" };
    case "REJECTED":
      return { label: "Rejected", colorClass: "bg-red-100 text-red-700" };
    case "EXPIRED":
      return { label: "Expired", colorClass: "bg-gray-100 text-gray-500" };
    case "CANCELLED":
      return { label: "Cancelled", colorClass: "bg-gray-700 text-white" };
    default:
      return { label: "Unknown", colorClass: "bg-gray-100 text-gray-600" };
  }
};

export const HistoryCard = ({ assignment, t }) => {
  const { status, assigned_at, completed_at, distance_km, dhalaos } = assignment
  const dhalaoName = dhalaos?.dhalao_name ?? dhalaos?.name ?? t('na')
  const dhalaoAddress = dhalaos?.address ?? ''
  const { label, colorClass } = getStatusDetails(status)
  
  // Use translation if available, fallback to label
  const statusLabelKey = label.toLowerCase()
  const statusLabel = t && t(statusLabelKey) !== statusLabelKey ? t(statusLabelKey) : label


  return (
    <div className="bg-card rounded-2xl border border-border shadow-sm p-4 flex flex-col gap-3">
      <div className="flex justify-between items-start">
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-accent flex items-center justify-center shrink-0">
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
