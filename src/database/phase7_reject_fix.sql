-- ============================================================
-- Smart Dhalao Driver App — Phase 7: REJECT WORKFLOW FIX
-- ROOT CAUSE: trg_reassign_on_reject was calling 
--   create_assignment_for_dhalao() on every rejection,
--   creating a BRAND NEW assignment from scratch and selecting
--   Driver A again (the nearest). Queue was never used.
--
-- FIX: Permanently destroy trg_reassign_on_reject.
--   assignNextNearestDriver() is the ONLY engine now.
--   The frontend reject button already calls it correctly.
-- ============================================================

-- STEP 1: PERMANENTLY DROP THE BAD TRIGGER AND FUNCTION
-- This trigger was causing a loop: rejection → create new assignment → Driver A again
DROP TRIGGER IF EXISTS trg_reassign_on_reject ON notifications;
DROP TRIGGER IF EXISTS trg_reassign_on_reject ON assignments;
DROP FUNCTION IF EXISTS trg_fn_reassign_on_reject() CASCADE;

-- Also verify: Drop the trg_driver_available trigger to prevent 
-- it from re-creating assignments through create_assignment_for_dhalao
-- when a driver's status changes back to 'available' during the chain.
DROP TRIGGER IF EXISTS trg_driver_available ON drivers;
DROP FUNCTION IF EXISTS trg_fn_driver_available() CASCADE;


-- STEP 2: UPDATE create_assignment_for_dhalao so it ONLY runs on new Dhalao threshold crossings.
-- Add a hardened guard: if ANY assignment for this dhalao is not completed (pending/rejected/expired/accepted/arrived), 
-- check for an existing queue and simply call assignNextNearestDriver instead.
CREATE OR REPLACE FUNCTION create_assignment_for_dhalao(p_dhalao_id UUID)
RETURNS VOID 
SECURITY DEFINER
AS $$
DECLARE
  v_dhalao      dhalaos%ROWTYPE;
  v_assign_id   UUID;
  v_count       INT := 0;
BEGIN
  SELECT * INTO v_dhalao FROM dhalaos WHERE id = p_dhalao_id;

  -- Hard guard: If there is an ACTIVE assignment (even rejected/pending chain), 
  -- just call assignNextNearestDriver on that assignment instead.
  -- NOTE: assignments table has NO created_at column; use assigned_at instead.
  SELECT id INTO v_assign_id FROM assignments
  WHERE dhalao_id = p_dhalao_id 
    AND status NOT IN ('completed') -- any non-completed assignment exists
  ORDER BY assigned_at DESC
  LIMIT 1;

  IF v_assign_id IS NOT NULL THEN
    -- An assignment chain already exists. Call the engine to advance the queue.
    INSERT INTO automation_logs (assignment_id, status)
    VALUES (v_assign_id, 'create_assignment_for_dhalao: chain exists, calling assignNextNearestDriver');
    PERFORM assignNextNearestDriver(v_assign_id);
    RETURN;
  END IF;

  -- No assignment exists at all → create a fresh one (e.g., Dhalao just crossed 80%)
  INSERT INTO automation_logs (dhalao_name, fill_level, status)
  VALUES (v_dhalao.dhalao_name, v_dhalao.fill_level, 'Assignment Created (fresh)');

  INSERT INTO assignments (dhalao_id, status, assigned_at)
  VALUES (p_dhalao_id, 'pending', NOW())
  RETURNING id INTO v_assign_id;

  -- Build fresh queue from all currently available drivers
  INSERT INTO assignment_queues (assignment_id, driver_id, distance_km, queue_order)
  SELECT 
    v_assign_id, 
    d.id, 
    ROUND(haversine_km(
      COALESCE((SELECT latitude FROM driver_locations WHERE driver_id = d.id LIMIT 1), d.latitude, 0.0),
      COALESCE((SELECT longitude FROM driver_locations WHERE driver_id = d.id LIMIT 1), d.longitude, 0.0),
      v_dhalao.latitude, v_dhalao.longitude
    )::NUMERIC, 3) AS dist,
    ROW_NUMBER() OVER (ORDER BY haversine_km(
      COALESCE((SELECT latitude FROM driver_locations WHERE driver_id = d.id LIMIT 1), d.latitude, 0.0),
      COALESCE((SELECT longitude FROM driver_locations WHERE driver_id = d.id LIMIT 1), d.longitude, 0.0),
      v_dhalao.latitude, v_dhalao.longitude
    ) ASC) AS q_order
  FROM drivers d
  WHERE d.status = 'available';

  GET DIAGNOSTICS v_count = ROW_COUNT;
  
  INSERT INTO automation_logs (dhalao_name, assignment_id, status)
  VALUES (v_dhalao.dhalao_name, v_assign_id, 'Queue Built: ' || v_count || ' drivers');

  PERFORM assignNextNearestDriver(v_assign_id);
END;
$$ LANGUAGE plpgsql;


-- STEP 3: Ensure assignNextNearestDriver marks the CURRENT queue entry as 'rejected'
-- before moving to the next one, so we never revisit a rejected driver.
-- (This was already correct in phase6, but we add a reject marker step)
CREATE OR REPLACE FUNCTION assignNextNearestDriver(p_assignment_id UUID)
RETURNS VOID 
SECURITY DEFINER
AS $$
DECLARE
  v_assignment  assignments%ROWTYPE;
  v_dhalao      dhalaos%ROWTYPE;
  v_next_queue  assignment_queues%ROWTYPE;
  v_msg         TEXT;
BEGIN
  INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, 'assignNextNearestDriver() called');

  -- Fetch assignment
  SELECT * INTO v_assignment FROM assignments WHERE id = p_assignment_id;
  IF NOT FOUND THEN
    INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, 'Error: Assignment not found');
    RETURN;
  END IF;

  -- Stop if assignment is already finalized
  IF v_assignment.status IN ('completed', 'accepted', 'arrived') THEN
    INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, 'STOP: Assignment is ' || v_assignment.status || ', no reassignment needed');
    RETURN;
  END IF;

  SELECT * INTO v_dhalao FROM dhalaos WHERE id = v_assignment.dhalao_id;

  -- Mark the currently-notified driver as rejected/expired in the queue 
  -- (whichever applies, so we skip them next time)
  UPDATE assignment_queues 
  SET status = CASE 
    WHEN status = 'notified' THEN 'rejected'
    ELSE status
  END
  WHERE assignment_id = p_assignment_id AND status = 'notified';

  -- Find the next PENDING driver in the existing queue who is still available
  SELECT aq.* INTO v_next_queue
  FROM assignment_queues aq
  JOIN drivers d ON d.id = aq.driver_id
  WHERE aq.assignment_id = p_assignment_id
    AND aq.status = 'pending'
    AND d.status = 'available'
  ORDER BY aq.queue_order ASC
  LIMIT 1;

  -- No more drivers in queue
  IF v_next_queue.id IS NULL THEN
    UPDATE assignments SET status = 'expired' WHERE id = p_assignment_id;
    UPDATE dhalaos SET status = 'waiting_for_driver' WHERE id = v_assignment.dhalao_id;
    INSERT INTO automation_logs (dhalao_name, fill_level, status)
    VALUES (v_dhalao.dhalao_name, v_dhalao.fill_level, 'All drivers exhausted. No driver available.');
    RETURN;
  END IF;

  INSERT INTO automation_logs (assignment_id, driver_id, status) 
  VALUES (p_assignment_id, v_next_queue.driver_id, 'Next driver selected (Queue Order: ' || v_next_queue.queue_order || ')');

  -- Mark this driver as notified in the queue
  UPDATE assignment_queues SET status = 'notified' WHERE id = v_next_queue.id;

  -- Update assignment to point to new driver
  UPDATE assignments 
  SET driver_id = v_next_queue.driver_id, 
      status = 'pending', 
      assigned_at = NOW(), 
      distance_km = v_next_queue.distance_km
  WHERE id = p_assignment_id;

  -- Build message
  v_msg := 'Dhalao at ' || COALESCE(v_dhalao.address, 'Unknown location') 
         || ' needs collection. Fill level: ' || v_dhalao.fill_level || '%';

  -- Insert 5-minute notification for the next driver
  INSERT INTO notifications
    (driver_id, dhalao_id, assignment_id, title, message, status, expires_at, is_read)
  VALUES
    (v_next_queue.driver_id, v_assignment.dhalao_id, p_assignment_id,
     'New Assignment', v_msg, 'pending',
     NOW() + INTERVAL '5 minutes', FALSE);

  INSERT INTO automation_logs (assignment_id, driver_id, status) VALUES (p_assignment_id, v_next_queue.driver_id, 'Notification inserted → Realtime broadcast sent');

END;
$$ LANGUAGE plpgsql;


-- STEP 4: Add back a safe trg_driver_available that ONLY fires for fresh 
-- 'waiting_for_driver' dhalaos (no existing pending/rejected chain)
CREATE OR REPLACE FUNCTION trg_fn_driver_available()
RETURNS TRIGGER AS $$
DECLARE
  v_dhalao_id UUID;
  v_assign_id UUID;
BEGIN
  IF NEW.status = 'available' AND OLD.status != 'available' THEN
    FOR v_dhalao_id IN
      SELECT id FROM dhalaos WHERE status = 'waiting_for_driver' AND fill_level >= 80
    LOOP
      -- Only create a fresh assignment if no assignment chain exists
      SELECT id INTO v_assign_id 
      FROM assignments 
      WHERE dhalao_id = v_dhalao_id AND status NOT IN ('completed')
      LIMIT 1;

      IF v_assign_id IS NULL THEN
        -- No existing chain, create fresh
        PERFORM create_assignment_for_dhalao(v_dhalao_id);
      ELSE
        -- Existing chain: advance to next driver
        PERFORM assignNextNearestDriver(v_assign_id);
      END IF;
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_driver_available ON drivers;
CREATE TRIGGER trg_driver_available
  AFTER UPDATE OF status ON drivers
  FOR EACH ROW
  EXECUTE FUNCTION trg_fn_driver_available();


-- VERIFICATION QUERIES (run these after the script to confirm your DB state):
-- SELECT trigger_name, event_object_table, action_statement 
-- FROM information_schema.triggers WHERE trigger_schema = 'public';
-- 
-- Expected: trg_reassign_on_reject should NOT appear in results.
-- Expected: trg_auto_assign and trg_driver_available SHOULD appear.
