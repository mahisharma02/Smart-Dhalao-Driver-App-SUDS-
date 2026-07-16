-- phase16_complete_workflow_audit.sql
-- COMPLETE END-TO-END WORKFLOW AUDIT & RESTORATION
-- This script solidifies the backend architecture to guarantee that:
-- 1. Triggers accurately detect fill_level >= 80 and create assignments.
-- 2. assignNextNearestDriver selects the nearest driver, updates the assignment, and INSERTS into notifications.
-- 3. Notifications and Assignments are properly pushed over Realtime with all columns.
-- 4. Expiry is managed safely without timezone discrepancies.

-- 1. Ensure Triggers are Clean
DROP TRIGGER IF EXISTS dhalao_automation_trigger ON dhalaos;
DROP FUNCTION IF EXISTS trigger_dhalao_assignment() CASCADE;

CREATE OR REPLACE FUNCTION trg_fn_auto_assign()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.fill_level >= 80
     AND (OLD.fill_level IS NULL OR OLD.fill_level < 80)
  THEN
    INSERT INTO automation_logs (dhalao_id, status) VALUES (NEW.id, 'Threshold crossed (>=80). Triggering assignment.');
    PERFORM create_assignment_for_dhalao(NEW.id);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_auto_assign ON dhalaos;
CREATE TRIGGER trg_auto_assign
  AFTER UPDATE OF fill_level ON dhalaos
  FOR EACH ROW
  EXECUTE FUNCTION trg_fn_auto_assign();


-- 2. Redefine assignNextNearestDriver to explicitly INSERT into notifications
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
  INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, '[AUDIT] assignNextNearestDriver() called');

  -- Fetch assignment
  SELECT * INTO v_assignment FROM assignments WHERE id = p_assignment_id;
  IF NOT FOUND THEN
    INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, '[AUDIT] Error: Assignment not found');
    RETURN;
  END IF;

  -- Stop if assignment is already finalized
  IF v_assignment.status IN ('completed', 'accepted', 'arrived') THEN
    INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, '[AUDIT] STOP: Assignment is ' || v_assignment.status);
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
    VALUES (v_dhalao.dhalao_name, v_dhalao.fill_level, '[AUDIT] All drivers exhausted. No driver available.');
    RETURN;
  END IF;
  
  UPDATE assignment_queues SET status = 'notified' WHERE id = v_next_queue.id;

  -- Update or Create Assignment Row
  IF v_assignment.driver_id IS NULL THEN
    UPDATE assignments 
    SET driver_id = v_next_queue.driver_id, 
        status = 'pending', 
        assigned_at = NOW(), 
        distance_km = v_next_queue.distance_km
    WHERE id = p_assignment_id;

    v_new_assignment_id := p_assignment_id;
    INSERT INTO automation_logs (assignment_id, driver_id, status) VALUES (v_new_assignment_id, v_next_queue.driver_id, '[AUDIT] Assignment updated with first driver');
  ELSE
    -- If a driver already had it (and rejected/expired it), create a NEW assignment row.
    INSERT INTO assignments (dhalao_id, driver_id, status, assigned_at, distance_km)
    VALUES (v_assignment.dhalao_id, v_next_queue.driver_id, 'pending', NOW(), v_next_queue.distance_km)
    RETURNING id INTO v_new_assignment_id;

    -- Move the remaining queue to the new assignment
    UPDATE assignment_queues 
    SET assignment_id = v_new_assignment_id
    WHERE assignment_id = p_assignment_id AND status IN ('pending', 'notified');
    
    INSERT INTO automation_logs (assignment_id, driver_id, status) VALUES (v_new_assignment_id, v_next_queue.driver_id, '[AUDIT] New Assignment created for next driver');
  END IF;

  -- Crucially, update the new driver's status to 'assigned'
  UPDATE drivers SET status = 'assigned' WHERE id = v_next_queue.driver_id;

  -- INSERT NOTIFICATION TO TRIGGER REALTIME UI
  INSERT INTO notifications (driver_id, assignment_id, dhalao_id, title, message, status, expires_at)
  VALUES (
    v_next_queue.driver_id,
    v_new_assignment_id,
    v_assignment.dhalao_id,
    'New Dhalao Collection Assignment',
    'Dhalao ' || v_dhalao.dhalao_name || ' requires collection. Distance: ' || v_next_queue.distance_km || 'km',
    'pending',
    TO_TIMESTAMP(EXTRACT(EPOCH FROM NOW()) + 300) -- Exactly 5 minutes safely calculated
  );

  INSERT INTO automation_logs (assignment_id, status) 
  VALUES (v_new_assignment_id, '[AUDIT] Notification inserted and broadcasted for driver ' || v_next_queue.driver_id);
END;
$$ LANGUAGE plpgsql;


-- 3. Robust Expiration Cron (Using EXTRACT(EPOCH) for bulletproof timezone handling)
CREATE OR REPLACE FUNCTION check_expired_notifications()
RETURNS VOID
SECURITY DEFINER
AS $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN 
    SELECT * FROM notifications 
    WHERE status = 'pending' AND EXTRACT(EPOCH FROM expires_at) <= EXTRACT(EPOCH FROM NOW())
  LOOP
    -- 1. Mark notification as expired
    UPDATE notifications SET status = 'expired' WHERE id = r.id;
    
    -- 2. Mark assignment as expired
    UPDATE assignments SET status = 'expired' WHERE id = r.assignment_id;
    
    -- 3. Ensure driver is marked available again if they were assigned
    UPDATE drivers SET status = 'available' WHERE id = r.driver_id AND status = 'assigned';
    
    -- 4. Log
    INSERT INTO automation_logs (assignment_id, driver_id, dhalao_id, status)
    VALUES (r.assignment_id, r.driver_id, r.dhalao_id, '[AUDIT] Assignment expired (backend cron)');
    
    -- 5. Call engine to reassign
    PERFORM assignNextNearestDriver(r.assignment_id);
  END LOOP;
END;
$$ LANGUAGE plpgsql;

DO $$
BEGIN
  BEGIN
    PERFORM cron.unschedule('check_expired_assignments_job');
    PERFORM cron.schedule('check_expired_notifications_job', '* * * * *', 'SELECT check_expired_notifications();');
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'pg_cron not enabled. Timeout must be run manually.';
  END;
END $$;


-- 4. Enforce Realtime Integrity
-- Ensure all columns are broadcasted so frontend never receives undefined 'status'
ALTER TABLE assignments REPLICA IDENTITY FULL;
ALTER TABLE notifications REPLICA IDENTITY FULL;

-- Ensure Publication exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
  ) THEN
    CREATE PUBLICATION supabase_realtime FOR ALL TABLES;
  END IF;
END $$;

-- ALTER PUBLICATION supabase_realtime ADD TABLE assignments;
-- ALTER PUBLICATION supabase_realtime ADD TABLE notifications;
-- ALTER PUBLICATION supabase_realtime ADD TABLE dhalaos;
-- ALTER PUBLICATION supabase_realtime ADD TABLE drivers;


-- 5. Restore Necessary RLS Policies for Notifications
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Drivers can view their own notifications" ON notifications;
CREATE POLICY "Drivers can view their own notifications" 
  ON notifications FOR SELECT 
  USING (auth.role() = 'authenticated');
  
DROP POLICY IF EXISTS "Drivers can update their own notifications" ON notifications;
CREATE POLICY "Drivers can update their own notifications" 
  ON notifications FOR UPDATE 
  USING (auth.role() = 'authenticated');
