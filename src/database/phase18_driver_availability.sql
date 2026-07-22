-- ============================================================
-- Phase 18: Driver Availability Management
-- Adds driver-controlled availability_mode and audit logging
-- ============================================================

-- 1. Add availability_mode column to drivers table
ALTER TABLE drivers
  ADD COLUMN IF NOT EXISTS availability_mode TEXT NOT NULL DEFAULT 'available'
    CHECK (availability_mode IN ('available', 'busy', 'offline'));

-- Set existing drivers that are 'available' in status to available_mode = 'available'
UPDATE drivers SET availability_mode = 'available' WHERE availability_mode IS NULL OR availability_mode = '';

-- 2. Create driver_availability_logs table
CREATE TABLE IF NOT EXISTS driver_availability_logs (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id     UUID        NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,
  previous_mode TEXT        NOT NULL,
  new_mode      TEXT        NOT NULL,
  changed_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE driver_availability_logs ENABLE ROW LEVEL SECURITY;

-- Drivers can read their own logs
DROP POLICY IF EXISTS "driver_can_read_own_availability_logs" ON driver_availability_logs;
CREATE POLICY "driver_can_read_own_availability_logs"
  ON driver_availability_logs FOR SELECT
  USING (driver_id IN (SELECT id FROM drivers WHERE auth_user_id = auth.uid()));

-- 3. Trigger function: auto-log availability changes
CREATE OR REPLACE FUNCTION trg_fn_log_availability_change()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.availability_mode IS DISTINCT FROM NEW.availability_mode THEN
    INSERT INTO driver_availability_logs (driver_id, previous_mode, new_mode)
    VALUES (NEW.id, OLD.availability_mode, NEW.availability_mode);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_log_availability_change ON drivers;
CREATE TRIGGER trg_log_availability_change
  AFTER UPDATE ON drivers
  FOR EACH ROW EXECUTE FUNCTION trg_fn_log_availability_change();

-- 4. RPC: set_driver_availability — driver-callable
--    Updates availability_mode and returns success/error JSON
CREATE OR REPLACE FUNCTION set_driver_availability(
  p_driver_id UUID,
  p_mode      TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_prev_mode TEXT;
BEGIN
  -- Validate mode
  IF p_mode NOT IN ('available', 'busy', 'offline') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid mode: ' || COALESCE(p_mode, 'null'));
  END IF;

  -- Verify driver ownership
  IF NOT EXISTS (
    SELECT 1 FROM drivers WHERE id = p_driver_id AND auth_user_id = auth.uid()
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized or driver not found');
  END IF;

  -- Get current mode
  SELECT availability_mode INTO v_prev_mode FROM drivers WHERE id = p_driver_id;

  -- Update
  UPDATE drivers
    SET availability_mode = p_mode
    WHERE id = p_driver_id;

  RETURN jsonb_build_object(
    'success',       true,
    'previous_mode', v_prev_mode,
    'new_mode',      p_mode
  );
END;
$$;

-- 5. RPC: handle_driver_offline
--    Called when a driver goes offline.
--    Cancels any pending notification for them and reassigns.
CREATE OR REPLACE FUNCTION handle_driver_offline(p_driver_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_notif       RECORD;
  v_count       INT := 0;
BEGIN
  -- Find pending notifications for this driver
  FOR v_notif IN
    SELECT n.id, n.assignment_id
    FROM notifications n
    WHERE n.driver_id = p_driver_id
      AND n.status = 'pending'
  LOOP
    -- Mark notification as reassigned
    UPDATE notifications
      SET status = 'reassigned'
      WHERE id = v_notif.id;

    -- Reset assignment to allow reassignment
    UPDATE assignments
      SET status = 'pending'
      WHERE id = v_notif.assignment_id AND status = 'pending';

    -- Trigger reassignment to next available driver
    PERFORM assignNextNearestDriver(v_notif.assignment_id);

    v_count := v_count + 1;
  END LOOP;

  RETURN jsonb_build_object('success', true, 'reassigned_count', v_count);
END;
$$;

-- 6. Update assignNextNearestDriver to respect availability_mode
--    We reconstruct the function to add the extra filter.
CREATE OR REPLACE FUNCTION assignNextNearestDriver(p_assignment_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_assignment  assignments%ROWTYPE;
  v_dhalao      dhalaos%ROWTYPE;
  v_driver_id   UUID;
  v_dist        FLOAT;
  v_msg         TEXT;
BEGIN
  INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, 'assignNextNearestDriver() called');

  -- Fetch assignment
  SELECT * INTO v_assignment FROM assignments WHERE id = p_assignment_id;
  IF NOT FOUND THEN
    INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, 'assignNextNearestDriver: Assignment not found');
    RETURN;
  END IF;

  -- Fetch dhalao
  SELECT * INTO v_dhalao FROM dhalaos WHERE id = v_assignment.dhalao_id;

  INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, 'assignNextNearestDriver: Finding next driver...');

  -- Find nearest available driver (respects BOTH status AND availability_mode)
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
    AND d.availability_mode = 'available'    -- ← NEW: respect driver preference
    AND d.latitude IS NOT NULL
    AND d.longitude IS NOT NULL
    AND d.id NOT IN (
      SELECT driver_id FROM notifications WHERE assignment_id = p_assignment_id
    )
  ORDER BY distance_km ASC
  LIMIT 1;

  -- No available drivers
  IF v_driver_id IS NULL THEN
    UPDATE assignments SET status = 'expired' WHERE id = p_assignment_id;
    UPDATE dhalaos SET status = 'waiting_for_driver' WHERE id = v_assignment.dhalao_id;
    INSERT INTO automation_logs (dhalao_name, fill_level, status)
    VALUES (v_dhalao.dhalao_name, v_dhalao.fill_level, 'Error: No available drivers found');
    RETURN;
  END IF;

  INSERT INTO automation_logs (assignment_id, driver_id, status)
  VALUES (p_assignment_id, v_driver_id, 'assignNextNearestDriver: Next driver found');

  -- Update assignment
  UPDATE assignments
    SET driver_id = v_driver_id,
        status = 'pending',
        assigned_at = NOW(),
        distance_km = ROUND(v_dist::NUMERIC, 3)
    WHERE id = p_assignment_id;

  -- Build notification
  v_msg := 'Dhalao at ' || COALESCE(v_dhalao.address, 'Unknown location')
         || ' needs collection. Fill level: ' || v_dhalao.fill_level || '%';

  INSERT INTO notifications
    (driver_id, dhalao_id, assignment_id, title, message, status, expires_at, is_read)
  VALUES
    (v_driver_id, v_assignment.dhalao_id, p_assignment_id,
     'New Assignment', v_msg, 'pending',
     NOW() + INTERVAL '5 minutes', FALSE);

  INSERT INTO automation_logs (assignment_id, driver_id, status)
  VALUES (p_assignment_id, v_driver_id, 'assignNextNearestDriver: Notification inserted');
END;
$$;

-- 7. Update create_assignment_for_dhalao to respect availability_mode
--    Patch the driver-selection query inside the function to add the extra filter.
CREATE OR REPLACE FUNCTION create_assignment_for_dhalao(p_dhalao_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_dhalao       dhalaos%ROWTYPE;
  v_driver_id    UUID;
  v_dist         FLOAT;
  v_assignment_id UUID;
  v_msg          TEXT;
  v_total        INT;
  v_after_status INT;
  v_after_loc    INT;
  v_after_dist   INT;
BEGIN
  SELECT * INTO v_dhalao FROM dhalaos WHERE id = p_dhalao_id;
  IF NOT FOUND THEN RETURN; END IF;

  INSERT INTO automation_logs (dhalao_name, fill_level, status)
  VALUES (v_dhalao.dhalao_name, v_dhalao.fill_level, 'Assignment Created (fresh)');

  -- Count total drivers for debug
  SELECT COUNT(*) INTO v_total FROM drivers;
  INSERT INTO automation_logs (dhalao_name, status) VALUES (v_dhalao.dhalao_name, 'Drivers found: ' || v_total);

  SELECT COUNT(*) INTO v_after_status FROM drivers WHERE status = 'available' AND availability_mode = 'available';
  INSERT INTO automation_logs (dhalao_name, status) VALUES (v_dhalao.dhalao_name, 'Drivers after status filter: ' || v_after_status);

  SELECT COUNT(*) INTO v_after_loc FROM drivers
  WHERE status = 'available' AND availability_mode = 'available' AND latitude IS NOT NULL AND longitude IS NOT NULL;
  INSERT INTO automation_logs (dhalao_name, status) VALUES (v_dhalao.dhalao_name, 'Drivers after location filter: ' || v_after_loc);

  -- Select nearest available driver
  SELECT
    d.id,
    haversine_km(
      COALESCE(dl.latitude, d.latitude),
      COALESCE(dl.longitude, d.longitude),
      v_dhalao.latitude, v_dhalao.longitude
    ) AS distance_km
  INTO v_driver_id, v_dist
  FROM drivers d
  LEFT JOIN driver_locations dl ON dl.driver_id = d.id
  WHERE d.status = 'available'
    AND d.availability_mode = 'available'    -- ← NEW: respect driver preference
    AND d.latitude IS NOT NULL
    AND d.longitude IS NOT NULL
  ORDER BY distance_km ASC
  LIMIT 1;

  SELECT COUNT(*) INTO v_after_dist FROM (
    SELECT d.id FROM drivers d
    LEFT JOIN driver_locations dl ON dl.driver_id = d.id
    WHERE d.status = 'available'
      AND d.availability_mode = 'available'
      AND d.latitude IS NOT NULL
      AND d.longitude IS NOT NULL
  ) x;

  INSERT INTO automation_logs (dhalao_name, status)
  VALUES (v_dhalao.dhalao_name, 'Drivers after distance calculation: ' || v_after_dist);

  IF v_driver_id IS NULL THEN
    INSERT INTO automation_logs (dhalao_name, fill_level, status)
    VALUES (v_dhalao.dhalao_name, v_dhalao.fill_level, 'Queue Built: 0 drivers');
    RETURN;
  END IF;

  INSERT INTO automation_logs (dhalao_name, fill_level, status)
  VALUES (v_dhalao.dhalao_name, v_dhalao.fill_level, 'Queue Built: 1 drivers');

  -- Create assignment
  INSERT INTO assignments (dhalao_id, driver_id, status, assigned_at, distance_km)
  VALUES (p_dhalao_id, v_driver_id, 'pending', NOW(), ROUND(v_dist::NUMERIC, 3))
  RETURNING id INTO v_assignment_id;

  -- Update driver status
  UPDATE drivers SET status = 'assigned' WHERE id = v_driver_id;

  -- Notify driver
  v_msg := 'Dhalao at ' || COALESCE(v_dhalao.address, 'Unknown') || ' needs collection. Fill: ' || v_dhalao.fill_level || '%';

  INSERT INTO notifications (driver_id, dhalao_id, assignment_id, title, message, status, expires_at, is_read)
  VALUES (v_driver_id, p_dhalao_id, v_assignment_id, 'New Assignment', v_msg, 'pending', NOW() + INTERVAL '5 minutes', FALSE);

  INSERT INTO automation_logs (assignment_id, dhalao_name, driver_id, status)
  VALUES (v_assignment_id, v_dhalao.dhalao_name, v_driver_id, 'assignNextNearestDriver() called');
END;
$$;

-- 8. Enable Realtime broadcast for driver_availability_logs
ALTER TABLE driver_availability_logs REPLICA IDENTITY FULL;

-- Grant access for logged-in drivers
GRANT SELECT ON driver_availability_logs TO authenticated;
GRANT EXECUTE ON FUNCTION set_driver_availability(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION handle_driver_offline(UUID) TO authenticated;
