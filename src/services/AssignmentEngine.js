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
  try {
    const now = new Date().toISOString()
    console.log(`[AssignmentEngine] Accepting assignment ${assignmentId} for driver ${driverId}`)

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

    // 3. Update driver status to 'assigned'
    const { error: dErr } = await supabase
      .from('drivers')
      .update({ status: 'assigned' })
      .eq('id', driverId)
    if (dErr) console.error('[Accept] driver:', dErr.message)

    // 4. Log
    await insertAutomationLog('accepted', {
      dhalaoId, driverId, assignmentId, notificationId,
      details: { accepted_at: now },
    })

    console.log(`[AssignmentEngine] Assignment ACCEPTED successfully`)
    return { error: null }
  } catch (err) {
    console.error('[AssignmentEngine] Exception in acceptAssignment:', err)
    return { error: err }
  }
}

// ── Reject ─────────────────────────────────────────────────────

export async function rejectAssignment(assignmentId, notificationId, driverId, dhalaoId) {
  try {
    console.log(`[AssignmentEngine] Rejecting assignment ${assignmentId} for driver ${driverId}`);
    
    // 1. Mark notification as rejected
    console.log(`Updating notification...`);
    const { error: nErr } = await supabase
      .from('notifications')
      .update({ status: 'rejected' })
      .eq('id', notificationId)
    if (nErr) console.error('Notification update failed', nErr.message);
    
    // 2. Update assignment status to rejected (required by user)
    console.log(`Updating assignment...`);
    const { error: aErr } = await supabase
      .from('assignments')
      .update({ status: 'rejected' })
      .eq('id', assignmentId)
    if (aErr) return console.error('Assignment update failed', aErr.message);
    console.log(`Assignment updated`);

    // 3. Insert automation log
    await insertAutomationLog('rejected', { dhalaoId, driverId, assignmentId, notificationId })

    // 4. Call the reassignment RPC
    console.log(`Calling assignNextNearestDriver()`);
    const { error: rpcErr } = await supabase.rpc('assignNextNearestDriver', { p_assignment_id: assignmentId });
    if (rpcErr) {
      console.error('Reassignment RPC failed:', rpcErr.message);
    } else {
      console.log('Reassignment RPC executed successfully');
    }

    return { error: null }
  } catch (err) {
    console.error('[AssignmentEngine] Exception in rejectAssignment:', err)
    return { error: err }
  }
}

// ── Expire (countdown = 0) ─────────────────────────────────────

export async function expireAssignment(assignmentId, notificationId, driverId, dhalaoId) {
  try {
    console.log(`[Expire] Assignment ${assignmentId} expired for Driver ${driverId}`)
    
    // 1. Mark notification as expired
    const { error: nErr } = await supabase
      .from('notifications')
      .update({ status: 'expired' })
      .eq('id', notificationId)
    if (nErr) console.error('[Expire] notification update failed', nErr.message);

    // 2. Update assignment status to expired
    const { error: aErr } = await supabase
      .from('assignments')
      .update({ status: 'expired' })
      .eq('id', assignmentId)
    if (aErr) { console.error('[Expire] assignment update failed', aErr.message); }

    // 3. Insert automation log
    await insertAutomationLog('expired', { dhalaoId, driverId, assignmentId, notificationId })

    // 4. Call the reassignment RPC without waiting
    console.log(`[Expire] Calling assignNextNearestDriver(${assignmentId})`)
    supabase.rpc('assignNextNearestDriver', { p_assignment_id: assignmentId }).then(({ error }) => {
      if (error) console.error('[Expire] Reassignment RPC failed:', error.message)
      else console.log('[Expire] Reassignment RPC executed successfully')
    })

    return { error: null }
  } catch (err) {
    console.error('[AssignmentEngine] Exception in expireAssignment:', err)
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

