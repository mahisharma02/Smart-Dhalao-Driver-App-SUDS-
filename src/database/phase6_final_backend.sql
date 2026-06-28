-- ============================================================
-- Smart Dhalao Driver App — Phase 6 Database Migration
-- (Final Backend Source of Truth)
-- ============================================================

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

-- Drop potentially conflicting triggers
DROP TRIGGER IF EXISTS trg_reassign_on_reject ON notifications;
DROP TRIGGER IF EXISTS trg_reassign_on_reject ON assignments;


-- 2. Core Engine: assignNextNearestDriver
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

  -- If assignment is already completed or accepted, stop execution
  IF v_assignment.status IN ('completed', 'accepted', 'arrived') THEN
    INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, 'Error: Assignment is already ' || v_assignment.status);
    RETURN;
  END IF;

  SELECT * INTO v_dhalao FROM dhalaos WHERE id = v_assignment.dhalao_id;

  -- Find the next pending driver in the existing queue who is still available
  SELECT aq.* INTO v_next_queue
  FROM assignment_queues aq
  JOIN drivers d ON d.id = aq.driver_id
  WHERE aq.assignment_id = p_assignment_id
    AND aq.status = 'pending'
    AND d.status = 'available'
  ORDER BY aq.queue_order ASC
  LIMIT 1;

  -- If no drivers available in queue
  IF v_next_queue.id IS NULL THEN
    UPDATE assignments SET status = 'expired' WHERE id = p_assignment_id;
    UPDATE dhalaos SET status = 'waiting_for_driver' WHERE id = v_assignment.dhalao_id;
    INSERT INTO automation_logs (dhalao_name, fill_level, status)
    VALUES (v_dhalao.dhalao_name, v_dhalao.fill_level, 'Error: No available drivers found in queue');
    RETURN;
  END IF;

  INSERT INTO automation_logs (assignment_id, driver_id, status) 
  VALUES (p_assignment_id, v_next_queue.driver_id, 'Next driver found (Queue Order: ' || v_next_queue.queue_order || ')');

  -- Update queue status to notified
  UPDATE assignment_queues SET status = 'notified' WHERE id = v_next_queue.id;

  -- Update assignment to point to new driver
  UPDATE assignments 
  SET driver_id = v_next_queue.driver_id, 
      status = 'pending', 
      assigned_at = NOW(), 
      distance_km = v_next_queue.distance_km
  WHERE id = p_assignment_id;

  INSERT INTO automation_logs (assignment_id, driver_id, status) VALUES (p_assignment_id, v_next_queue.driver_id, 'Creating notification');

  -- Build message
  v_msg := 'Dhalao at ' || COALESCE(v_dhalao.address, 'Unknown location') || ' needs collection. Fill level: ' || v_dhalao.fill_level || '%';

  -- Create exact 5-minute notification
  INSERT INTO notifications
    (driver_id, dhalao_id, assignment_id, title, message, status, expires_at, is_read)
  VALUES
    (v_next_queue.driver_id, v_assignment.dhalao_id, p_assignment_id,
     'New Assignment', v_msg, 'pending',
     NOW() + INTERVAL '5 minutes', FALSE);

  INSERT INTO automation_logs (assignment_id, driver_id, status) VALUES (p_assignment_id, v_next_queue.driver_id, 'Notification inserted');
  INSERT INTO automation_logs (assignment_id, driver_id, status) VALUES (p_assignment_id, v_next_queue.driver_id, 'Realtime broadcast sent');

END;
$$ LANGUAGE plpgsql;


-- 3. Initial Trigger: create_assignment_for_dhalao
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

  -- Create blank assignment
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
  VALUES (v_dhalao.dhalao_name, v_assign_id, 'Drivers Found: ' || v_count || ' (Queue Built)');

  -- Trigger next driver
  PERFORM assignNextNearestDriver(v_assign_id);

END;
$$ LANGUAGE plpgsql;


-- 4. Collection Completion RPC (Issue 2)
CREATE OR REPLACE FUNCTION complete_collection(
  p_assignment_id UUID, 
  p_driver_id UUID, 
  p_dhalao_id UUID, 
  p_proof_id UUID DEFAULT NULL
)
RETURNS VOID
SECURITY DEFINER
AS $$
BEGIN
  -- 1. Update ONLY the assigned Dhalao
  UPDATE dhalaos 
  SET fill_level = 0, status = 'Empty', last_emptied = NOW() 
  WHERE id = p_dhalao_id;

  -- 2. Update Assignment
  UPDATE assignments 
  SET status = 'completed', completed_at = NOW() 
  WHERE id = p_assignment_id;

  -- 3. Update Driver (completed_jobs is handled by trg_fn_calculate_driver_stats in phase 3)
  UPDATE drivers 
  SET status = 'available' 
  WHERE id = p_driver_id;

  -- 4. Update Collection Proof (if provided)
  IF p_proof_id IS NOT NULL THEN
    UPDATE collection_proofs 
    SET verification_status = 'verified' 
    WHERE id = p_proof_id;
  END IF;

  -- 5. Update Dhalao History
  INSERT INTO dhalao_history (dhalao_id, fill_level) 
  VALUES (p_dhalao_id, 0);

  -- 6. Insert Automation Log
  INSERT INTO automation_logs (dhalao_name, driver_id, assignment_id, status)
  VALUES (
    (SELECT dhalao_name FROM dhalaos WHERE id = p_dhalao_id), 
    p_driver_id, 
    p_assignment_id, 
    'Backend confirmed completion'
  );

END;
$$ LANGUAGE plpgsql;
