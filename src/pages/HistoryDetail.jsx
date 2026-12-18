import React, { useEffect, useState, useContext } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { AppContext } from '../App'
import { supabase } from '../supabase/client'
import { ProofImage } from '../components/ProofImage'
import { LoadingSpinner } from '../components/LoadingSpinner'
import { ArrowLeft, MapPin, Clock, CheckCircle2, Image as ImageIcon } from 'lucide-react'
import { formatDate, formatTime } from '../utils/formatters'
import { formatDistance } from '../services/DistanceCalculator'

export const HistoryDetail = () => {
  const { id } = useParams()
  const navigate = useNavigate()
  const { t, driver } = useContext(AppContext)
  
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setData(null)
    async function load() {
      if (!id || !driver?.id) return
      
      const { data: assignmentData, error } = await supabase
        .from('assignments')
        .select(`
          *,
          dhalaos (*),
          collection_proofs (*)
        `)
        .eq('id', id)
        .eq('driver_id', driver.id)
        .single()

      if (cancelled) return
      if (!error && assignmentData) {
        setData(assignmentData)
      }
      setLoading(false)
    }
    load().catch(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [id, driver?.id])

  if (loading) return <div style={{ height: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><LoadingSpinner /></div>
  if (!data) return <div style={{ padding: '24px', textAlign: 'center' }}>Not found</div>

  const dhalao = data.dhalaos
  const proof = data.collection_proofs?.[0]

  const getStatusDetails = (status) => {
    if (!status) return { label: "Unknown", bgColor: "#F3F4F6", iconColor: "#6B7280" };
    switch (status.toUpperCase()) {
      case "PENDING": return { label: "Pending", bgColor: "#FEF3C7", iconColor: "#B45309" };
      case "ACCEPTED": return { label: "Accepted", bgColor: "#DBEAFE", iconColor: "#1D4ED8" };
      case "COMPLETED": return { label: "Completed", bgColor: "#DCFCE7", iconColor: "#153010" };
      case "REJECTED": return { label: "Rejected", bgColor: "#FEE2E2", iconColor: "#B91C1C" };
      case "EXPIRED": return { label: "Expired", bgColor: "#F3F4F6", iconColor: "#6B7280" };
      case "CANCELLED": return { label: "Cancelled", bgColor: "#E5E7EB", iconColor: "#374151" };
      default: return { label: "Unknown", bgColor: "#F3F4F6", iconColor: "#6B7280" };
    }
  }

  const statusInfo = getStatusDetails(data.status)
  const statusLabelKey = statusInfo.label.toLowerCase()
  const finalStatusLabel = t && t(statusLabelKey) !== statusLabelKey ? t(statusLabelKey) : statusInfo.label

  return (
    <div style={{ minHeight: '100dvh', backgroundColor: '#FFFFFF', display: 'flex', flexDirection: 'column' }}>
      <div style={{ position: 'sticky', top: 0, backgroundColor: '#FFFFFF', zIndex: 10, padding: '12px', paddingTop: 'max(env(safe-area-inset-top), 12px)', borderBottom: '1px solid #F3F4F6', display: 'flex', alignItems: 'center', gap: '16px' }}>
        <button
          onClick={() => navigate('/history')}
          style={{ width: '40px', height: '40px', borderRadius: '12px', backgroundColor: '#F3F4F6', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        >
          <ArrowLeft size={20} color="#1F2937" />
        </button>
        <h1 style={{ fontSize: '18px', fontWeight: '700', color: '#1F2937', margin: 0 }}>{t('tripDetails')}</h1>
      </div>

      <div style={{ padding: '20px' }}>
        {/* Status Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '24px' }}>
          <div style={{ width: '48px', height: '48px', borderRadius: '50%', backgroundColor: statusInfo.bgColor, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {data.status?.toUpperCase() === 'COMPLETED' ? <CheckCircle2 size={24} color={statusInfo.iconColor} /> : <Clock size={24} color={statusInfo.iconColor} />}
          </div>
          <div>
            <h2 style={{ fontSize: '20px', fontWeight: '800', color: '#1F2937', margin: 0 }}>{dhalao?.dhalao_name}</h2>
            <p style={{ fontSize: '14px', color: '#6B7280', margin: 0 }}>{finalStatusLabel}</p>
          </div>
        </div>

        {/* Info Blocks */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          
          <DetailBlock icon={<MapPin size={18} />} title={t('location')} content={dhalao?.address} />
          
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
            <DetailBlock icon={<Clock size={18} />} title={t('assignedAt')} content={`${formatDate(data.assigned_at)} \n ${formatTime(data.assigned_at)}`} />
            <DetailBlock icon={<CheckCircle2 size={18} />} title={t('completedAt')} content={data.completed_at ? `${formatDate(data.completed_at)} \n ${formatTime(data.completed_at)}` : '—'} />
          </div>

          <DetailBlock icon={<MapPin size={18} />} title={t('distance')} content={formatDistance(data.distance_km)} />

          {/* Photo Proof Section */}
          {proof && (
            <div style={{ marginTop: '8px', borderTop: '1px solid #F3F4F6', paddingTop: '20px' }}>
              <h3 style={{ fontSize: '16px', fontWeight: '700', color: '#1F2937', margin: '0 0 16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <ImageIcon size={20} color="#2563EB" />
                {t('collectionProof')}
              </h3>
              
              <div style={{ borderRadius: '16px', overflow: 'hidden', backgroundColor: '#F8F9FA', border: '1px solid #E5E7EB', marginBottom: '16px' }}>
                <ProofImage value={proof.photo_url} alt="Proof" style={{ width: '100%', height: 'auto', display: 'block' }} />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div style={{ backgroundColor: '#F8F9FA', padding: '12px', borderRadius: '12px' }}>
                  <p style={{ fontSize: '11px', color: '#9CA3AF', fontWeight: '600', margin: '0 0 4px', textTransform: 'uppercase' }}>{t('uploadTime')}</p>
                  <p style={{ fontSize: '14px', color: '#1F2937', fontWeight: '600', margin: 0 }}>{formatTime(proof.uploaded_at)}</p>
                </div>
                <div style={{ backgroundColor: '#F8F9FA', padding: '12px', borderRadius: '12px' }}>
                  <p style={{ fontSize: '11px', color: '#9CA3AF', fontWeight: '600', margin: '0 0 4px', textTransform: 'uppercase' }}>{t('verificationStatus')}</p>
                  <p style={{ fontSize: '14px', color: proof.verification_status === 'verified' ? '#153010' : '#F59E0B', fontWeight: '700', margin: 0, textTransform: 'capitalize' }}>
                    {proof.verification_status}
                  </p>
                </div>
              </div>
              
              <div style={{ marginTop: '12px', backgroundColor: '#F8F9FA', padding: '12px', borderRadius: '12px' }}>
                <p style={{ fontSize: '11px', color: '#9CA3AF', fontWeight: '600', margin: '0 0 4px', textTransform: 'uppercase' }}>{t('gpsCoordinates')}</p>
                <p style={{ fontSize: '13px', color: '#4B5563', fontWeight: '500', margin: 0, fontFamily: 'monospace' }}>
                  {proof.latitude?.toFixed(5)}, {proof.longitude?.toFixed(5)}
                </p>
              </div>

            </div>
          )}

        </div>
      </div>
    </div>
  )
}

const DetailBlock = ({ icon, title, content }) => (
  <div style={{ display: 'flex', gap: '12px' }}>
    <div style={{ width: '36px', height: '36px', borderRadius: '10px', backgroundColor: '#F3F4F6', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#6B7280', flexShrink: 0 }}>
      {icon}
    </div>
    <div>
      <p style={{ fontSize: '12px', color: '#9CA3AF', fontWeight: '500', margin: '0 0 2px' }}>{title}</p>
      <p style={{ fontSize: '15px', color: '#1F2937', fontWeight: '600', margin: 0, whiteSpace: 'pre-line' }}>{content}</p>
    </div>
  </div>
)
