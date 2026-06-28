-- ============================================================
-- Smart Dhalao Driver App — Phase 2.6 Database Migration
-- (Driver Assignment Cascade Fixes)
-- Run this ENTIRE script in Supabase SQL Editor (once)
-- ============================================================

-- 1. UPDATE find_next_available_driver (5 minute interval)
CREATE OR REPLACE FUNCTION find_next_available_driver(
  p_dhalao_id UUID,
  p_lat       FLOAT,
  p_lon       FLOAT
) RETURNS TABLE(driver_id UUID, distance_km FLOAT) AS $$
BEGIN
  RETURN QUERY
  SELECT
    d.id AS driver_id,
    haversine_km(
      COALESCE(dl.latitude,  d.latitude,  0.0),
      COALESCE(dl.longitude, d.longitude, 0.0),
      p_lat, p_lon
    ) AS distance_km
  FROM drivers d
  LEFT JOIN LATERAL (
    SELECT latitude, longitude
    FROM   driver_locations
    WHERE  driver_id = d.id
    LIMIT  1
  ) dl ON true
  WHERE d.status = 'available'
    AND d.id NOT IN (
      SELECT n.driver_id
      FROM   notifications n
      WHERE  n.dhalao_id   = p_dhalao_id
        AND  n.created_at  > NOW() - INTERVAL '5 minutes'
    )
  ORDER BY distance_km ASC
  LIMIT 1;
END;
$$ LANGUAGE plpgsql;


-- 2. UPDATE create_assignment_for_dhalao (wait status)
CREATE OR REPLACE FUNCTION create_assignment_for_dhalao(p_dhalao_id UUID)
RETURNS VOID AS $$
DECLARE
  v_dhalao      dhalaos%ROWTYPE;
  v_driver_id   UUID;
  v_dist        FLOAT;
  v_assign_id   UUID;
  v_msg         TEXT;
BEGIN
  SELECT * INTO v_dhalao FROM dhalaos WHERE id = p_dhalao_id;

  -- Guard: active assignment already exists
  IF EXISTS (
    SELECT 1 FROM assignments
    WHERE  dhalao_id = p_dhalao_id
      AND  status IN ('pending', 'accepted')
  ) THEN RETURN; END IF;

  -- Find nearest available driver
  SELECT t.driver_id, t.distance_km
  INTO   v_driver_id, v_dist
  FROM   find_next_available_driver(p_dhalao_id, v_dhalao.latitude, v_dhalao.longitude) t;

  IF v_driver_id IS NULL THEN
    UPDATE dhalaos SET status = 'waiting_for_driver' WHERE id = p_dhalao_id;
    INSERT INTO automation_logs (dhalao_name, fill_level, status)
    VALUES (v_dhalao.dhalao_name, v_dhalao.fill_level, 'no_driver_available');
    RETURN;
  END IF;

  -- Create assignment (pending)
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


-- 3. UPDATE trg_fn_reassign_on_reject (schema fix)
CREATE OR REPLACE FUNCTION trg_fn_reassign_on_reject()
RETURNS TRIGGER AS $$
DECLARE
  v_fill FLOAT;
  v_dname TEXT;
BEGIN
  IF NEW.status IN ('rejected', 'expired') AND OLD.status = 'pending' THEN
    SELECT fill_level, dhalao_name INTO v_fill, v_dname FROM dhalaos WHERE id = NEW.dhalao_id;

    IF v_fill >= 80 THEN
      PERFORM create_assignment_for_dhalao(NEW.dhalao_id);
    END IF;

    INSERT INTO automation_logs (dhalao_name, fill_level, driver_id, assignment_id, status)
    VALUES (v_dname, v_fill, NEW.driver_id, NEW.assignment_id, NEW.status);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_reassign_on_reject ON notifications;
CREATE TRIGGER trg_reassign_on_reject
  AFTER UPDATE OF status ON notifications
  FOR EACH ROW
  EXECUTE FUNCTION trg_fn_reassign_on_reject();


-- 4. NEW TRIGGER: trg_fn_driver_available (Reactive Resume)
CREATE OR REPLACE FUNCTION trg_fn_driver_available()
RETURNS TRIGGER AS $$
DECLARE
  v_dhalao_id UUID;
BEGIN
  IF NEW.status = 'available' AND OLD.status != 'available' THEN
    FOR v_dhalao_id IN
      SELECT id FROM dhalaos WHERE status = 'waiting_for_driver' AND fill_level >= 80
    LOOP
      PERFORM create_assignment_for_dhalao(v_dhalao_id);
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
