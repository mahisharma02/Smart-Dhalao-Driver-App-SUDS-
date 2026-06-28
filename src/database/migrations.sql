-- ============================================================
-- Smart Dhalao Driver App — Phase 2 Database Migration
-- Run this ENTIRE script in Supabase SQL Editor (once)
-- ============================================================

-- ──────────────────────────────────────────────────────────────
-- 1. SCHEMA ADDITIONS
-- ──────────────────────────────────────────────────────────────

-- drivers: GPS fallback columns
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS latitude  FLOAT;
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS longitude FLOAT;

-- assignments: distance and timestamps
ALTER TABLE assignments ADD COLUMN IF NOT EXISTS distance_km NUMERIC(8,3);

-- notifications: display + read-state
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS title   TEXT    DEFAULT 'New Assignment';
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS is_read BOOLEAN DEFAULT FALSE;

-- driver_locations: upsert target
CREATE TABLE IF NOT EXISTS driver_locations (
  id          UUID         DEFAULT gen_random_uuid() PRIMARY KEY,
  driver_id   UUID         REFERENCES drivers(id) ON DELETE CASCADE UNIQUE,
  latitude    FLOAT        NOT NULL DEFAULT 0,
  longitude   FLOAT        NOT NULL DEFAULT 0,
  accuracy    FLOAT,
  updated_at  TIMESTAMPTZ  DEFAULT NOW()
);

-- automation_logs: event journal
CREATE TABLE IF NOT EXISTS automation_logs (
  id              UUID         DEFAULT gen_random_uuid() PRIMARY KEY,
  dhalao_name     TEXT,
  fill_level      FLOAT,
  driver_id       UUID         REFERENCES drivers(id)     ON DELETE SET NULL,
  distance_km     FLOAT,
  assignment_id   UUID         REFERENCES assignments(id) ON DELETE SET NULL,
  notification_id UUID         REFERENCES notifications(id) ON DELETE SET NULL,
  status          TEXT,
  created_at      TIMESTAMPTZ  DEFAULT NOW()
);

-- dhalao_history: trip records
CREATE TABLE IF NOT EXISTS dhalao_history (
  id                UUID         DEFAULT gen_random_uuid() PRIMARY KEY,
  dhalao_id         UUID         REFERENCES dhalaos(id)     ON DELETE SET NULL,
  fill_level        FLOAT,
  recorded_at       TIMESTAMPTZ  DEFAULT NOW()
);

-- ──────────────────────────────────────────────────────────────
-- 2. REALTIME — enable all tables
-- ──────────────────────────────────────────────────────────────
DO $$
DECLARE
  t TEXT;
  tables_to_add TEXT[] := ARRAY['dhalaos', 'notifications', 'assignments', 'drivers', 'driver_locations'];
BEGIN
  FOREACH t IN ARRAY tables_to_add LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables 
      WHERE pubname = 'supabase_realtime' AND tablename = t
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE %I', t);
    END IF;
  END LOOP;
END;
$$ LANGUAGE plpgsql;

-- ──────────────────────────────────────────────────────────────
-- 3. ROW LEVEL SECURITY — minimal policies so app can read/write
-- ──────────────────────────────────────────────────────────────
ALTER TABLE automation_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_all" ON automation_logs;
CREATE POLICY "auth_all" ON automation_logs FOR ALL TO authenticated USING (true) WITH CHECK (true);

ALTER TABLE dhalao_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_all" ON dhalao_history;
CREATE POLICY "auth_all" ON dhalao_history FOR ALL TO authenticated USING (true) WITH CHECK (true);

ALTER TABLE driver_locations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_all" ON driver_locations;
CREATE POLICY "auth_all" ON driver_locations FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ──────────────────────────────────────────────────────────────
-- 4. HAVERSINE DISTANCE FUNCTION (km)
-- ──────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION haversine_km(
  lat1 FLOAT, lon1 FLOAT,
  lat2 FLOAT, lon2 FLOAT
) RETURNS FLOAT AS $$
DECLARE
  r    FLOAT := 6371.0;
  dlat FLOAT := radians(lat2 - lat1);
  dlon FLOAT := radians(lon2 - lon1);
  a    FLOAT;
BEGIN
  a := sin(dlat/2)^2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(dlon/2)^2;
  RETURN r * 2.0 * atan2(sqrt(a), sqrt(1.0 - a));
END;
$$ LANGUAGE plpgsql IMMUTABLE STRICT;

-- ──────────────────────────────────────────────────────────────
-- 5. FIND NEXT AVAILABLE DRIVER
--    Excludes drivers already notified for this dhalao in last 2h
-- ──────────────────────────────────────────────────────────────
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

-- ──────────────────────────────────────────────────────────────
-- 6. CORE: CREATE ASSIGNMENT FOR A DHALAO
-- ──────────────────────────────────────────────────────────────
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

-- ──────────────────────────────────────────────────────────────
-- 7. TRIGGER A: fill_level >= 80 → auto-assign
-- ──────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION trg_fn_auto_assign()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.fill_level >= 80
     AND (OLD.fill_level IS NULL OR OLD.fill_level < 80)
  THEN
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

-- ──────────────────────────────────────────────────────────────
-- 8. TRIGGER B: notification rejected/expired → reassign
-- ──────────────────────────────────────────────────────────────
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

-- ──────────────────────────────────────────────────────────────
-- 9. TRIGGER C: fill_level <= 20 → auto-complete trip
-- ──────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION trg_fn_auto_complete()
RETURNS TRIGGER AS $$
DECLARE
  v_assignment assignments%ROWTYPE;
BEGIN
  IF NEW.fill_level <= 20 AND OLD.fill_level > 20 THEN
    SELECT * INTO v_assignment
    FROM   assignments
    WHERE  dhalao_id = NEW.id AND status = 'accepted'
    ORDER  BY accepted_at DESC
    LIMIT  1;

    IF v_assignment.id IS NOT NULL THEN
      -- Complete assignment
      UPDATE assignments
      SET status = 'completed', completed_at = NOW()
      WHERE id = v_assignment.id;

      -- Free driver
      UPDATE drivers SET status = 'available'
      WHERE id = v_assignment.driver_id;

      -- Stamp dhalao
      UPDATE dhalaos SET last_emptied = NOW()
      WHERE id = NEW.id;

      -- History record
      INSERT INTO dhalao_history
        (dhalao_id, fill_level)
      VALUES
        (NEW.id, NEW.fill_level);

      -- Logs
      INSERT INTO automation_logs (dhalao_name, fill_level, driver_id, assignment_id, status)
      VALUES (NEW.dhalao_name, NEW.fill_level, v_assignment.driver_id, v_assignment.id, 'sensor_confirmed');

      INSERT INTO automation_logs (dhalao_name, fill_level, driver_id, distance_km, assignment_id, status)
      VALUES (NEW.dhalao_name, NEW.fill_level, v_assignment.driver_id, v_assignment.distance_km, v_assignment.id, 'trip_completed');

      INSERT INTO automation_logs (dhalao_name, fill_level, driver_id, assignment_id, status)
      VALUES (NEW.dhalao_name, NEW.fill_level, v_assignment.driver_id, v_assignment.id, 'driver_available');
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_auto_complete ON dhalaos;
CREATE TRIGGER trg_auto_complete
  AFTER UPDATE OF fill_level ON dhalaos
  FOR EACH ROW
  EXECUTE FUNCTION trg_fn_auto_complete();

-- ──────────────────────────────────────────────────────────────
-- Done! Verify triggers:
-- SELECT trigger_name, event_object_table FROM information_schema.triggers
-- WHERE trigger_schema = 'public';
-- ──────────────────────────────────────────────────────────────

-- ──────────────────────────────────────────────────────────────
-- 10. TRIGGER D: Driver becomes available → Retry assignments
-- ──────────────────────────────────────────────────────────────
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
