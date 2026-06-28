-- ============================================================
-- Smart Dhalao Driver App — Phase 2.7 Database Migration
-- (RPC Assignment Cascade with SECURITY DEFINER)
-- Run this ENTIRE script in Supabase SQL Editor (once)
-- ============================================================

-- 1. DROP old triggers that caused race conditions
DROP TRIGGER IF EXISTS trg_reassign_on_reject ON notifications;
DROP TRIGGER IF EXISTS trg_reassign_on_reject ON assignments;
DROP FUNCTION IF EXISTS trg_fn_reassign_on_reject();
DROP TABLE IF EXISTS dhalao_driver_queues; -- Clean up
DROP FUNCTION IF EXISTS debug_log(UUID, TEXT); -- Clean up previous debug function

-- 2. CREATE the reassignment RPC
CREATE OR REPLACE FUNCTION assign_next_nearest_driver(p_assignment_id UUID)
RETURNS VOID 
SECURITY DEFINER -- CRITICAL: Bypass RLS so the driver can query other drivers
AS $$
DECLARE
  v_assignment  assignments%ROWTYPE;
  v_dhalao      dhalaos%ROWTYPE;
  v_driver_id   UUID;
  v_dist        FLOAT;
  v_msg         TEXT;
BEGIN
  -- Fetch the current assignment
  SELECT * INTO v_assignment FROM assignments WHERE id = p_assignment_id;
  
  IF NOT FOUND THEN
    INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, 'failed: assignment not found');
    RETURN;
  END IF;

  -- Fetch dhalao details
  SELECT * INTO v_dhalao FROM dhalaos WHERE id = v_assignment.dhalao_id;

  -- Find the nearest available driver EXCLUDING those who already received a notification
  SELECT
    d.id AS driver_id,
    haversine_km(
      COALESCE((SELECT latitude FROM driver_locations WHERE driver_id = d.id LIMIT 1), d.latitude, 0.0),
      COALESCE((SELECT longitude FROM driver_locations WHERE driver_id = d.id LIMIT 1), d.longitude, 0.0),
      v_dhalao.latitude, v_dhalao.longitude
    ) AS distance_km
  INTO v_driver_id, v_dist
  FROM drivers d
  WHERE d.status = 'available'
    AND d.id NOT IN (
      SELECT driver_id FROM notifications WHERE assignment_id = p_assignment_id
    )
  ORDER BY distance_km ASC
  LIMIT 1;

  -- If NO available drivers are left
  IF v_driver_id IS NULL THEN
    UPDATE assignments SET status = 'expired' WHERE id = p_assignment_id;
    UPDATE dhalaos SET status = 'waiting_for_driver' WHERE id = v_assignment.dhalao_id;
    INSERT INTO automation_logs (dhalao_name, fill_level, status)
    VALUES (v_dhalao.dhalao_name, v_dhalao.fill_level, 'no_driver_available');
    RETURN;
  END IF;

  -- Update the existing assignment to point to the new driver
  UPDATE assignments 
  SET driver_id = v_driver_id, 
      status = 'pending', 
      assigned_at = NOW(), 
      distance_km = ROUND(v_dist::NUMERIC, 3)
  WHERE id = p_assignment_id;

  -- Build notification message
  v_msg := 'Dhalao at ' || COALESCE(v_dhalao.address, 'Unknown location')
         || ' needs collection. Fill level: ' || v_dhalao.fill_level || '%';

  -- Create a new 2-minute notification for the new driver
  INSERT INTO notifications
    (driver_id, dhalao_id, assignment_id, title, message, status, expires_at, is_read)
  VALUES
    (v_driver_id, v_assignment.dhalao_id, p_assignment_id,
     'New Assignment', v_msg, 'pending',
     NOW() + INTERVAL '5 minutes', FALSE);

  -- Log the assignment transfer
  INSERT INTO automation_logs (dhalao_name, fill_level, driver_id, distance_km, assignment_id, status)
  VALUES (v_dhalao.dhalao_name, v_dhalao.fill_level, v_driver_id, v_dist, p_assignment_id, 'reassigned_to_next_driver');

  INSERT INTO automation_logs (dhalao_name, driver_id, assignment_id, status)
  VALUES (v_dhalao.dhalao_name, v_driver_id, p_assignment_id, 'notification_sent');

END;
$$ LANGUAGE plpgsql;

-- 3. Modify create_assignment_for_dhalao to use the exact same logic (consistency)
CREATE OR REPLACE FUNCTION create_assignment_for_dhalao(p_dhalao_id UUID)
RETURNS VOID 
SECURITY DEFINER -- CRITICAL: Bypass RLS for initial trigger
AS $$
DECLARE
  v_dhalao      dhalaos%ROWTYPE;
  v_driver_id   UUID;
  v_dist        FLOAT;
  v_assign_id   UUID;
  v_msg         TEXT;
BEGIN
  SELECT * INTO v_dhalao FROM dhalaos WHERE id = p_dhalao_id;

  -- Guard: active assignment already exists for this dhalao
  IF EXISTS (
    SELECT 1 FROM assignments
    WHERE  dhalao_id = p_dhalao_id
      AND  status IN ('pending', 'accepted', 'arrived')
  ) THEN RETURN; END IF;

  -- Find nearest available driver (brand new assignment, so no exclusions yet)
  SELECT
    d.id AS driver_id,
    haversine_km(
      COALESCE((SELECT latitude FROM driver_locations WHERE driver_id = d.id LIMIT 1), d.latitude, 0.0),
      COALESCE((SELECT longitude FROM driver_locations WHERE driver_id = d.id LIMIT 1), d.longitude, 0.0),
      v_dhalao.latitude, v_dhalao.longitude
    ) AS distance_km
  INTO v_driver_id, v_dist
  FROM drivers d
  WHERE d.status = 'available'
  ORDER BY distance_km ASC
  LIMIT 1;

  IF v_driver_id IS NULL THEN
    UPDATE dhalaos SET status = 'waiting_for_driver' WHERE id = p_dhalao_id;
    INSERT INTO automation_logs (dhalao_name, fill_level, status)
    VALUES (v_dhalao.dhalao_name, v_dhalao.fill_level, 'no_driver_available');
    RETURN;
  END IF;

  -- Create brand new assignment (pending)
  INSERT INTO assignments (dhalao_id, driver_id, status, assigned_at, distance_km)
  VALUES (p_dhalao_id, v_driver_id, 'pending', NOW(), ROUND(v_dist::NUMERIC, 3))
  RETURNING id INTO v_assign_id;

  -- Build notification message
  v_msg := 'Dhalao at ' || COALESCE(v_dhalao.address, 'Unknown location')
         || ' needs collection. Fill level: ' || v_dhalao.fill_level || '%';

  -- Create notification
  INSERT INTO notifications
    (driver_id, dhalao_id, assignment_id, title, message, status, expires_at, is_read)
  VALUES
    (v_driver_id, p_dhalao_id, v_assign_id,
     'New Assignment', v_msg, 'pending',
     NOW() + INTERVAL '5 minutes', FALSE);

  -- Logs
  INSERT INTO automation_logs (dhalao_name, fill_level, driver_id, distance_km, assignment_id, status)
  VALUES (v_dhalao.dhalao_name, v_dhalao.fill_level, v_driver_id, v_dist, v_assign_id, 'assignment_created');

  INSERT INTO automation_logs (dhalao_name, driver_id, assignment_id, status)
  VALUES (v_dhalao.dhalao_name, v_driver_id, v_assign_id, 'notification_sent');
END;
$$ LANGUAGE plpgsql;
