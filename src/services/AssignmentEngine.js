import { supabase } from '../supabase/client'

// ── Automation Log ─────────────────────────────────────────────

export async function insertAutomationLog(status, { dhalaoName = 'Unknown', fillLevel = 0, driverId, distanceKm = 0, assignmentId, notificationId } = {}) {
  const { error } = await supabase.from('automation_logs').insert({
    dhalao_name: dhalaoName,
    fill_level: fillLevel,
    driver_id: driverId ?? null,
    distance_km: distanceKm,
    assignment_id: assignmentId ?? null,
    notification_id: notificationId ?? null,
    status: status,
    created_at: new Date().toISOString(),
  })
  if (error) {
    console.error('[AutomationLog]', status, error.message)
    return { error }
  }
  return { error: null }
}

// ── Accept ─────────────────────────────────────────────────────

export async function acceptAssignment(assignmentId, notificationId, driverId, dhalaoId) {
  const now = new Date().toISOString()

  // 1. Update assignment
  const { error: aErr } = await supabase
    .from('assignments')
    .update({ status: 'accepted', accepted_at: now })
    .eq('id', assignmentId)
  if (aErr) { console.error('[Accept] assignment:', aErr.message); return { error: aErr } }

  // 2. Update notification
  const { error: nErr } = await supabase
    .from('notifications')
    .update({ status: 'accepted', is_read: true })
    .eq('id', notificationId)
  if (nErr) console.error('[Accept] notification:', nErr.message)

  // 3. Update driver status
  const { error: dErr } = await supabase
    .from('drivers')
    .update({ status: 'busy' })
    .eq('id', driverId)
  if (dErr) console.error('[Accept] driver:', dErr.message)

  // 4. Log
  await insertAutomationLog('accepted', {
    dhalaoId, driverId, assignmentId,
    details: { accepted_at: now },
  })

  return { error: null }
}

// ── Reject ─────────────────────────────────────────────────────

export async function rejectAssignment(assignmentId, notificationId, driverId, dhalaoId) {
  console.log(`Reject button clicked`);
  
  // 1. Immediately mark notification as rejected
  console.log(`Updating notification...`);
  const { error: nErr } = await supabase
    .from('notifications')
    .update({ status: 'rejected' })
    .eq('id', notificationId)
  if (nErr) return console.error('Notification update failed', nErr.message);
  console.log(`Notification updated`);

  // 2. Update assignment status to rejected (required by user)
  console.log(`Updating assignment...`);
  const { error: aErr } = await supabase
    .from('assignments')
    .update({ status: 'rejected' })
    .eq('id', assignmentId)
  if (aErr) return console.error('Assignment update failed', aErr.message);
  console.log(`Assignment updated`);

  // 3. Insert automation log
  await insertAutomationLog('rejected', { dhalaoId, driverId, assignmentId })

  // 4. Call the reassignment RPC
  console.log(`Calling assignNextNearestDriver()`);
  const { error: rpcErr } = await supabase.rpc('assignNextNearestDriver', { p_assignment_id: assignmentId });
  if (rpcErr) {
    console.error('Reassignment RPC failed:', rpcErr.message);
  } else {
    console.log('Reassignment RPC executed successfully');
  }

  return { error: null }
}

// ── Expire (countdown = 0) ─────────────────────────────────────

export async function expireAssignment(assignmentId, notificationId, driverId, dhalaoId) {
  console.log(`[Expire] Notification ${notificationId} expired for assignment ${assignmentId} (Driver ${driverId})`)
  
  // 1. Immediately mark notification as expired
  const { error: nErr } = await supabase
    .from('notifications')
    .update({ status: 'expired' })
    .eq('id', notificationId)
  if (nErr) { console.error('[Expire] notification error:', nErr.message); return { error: nErr } }

  // 2. Insert automation log
  await insertAutomationLog('expired', { dhalaoId, driverId, assignmentId })

  // 3. Call the reassignment RPC without waiting
  console.log(`[Expire] Calling assignNextNearestDriver(${assignmentId})`)
  supabase.rpc('assignNextNearestDriver', { p_assignment_id: assignmentId }).then(({ error }) => {
    if (error) console.error('[Expire] Reassignment RPC failed:', error.message)
    else console.log('[Expire] Reassignment RPC executed successfully')
  })

  return { error: null }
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
  // Update assignment status to 'arrived' so backend knows we're waiting for proof
  const { error } = await supabase
    .from('assignments')
    .update({ status: 'arrived' })
    .eq('id', assignmentId)
    
  if (error) console.error('[Arrived] assignment update error:', error.message)

  await insertAutomationLog('arrived', { dhalaoId, driverId, assignmentId })
  return { error }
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
    })
    
  if (error) {
    console.error('[SubmitProof] error:', error.message)
    return { error }
  }

  await insertAutomationLog('proof_uploaded', { dhalaoId, driverId, assignmentId })
  return { data, error: null }
}

// ── Simulator (Phase 2.5 Demo) ─────────────────────────────────

export async function simulateCollectionCompleted({ assignmentId, dhalaoId, driverId, distanceKm, fillLevelBefore, proofId, dhalaoName, notificationId }) {
  console.log('--- COLLECTION COMPLETED INITIATED ---')
  console.log('Button Clicked')

  const { error } = await supabase.rpc('complete_collection', {
    p_assignment_id: assignmentId,
    p_driver_id: driverId,
    p_dhalao_id: dhalaoId,
    p_proof_id: proofId || null
  })

  if (error) {
    console.error('FAILED to complete collection:', error.message)
    return { error }
  }

  console.log('SUCCESS: Collection completed via backend RPC')
  console.log('--- COLLECTION COMPLETED SUCCESSFULLY ---')
  
  return { data: true, error: null }
}
