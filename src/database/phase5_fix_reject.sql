-- ============================================================
-- Smart Dhalao Driver App — FIX REJECT WORKFLOW
-- Run this ENTIRE script in Supabase SQL Editor (once)
-- ============================================================

-- This replaces assign_next_nearest_driver to include the EXACT logs you requested.
CREATE OR REPLACE FUNCTION assign_next_nearest_driver(p_assignment_id UUID)
RETURNS VOID 
SECURITY DEFINER
AS $$
DECLARE
  v_assignment  assignments%ROWTYPE;
  v_dhalao      dhalaos%ROWTYPE;
  v_driver_id   UUID;
  v_dist        FLOAT;
  v_msg         TEXT;
BEGIN
  -- We assume AssignmentEngine.js has already logged 'Reject button clicked', 'Notification updated', 'Assignment updated', 'Calling assignNextNearestDriver()'
  INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, 'assignNextNearestDriver() started');

  -- Fetch the current assignment
  SELECT * INTO v_assignment FROM assignments WHERE id = p_assignment_id;
  
  IF NOT FOUND THEN
    INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, 'Error: Assignment not found');
    RETURN;
  END IF;

  -- Fetch dhalao details
  SELECT * INTO v_dhalao FROM dhalaos WHERE id = v_assignment.dhalao_id;

  INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, 'Finding next driver...');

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
    VALUES (v_dhalao.dhalao_name, v_dhalao.fill_level, 'Error: No available drivers found');
    RETURN;
  END IF;

  INSERT INTO automation_logs (assignment_id, driver_id, status) VALUES (p_assignment_id, v_driver_id, 'Next driver found');

  -- Update the existing assignment to point to the new driver
  UPDATE assignments 
  SET driver_id = v_driver_id, 
      status = 'pending', 
      assigned_at = NOW(), 
      distance_km = ROUND(v_dist::NUMERIC, 3)
  WHERE id = p_assignment_id;

  INSERT INTO automation_logs (assignment_id, driver_id, status) VALUES (p_assignment_id, v_driver_id, 'Creating notification');

  -- Build notification message
  v_msg := 'Dhalao at ' || COALESCE(v_dhalao.address, 'Unknown location')
         || ' needs collection. Fill level: ' || v_dhalao.fill_level || '%';

  -- Create a new 5-minute notification for the new driver
  INSERT INTO notifications
    (driver_id, dhalao_id, assignment_id, title, message, status, expires_at, is_read)
  VALUES
    (v_driver_id, v_assignment.dhalao_id, p_assignment_id,
     'New Assignment', v_msg, 'pending',
     NOW() + INTERVAL '5 minutes', FALSE);

  INSERT INTO automation_logs (assignment_id, driver_id, status) VALUES (p_assignment_id, v_driver_id, 'Notification inserted');
  
  -- Supabase Realtime will automatically broadcast the INSERT above.
  INSERT INTO automation_logs (assignment_id, driver_id, status) VALUES (p_assignment_id, v_driver_id, 'Realtime broadcast sent');

END;
$$ LANGUAGE plpgsql;
