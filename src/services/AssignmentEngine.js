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

export async function acceptAssignment(assignmentId, notificationId, driverId, dhalaoId) {
  try {
    const now = new Date().toISOString()
    console.log(`[AUDIT] [AssignmentEngine] Accepting assignment ${assignmentId} (Notif: ${notificationId}) for driver ${driverId}`)

    // 1. Update assignment
    const { data: accepted, error: aErr } = await supabase
      .from('assignments')
      .update({ status: 'accepted', accepted_at: now })
      .eq('id', assignmentId).eq('driver_id', driverId).eq('status', 'pending')
      .select('id').maybeSingle()
    if (aErr) { console.error('[AUDIT] [Accept] assignment error:', aErr.message); return { error: aErr } }

    if (!accepted) return { error: { message: 'Assignment is no longer pending.' } }

    // 2. Update notification
    const { error: nErr } = await supabase
      .from('notifications')
      .update({ status: 'accepted', is_read: true })
      .eq('id', notificationId)
    if (nErr) return { error: nErr }

    // 3. Update driver status to 'assigned' + availability_mode to 'busy'
    //    Phase 20: busy is set automatically on accept, cleared on complete.
    //    The DB trigger trg_restore_driver_on_completion relies on
    //    availability_mode='busy' to know it should restore to 'available'.
    const { error: dErr } = await supabase
      .from('drivers')
      .update({ status: 'assigned', availability_mode: 'busy' })
      .eq('id', driverId)
    if (dErr) return { error: dErr }

    // 4. Log (no dhalaoId/dhalaoName — we don't have it here, that's fine)
    await insertAutomationLog('[Accept] Assignment accepted', {
      driverId,
      assignmentId,
      notificationId,
    })

    console.log(`[AUDIT] [AssignmentEngine] Assignment ACCEPTED successfully`)
    return { error: null }
  } catch (err) {
    console.error('[AUDIT] [AssignmentEngine] Exception in acceptAssignment:', err)
    return { error: err }
  }
}

// ── Reject ─────────────────────────────────────────────────────

export async function rejectAssignment(assignmentId, notificationId, driverId, dhalaoId) {
  try {
    console.log(`[AUDIT] [AssignmentEngine] Rejecting assignment ${assignmentId} (Notif: ${notificationId}) for driver ${driverId}`);
    
    // 1. Mark notification as rejected
    console.log(`[AUDIT] Updating notification...`);
    const { error: nErr } = await supabase
      .from('notifications')
      .update({ status: 'rejected' })
      .eq('id', notificationId)
    if (nErr) return { error: nErr };
    
    // 2. Update assignment status to rejected (required by user)
    console.log(`[AUDIT] Updating assignment...`);
    const { error: aErr } = await supabase
      .from('assignments')
      .update({ status: 'rejected' })
      .eq('id', assignmentId)
    if (aErr) return { error: aErr };
    console.log(`[AUDIT] Assignment updated to rejected`);

    // 3. Insert automation log
    await insertAutomationLog('[Reject] Assignment rejected', { driverId, assignmentId, notificationId })

    // 4. Call the reassignment RPC
    console.log(`[AUDIT] Calling assignNextNearestDriver()`);
    const { error: rpcErr } = await supabase.rpc('assignNextNearestDriver', { p_assignment_id: assignmentId });
    if (rpcErr) {
      console.error('[AUDIT] Reassignment RPC failed:', rpcErr.message);
      return { error: rpcErr };
    } else {
      console.log('[AUDIT] Reassignment RPC executed successfully');
    }

    return { error: null }
  } catch (err) {
    console.error('[AUDIT] [AssignmentEngine] Exception in rejectAssignment:', err)
    return { error: err }
  }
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
  // Update assignment status to 'arrived' so backend knows we're waiting for proof
  const { error } = await supabase
    .from('assignments')
    .update({ status: 'arrived' })
    .eq('id', assignmentId)
    
  if (error) console.error('[Arrived] assignment update error:', error.message)

  await insertAutomationLog('[Arrived] Driver arrived', { driverId, assignmentId })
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

