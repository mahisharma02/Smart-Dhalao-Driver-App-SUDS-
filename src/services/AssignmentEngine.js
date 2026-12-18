import { supabase } from '../supabase/client'

// ── Automation Log ─────────────────────────────────────────────

// automation_logs columns: id, dhalao_name, fill_level, driver_id,
//   distance_km, assignment_id, notification_id, status, created_at
export async function insertAutomationLog(status, {
  dhalaoName = null,
  fillLevel = null,
  driverId = null,
  distanceKm = null,
  assignmentId = null,
  notificationId = null
} = {}) {
  const { error } = await supabase.from('automation_logs').insert({
    dhalao_name:     dhalaoName,
    fill_level:      fillLevel,
    driver_id:       driverId,
    distance_km:     distanceKm,
    assignment_id:   assignmentId,
    notification_id: notificationId,
    status:          status,
  })
  if (error) {
    console.error('[AutomationLog]', status, error.message)
    return { error }
  }
  return { error: null }
}

// ── Accept ─────────────────────────────────────────────────────

async function respondToAssignment(assignmentId, notificationId, accept) {
  try {
    const { data, error } = await supabase.rpc('respond_to_assignment', {
      p_assignment_id: assignmentId,
      p_notification_id: notificationId,
      p_accept: accept,
    })
    if (error) return { error }
    if (!data?.success) return { error: { message: data?.error || 'Assignment response failed.' } }
    return { error: null }
  } catch (error) {
    return { error }
  }
}

export function acceptAssignment(assignmentId, notificationId) {
  return respondToAssignment(assignmentId, notificationId, true)
}

export function rejectAssignment(assignmentId, notificationId) {
  return respondToAssignment(assignmentId, notificationId, false)
}

// ── Expire (countdown = 0) ─────────────────────────────────────

export async function expireAssignment(assignmentId, notificationId, driverId, dhalaoId) {
  try {
    console.log(`[AUDIT] [Expire] Assignment ${assignmentId} (Notif: ${notificationId}) expired for Driver ${driverId}`)
    
    // 1. Mark notification as expired
    const { error: nErr } = await supabase
      .from('notifications')
      .update({ status: 'expired' })
      .eq('id', notificationId)
    if (nErr) console.error('[AUDIT] [Expire] notification update failed', nErr.message);

    // 2. Update assignment status to expired
    const { error: aErr } = await supabase
      .from('assignments')
      .update({ status: 'expired' })
      .eq('id', assignmentId)
    if (aErr) { console.error('[AUDIT] [Expire] assignment update failed', aErr.message); }

    // 3. Insert automation log
    await insertAutomationLog('[Expire] Assignment expired', { driverId, assignmentId, notificationId })

    // 4. Call the reassignment RPC without waiting
    console.log(`[AUDIT] [Expire] Calling assignNextNearestDriver(${assignmentId})`)
    supabase.rpc('assignNextNearestDriver', { p_assignment_id: assignmentId }).then(({ error }) => {
      if (error) console.error('[AUDIT] [Expire] Reassignment RPC failed:', error.message)
      else console.log('[AUDIT] [Expire] Reassignment RPC executed successfully')
    })

    return { error: null }
  } catch (err) {
    console.error('[AUDIT] [AssignmentEngine] Exception in expireAssignment:', err)
    return { error: err }
  }
}

// ── Complete Trip (triggered by sensor drop, NOT manual) ───────

export async function completeTrip(assignmentId, driverId, dhalaoId) {
  // Legacy function. Use simulateCollectionCompleted instead.
  return { error: null }
}

// ── Navigation Started Log ─────────────────────────────────────

export async function logNavigationStarted(assignmentId, driverId, dhalaoId) {
  await insertAutomationLog('navigation_started', { dhalaoId, driverId, assignmentId })
}

// ── Arrived ─────────────────────────────────────────────────────

export async function markArrived(assignmentId, driverId, dhalaoId) {
  const { data, error } = await supabase
    .from('assignments')
    .update({ status: 'arrived' })
    .eq('id', assignmentId).eq('driver_id', driverId).eq('dhalao_id', dhalaoId)
    .in('status', ['accepted', 'arrived'])
    .select('id').maybeSingle()
  if (error) return { error }
  if (!data) return { error: { message: 'Assignment is no longer active.' } }
  await insertAutomationLog('[Arrived] Driver arrived', { driverId, assignmentId })
  return { error: null }
}

// ── Submit Proof ───────────────────────────────────────────────

export async function submitCollectionProof({ assignmentId, driverId, dhalaoId, photoUrl, latitude, longitude, distanceFromDhalao }) {
  const { data, error } = await supabase
    .from('collection_proofs')
    .insert({
      assignment_id: assignmentId,
      driver_id: driverId,
      dhalao_id: dhalaoId,
      photo_url: photoUrl,
      latitude,
      longitude,
      distance_from_dhalao: distanceFromDhalao,
      verification_status: 'uploaded',
    }).select('id, photo_url, verification_status').single()
    
  if (error) {
    console.error('[SubmitProof] error:', error.message)
    return { error }
  }

  await insertAutomationLog('proof_uploaded', { dhalaoId, driverId, assignmentId })
  return { data, error: null }
}

// ── Simulator (Phase 10 — Final) ──────────────────────────────

export async function simulateCollectionCompleted({ assignmentId, dhalaoId, driverId, distanceKm, fillLevelBefore, proofId, dhalaoName, notificationId }) {
  console.group('🚀 [COLLECTION COMPLETED]')
  console.log('Step 1: Button clicked')
  console.log('  Assignment ID:', assignmentId)
  console.log('  Driver ID:    ', driverId)
  console.log('  Dhalao ID:    ', dhalaoId)
  console.log('  Proof ID:     ', proofId || '(none)')
  console.log('  Fill before:  ', fillLevelBefore + '%')
  console.log('  Distance:     ', distanceKm, 'km')

  if (!proofId) return { error: { message: 'Upload collection proof before completing the trip.' } }

  if (!assignmentId || !driverId || !dhalaoId) {
    const msg = `Missing required IDs — assignmentId:${assignmentId} driverId:${driverId} dhalaoId:${dhalaoId}`
    console.error('Step 1 FAILED:', msg)
    console.groupEnd()
    return { error: { message: msg } }
  }

  console.log('Step 2: Calling complete_collection RPC...')

  const { data, error } = await supabase.rpc('complete_collection', {
    p_assignment_id: assignmentId,
    p_driver_id:     driverId,
    p_dhalao_id:     dhalaoId,
    p_proof_id:      proofId || null
  })

  if (error) {
    console.error('Step 2 FAILED — Supabase RPC error:')
    console.error('  code:   ', error.code)
    console.error('  message:', error.message)
    console.error('  details:', error.details)
    console.error('  hint:   ', error.hint)
    console.error('  full:   ', JSON.stringify(error, null, 2))
    console.groupEnd()
    return { error }
  }

  // The new function returns JSONB — check the success flag
  const result = data
  console.log('Step 3: RPC returned:', JSON.stringify(result, null, 2))

  if (result && result.success === false) {
    console.error('Step 3 FAILED — Backend returned error:', result.error)
    console.groupEnd()
    return { error: { message: result.error || 'Backend reported failure' } }
  }

  console.log('Step 4: ✅ Assignment:', assignmentId, '→ completed')
  console.log('Step 5: ✅ Driver:    ', driverId, '→ available')
  console.log('Step 6: ✅ Dhalao:   ', dhalaoName || dhalaoId, '→ 0%')
  console.log('Step 7: ✅ Realtime events will propagate to all clients')
  console.log('Step 8: ✅ Driver immediately eligible for next assignment')
  console.log('--- COLLECTION COMPLETED SUCCESSFULLY ---')
  console.groupEnd()

  return { data: result || true, error: null }
}

