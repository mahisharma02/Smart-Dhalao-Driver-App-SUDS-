-- ============================================================
-- Smart Dhalao Driver App — Phase 4 Database Migration
-- (Backend-Driven Driver Assignment Engine)
-- ============================================================

-- Enable pg_cron (if not already enabled)
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- 1. Create Assignment Queues Table
CREATE TABLE IF NOT EXISTS assignment_queues (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  assignment_id UUID REFERENCES assignments(id) ON DELETE CASCADE,
  driver_id UUID REFERENCES drivers(id) ON DELETE CASCADE,
  distance_km NUMERIC(8,3) NOT NULL,
  queue_order INT NOT NULL,
  status TEXT DEFAULT 'pending', -- pending, notified, rejected, expired, accepted
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(assignment_id, driver_id)
);

ALTER TABLE assignment_queues ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_all_queues" ON assignment_queues;
CREATE POLICY "auth_all_queues" ON assignment_queues FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 2. Drop old triggers that might conflict
DROP TRIGGER IF EXISTS trg_reassign_on_reject ON notifications;
DROP TRIGGER IF EXISTS trg_reassign_on_reject ON assignments;
DROP FUNCTION IF EXISTS assign_next_nearest_driver(UUID);

-- 3. Core Engine: assignNextDriver
CREATE OR REPLACE FUNCTION assignNextDriver(p_assignment_id UUID)
RETURNS VOID 
SECURITY DEFINER
AS $$
DECLARE
  v_assignment  assignments%ROWTYPE;
  v_dhalao      dhalaos%ROWTYPE;
  v_next_queue  assignment_queues%ROWTYPE;
  v_msg         TEXT;
BEGIN
  INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, 'Calling assignNextDriver()');

  -- Fetch assignment
  SELECT * INTO v_assignment FROM assignments WHERE id = p_assignment_id;
  IF NOT FOUND THEN
    INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, 'failed: assignment not found');
    RETURN;
  END IF;

  -- If assignment is already completed or accepted, do nothing
  IF v_assignment.status IN ('completed', 'accepted', 'arrived') THEN
    INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, 'Assignment already ' || v_assignment.status);
    RETURN;
  END IF;

  SELECT * INTO v_dhalao FROM dhalaos WHERE id = v_assignment.dhalao_id;

  -- Find the next pending driver in the queue who is still available
  -- We lock the row to prevent race conditions
  SELECT aq.* INTO v_next_queue
  FROM assignment_queues aq
  JOIN drivers d ON d.id = aq.driver_id
  WHERE aq.assignment_id = p_assignment_id
    AND aq.status = 'pending'
    AND d.status = 'available'
  ORDER BY aq.queue_order ASC
  FOR UPDATE
  LIMIT 1;

  -- If no drivers available in queue
  IF v_next_queue.id IS NULL THEN
    UPDATE assignments SET status = 'expired' WHERE id = p_assignment_id;
    UPDATE dhalaos SET status = 'waiting_for_driver' WHERE id = v_assignment.dhalao_id;
    INSERT INTO automation_logs (dhalao_name, fill_level, status)
    VALUES (v_dhalao.dhalao_name, v_dhalao.fill_level, 'No Driver Available');
    RETURN;
  END IF;

  -- Update queue status to notified
  UPDATE assignment_queues SET status = 'notified' WHERE id = v_next_queue.id;

  -- Update assignment to point to new driver
  UPDATE assignments 
  SET driver_id = v_next_queue.driver_id, 
      status = 'pending', 
      assigned_at = NOW(), 
      distance_km = v_next_queue.distance_km
  WHERE id = p_assignment_id;

  -- Build message
  v_msg := 'Dhalao at ' || COALESCE(v_dhalao.address, 'Unknown location') || ' needs collection. Fill level: ' || v_dhalao.fill_level || '%';

  -- Create 5-minute notification
  INSERT INTO notifications
    (driver_id, dhalao_id, assignment_id, title, message, status, expires_at, is_read)
  VALUES
    (v_next_queue.driver_id, v_assignment.dhalao_id, p_assignment_id,
     'New Assignment', v_msg, 'pending',
     NOW() + INTERVAL '5 minutes', FALSE);

  -- Logs
  INSERT INTO automation_logs (dhalao_name, driver_id, assignment_id, status)
  VALUES (v_dhalao.dhalao_name, v_next_queue.driver_id, p_assignment_id, 'Driver ' || v_next_queue.queue_order || ' Notified');

END;
$$ LANGUAGE plpgsql;


-- 4. Initial Trigger: create_assignment_for_dhalao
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

  -- Guard: active assignment already exists
  IF EXISTS (
    SELECT 1 FROM assignments
    WHERE dhalao_id = p_dhalao_id AND status IN ('pending', 'accepted', 'arrived')
  ) THEN RETURN; END IF;

  INSERT INTO automation_logs (dhalao_name, fill_level, status)
  VALUES (v_dhalao.dhalao_name, v_dhalao.fill_level, 'Assignment Created');

  -- Create blank assignment (driver_id will be set by assignNextDriver)
  INSERT INTO assignments (dhalao_id, status, assigned_at)
  VALUES (p_dhalao_id, 'pending', NOW())
  RETURNING id INTO v_assign_id;

  -- Build queue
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
  VALUES (v_dhalao.dhalao_name, v_assign_id, 'Drivers Found: ' || v_count || ' | Queue Built');

  -- Trigger next driver
  PERFORM assignNextDriver(v_assign_id);

END;
$$ LANGUAGE plpgsql;


-- 5. Reject RPC
CREATE OR REPLACE FUNCTION reject_assignment(p_assignment_id UUID, p_notification_id UUID, p_driver_id UUID)
RETURNS VOID
SECURITY DEFINER
AS $$
BEGIN
  INSERT INTO automation_logs (assignment_id, driver_id, status) VALUES (p_assignment_id, p_driver_id, 'Reject Received');
  
  -- Update notification
  UPDATE notifications SET status = 'rejected' WHERE id = p_notification_id;
  
  -- Update queue
  UPDATE assignment_queues SET status = 'rejected' WHERE assignment_id = p_assignment_id AND driver_id = p_driver_id;
  
  -- Update assignment (trigger stats properly)
  UPDATE assignments SET status = 'rejected' WHERE id = p_assignment_id;

  -- Cascade
  PERFORM assignNextDriver(p_assignment_id);
END;
$$ LANGUAGE plpgsql;


-- 6. Accept RPC
CREATE OR REPLACE FUNCTION accept_assignment(p_assignment_id UUID, p_notification_id UUID, p_driver_id UUID)
RETURNS VOID
SECURITY DEFINER
AS $$
BEGIN
  -- Update notification
  UPDATE notifications SET status = 'accepted', is_read = true WHERE id = p_notification_id;
  
  -- Update queue
  UPDATE assignment_queues SET status = 'accepted' WHERE assignment_id = p_assignment_id AND driver_id = p_driver_id;
  
  -- Lock assignment
  UPDATE assignments SET status = 'accepted', driver_id = p_driver_id, accepted_at = NOW() WHERE id = p_assignment_id;
  
  -- Update driver
  UPDATE drivers SET status = 'busy' WHERE id = p_driver_id;

  -- Expire any OTHER pending notifications for this assignment (fail-safe)
  UPDATE notifications SET status = 'expired' WHERE assignment_id = p_assignment_id AND status = 'pending' AND id != p_notification_id;

  INSERT INTO automation_logs (assignment_id, driver_id, status) VALUES (p_assignment_id, p_driver_id, 'Accepted | Assignment Locked');
END;
$$ LANGUAGE plpgsql;


-- 7. Timeout Checker (Executed by pg_cron)
CREATE OR REPLACE FUNCTION check_expired_notifications()
RETURNS VOID
SECURITY DEFINER
AS $$
DECLARE
  r RECORD;
BEGIN
  -- Loop through all pending notifications that have expired
  FOR r IN 
    SELECT * FROM notifications 
    WHERE status = 'pending' AND expires_at <= NOW()
  LOOP
    INSERT INTO automation_logs (assignment_id, driver_id, status) VALUES (r.assignment_id, r.driver_id, 'Timer Expired (Backend)');
    
    -- Expire notification
    UPDATE notifications SET status = 'expired' WHERE id = r.id;
    
    -- Update queue
    UPDATE assignment_queues SET status = 'expired' WHERE assignment_id = r.assignment_id AND driver_id = r.driver_id;
    
    -- Update assignment
    UPDATE assignments SET status = 'expired' WHERE id = r.assignment_id;
    
    -- Cascade
    PERFORM assignNextDriver(r.assignment_id);
  END LOOP;
END;
$$ LANGUAGE plpgsql;


-- 8. Enable pg_cron schedule (Every minute)
-- We attempt to schedule the job. If cron isn't installed, it'll fail, but we catch it.
DO $$
BEGIN
  BEGIN
    PERFORM cron.schedule('check_expired_notifications_job', '* * * * *', 'SELECT check_expired_notifications();');
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'pg_cron not enabled or accessible. Timeout must be run manually or triggered another way.';
  END;
END $$;
