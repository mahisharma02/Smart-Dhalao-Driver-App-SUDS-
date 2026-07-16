-- phase12_workflow_fix.sql
-- Completes the removal of the 'notifications' table logic and ensures
-- the Driver App directly hooks into the 'assignments' table.

-- 1. Redefine assignNextNearestDriver
CREATE OR REPLACE FUNCTION assignNextNearestDriver(p_assignment_id UUID)
RETURNS VOID 
SECURITY DEFINER
AS $$
DECLARE
  v_assignment  assignments%ROWTYPE;
  v_dhalao      dhalaos%ROWTYPE;
  v_next_queue  assignment_queues%ROWTYPE;
  v_new_assignment_id UUID;
BEGIN
  INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, 'assignNextNearestDriver() called');

  -- Fetch assignment
  SELECT * INTO v_assignment FROM assignments WHERE id = p_assignment_id;
  IF NOT FOUND THEN
    INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, 'Error: Assignment not found');
    RETURN;
  END IF;

  -- Stop if assignment is already finalized (only pending, rejected, expired should proceed)
  IF v_assignment.status IN ('completed', 'accepted', 'arrived') THEN
    INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, 'STOP: Assignment is ' || v_assignment.status || ', no reassignment needed');
    RETURN;
  END IF;

  SELECT * INTO v_dhalao FROM dhalaos WHERE id = v_assignment.dhalao_id;

  -- Mark the currently-notified driver as rejected/expired in the queue 
  UPDATE assignment_queues 
  SET status = CASE 
      WHEN v_assignment.status = 'expired' THEN 'expired'
      ELSE 'rejected' 
    END
  WHERE assignment_id = p_assignment_id AND status = 'notified';

  -- Fetch next available driver from queue
  SELECT * INTO v_next_queue 
  FROM assignment_queues 
  WHERE assignment_id = p_assignment_id AND status = 'pending'
  ORDER BY queue_order ASC 
  LIMIT 1;

  -- No more drivers in queue
  IF v_next_queue.id IS NULL THEN
    UPDATE assignments SET status = 'expired' WHERE id = p_assignment_id;
    UPDATE dhalaos SET status = 'waiting_for_driver' WHERE id = v_assignment.dhalao_id;
    INSERT INTO automation_logs (dhalao_name, fill_level, status)
    VALUES (v_dhalao.dhalao_name, v_dhalao.fill_level, 'All drivers exhausted. No driver available.');
    RETURN;
  END IF;
  
  UPDATE assignment_queues SET status = 'notified' WHERE id = v_next_queue.id;

  -- If this is the very first assignment (no driver assigned yet), update it directly.
  IF v_assignment.driver_id IS NULL THEN
    UPDATE assignments 
    SET driver_id = v_next_queue.driver_id, 
        status = 'pending', 
        assigned_at = NOW(), 
        distance_km = v_next_queue.distance_km
    WHERE id = p_assignment_id;

    v_new_assignment_id := p_assignment_id;
  ELSE
    -- If a driver already had it (and rejected/expired it), create a NEW assignment row.
    -- This preserves the history of the rejected assignment for the previous driver.
    INSERT INTO assignments (dhalao_id, driver_id, status, assigned_at, distance_km)
    VALUES (v_assignment.dhalao_id, v_next_queue.driver_id, 'pending', NOW(), v_next_queue.distance_km)
    RETURNING id INTO v_new_assignment_id;

    -- Move the remaining queue to the new assignment
    UPDATE assignment_queues 
    SET assignment_id = v_new_assignment_id
    WHERE assignment_id = p_assignment_id AND status IN ('pending', 'notified');
    
    INSERT INTO automation_logs (assignment_id, status) 
    VALUES (p_assignment_id, 'Chain advanced: moved remaining queue to new assignment ' || v_new_assignment_id);
  END IF;

  -- Crucially, update the new driver's status to 'assigned'
  UPDATE drivers SET status = 'assigned' WHERE id = v_next_queue.driver_id;

  -- No longer inserting into 'notifications' since the app uses 'assignments' directly.
END;
$$ LANGUAGE plpgsql;


-- 2. Implement check_expired_assignments (Replacing check_expired_notifications)
CREATE OR REPLACE FUNCTION check_expired_assignments()
RETURNS VOID
SECURITY DEFINER
AS $$
DECLARE
  r RECORD;
BEGIN
  -- Loop through all pending assignments that have expired (older than 5 minutes)
  FOR r IN 
    SELECT * FROM assignments 
    WHERE status = 'pending' AND assigned_at <= (NOW() - INTERVAL '5 minutes')
  LOOP
    -- 1. Mark as expired
    UPDATE assignments SET status = 'expired' WHERE id = r.id;
    
    -- 2. Ensure driver is marked available again if they were assigned
    UPDATE drivers SET status = 'available' WHERE id = r.driver_id AND status = 'assigned';
    
    -- 3. Log
    INSERT INTO automation_logs (assignment_id, driver_id, dhalao_id, status)
    VALUES (r.id, r.driver_id, r.dhalao_id, 'expired (auto)');
    
    -- 4. Call engine to reassign
    PERFORM assignNextNearestDriver(r.id);
  END LOOP;
END;
$$ LANGUAGE plpgsql;


-- 3. Unschedule old cron and schedule new one
DO $$
BEGIN
  BEGIN
    PERFORM cron.unschedule('check_expired_notifications_job');
    PERFORM cron.schedule('check_expired_assignments_job', '* * * * *', 'SELECT check_expired_assignments();');
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'pg_cron not enabled or accessible. Timeout must be run manually or triggered another way.';
  END;
END $$;
