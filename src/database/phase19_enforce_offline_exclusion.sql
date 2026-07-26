-- ============================================================
-- Phase 19: Strict Offline Driver Exclusion
-- Enforces that drivers with availability_mode = 'offline'
-- (or 'busy') are NEVER selected by the assignment engine.
--
-- Fixes:
--  1. create_assignment_for_dhalao  — availability_mode filter was
--     missing in the phase17 version (which overwrote phase18).
--  2. assignNextNearestDriver       — queue entries are not re-
--     validated; an offline driver can still receive a notification
--     if they went offline after queue-build.
--  3. check_expired_assignments     — was restoring status='available'
--     even when availability_mode='offline', making the driver
--     temporarily selectable on the next engine pass.
--  4. handle_driver_offline         — was not purging the driver's
--     pending queue entries, so future reassignment could still
--     select them from the queue.
--  5. DB-level guard trigger        — last-resort: raises an exception
--     if any code path (even raw SQL) tries to set driver_id on an
--     assignment where that driver is offline.
-- ============================================================


-- ────────────────────────────────────────────────────────────────
-- 1. FIX: create_assignment_for_dhalao
--    Rebuild the full function. Key change: both the temp-table
--    query AND the queue-insert query now include
--      AND d.availability_mode = 'available'
-- ────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION create_assignment_for_dhalao(p_dhalao_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_dhalao            dhalaos%ROWTYPE;
  v_assign_id         UUID;
  v_count             INT := 0;
  v_total_drivers     INT := 0;
  v_status_filtered   INT := 0;
  v_avail_filtered    INT := 0;
BEGIN
  SELECT * INTO v_dhalao FROM dhalaos WHERE id = p_dhalao_id;
  IF NOT FOUND THEN RETURN; END IF;

  -- ── DEBUG: total drivers ──────────────────────────────────────
  SELECT COUNT(*) INTO v_total_drivers FROM drivers;
  INSERT INTO automation_logs (dhalao_name, status)
  VALUES (v_dhalao.dhalao_name, 'Phase19 create_assignment_for_dhalao: total drivers = ' || v_total_drivers);

  -- ── DEBUG: after operational status filter ────────────────────
  SELECT COUNT(*) INTO v_status_filtered
  FROM drivers WHERE status = 'available';
  INSERT INTO automation_logs (dhalao_name, status)
  VALUES (v_dhalao.dhalao_name, 'After status=available filter: ' || v_status_filtered);

  -- ── DEBUG: after availability_mode filter ─────────────────────
  SELECT COUNT(*) INTO v_avail_filtered
  FROM drivers WHERE status = 'available' AND availability_mode = 'available';
  INSERT INTO automation_logs (dhalao_name, status)
  VALUES (v_dhalao.dhalao_name, 'After availability_mode=available filter: ' || v_avail_filtered);

  -- ── Guard: if an active chain already exists, route through it ─
  SELECT id INTO v_assign_id
  FROM assignments
  WHERE dhalao_id = p_dhalao_id
    AND status NOT IN ('completed', 'expired')
  ORDER BY assigned_at DESC
  LIMIT 1;

  IF v_assign_id IS NOT NULL THEN
    INSERT INTO automation_logs (assignment_id, status)
    VALUES (v_assign_id, 'Phase19: active chain exists — calling assignNextNearestDriver');
    PERFORM assignNextNearestDriver(v_assign_id);
    RETURN;
  END IF;

  -- ── Fresh assignment ──────────────────────────────────────────
  INSERT INTO automation_logs (dhalao_name, fill_level, status)
  VALUES (v_dhalao.dhalao_name, v_dhalao.fill_level, 'Phase19: Assignment Created (fresh)');

  INSERT INTO assignments (dhalao_id, status, assigned_at)
  VALUES (p_dhalao_id, 'pending', NOW())
  RETURNING id INTO v_assign_id;

  -- ── Build candidate queue using CTE (NO TEMP TABLE) ──────────
  --    CRITICAL: Temp tables inside trigger functions can fail with
  --    "relation already exists" when the connection pooler reuses
  --    a session. Using a CTE avoids this problem entirely.
  --
  --    BOTH status = 'available' AND availability_mode = 'available'
  --    must be true. This is the core fix for Gap 1.
  --
  --    NOTE: The WITH clause MUST precede INSERT (correct PG syntax).
  WITH eligible_drivers AS (
    SELECT
      d.id AS driver_id,
      ROUND(haversine_km(
        COALESCE((SELECT latitude  FROM driver_locations WHERE driver_id = d.id LIMIT 1), d.latitude,  0.0),
        COALESCE((SELECT longitude FROM driver_locations WHERE driver_id = d.id LIMIT 1), d.longitude, 0.0),
        v_dhalao.latitude,
        v_dhalao.longitude
      )::NUMERIC, 3) AS dist
    FROM drivers d
    WHERE d.status            = 'available'       -- operational status
      AND d.availability_mode = 'available'        -- driver preference  ← GAP 1 FIX
      AND COALESCE(
            (SELECT latitude  FROM driver_locations WHERE driver_id = d.id LIMIT 1),
            d.latitude
          ) IS NOT NULL
      AND COALESCE(
            (SELECT longitude FROM driver_locations WHERE driver_id = d.id LIMIT 1),
            d.longitude
          ) IS NOT NULL
  )
  INSERT INTO assignment_queues (assignment_id, driver_id, distance_km, queue_order)
  SELECT
    v_assign_id,
    driver_id,
    dist,
    ROW_NUMBER() OVER (ORDER BY dist ASC)
  FROM eligible_drivers;

  GET DIAGNOSTICS v_count = ROW_COUNT;

  INSERT INTO automation_logs (dhalao_name, assignment_id, status)
  VALUES (v_dhalao.dhalao_name, v_assign_id, 'Phase19: Queue Built: ' || v_count || ' drivers');

  -- ── Kick off the assignment chain ─────────────────────────────
  PERFORM assignNextNearestDriver(v_assign_id);
END;
$$;


-- ────────────────────────────────────────────────────────────────
-- 2. FIX: assignNextNearestDriver
--    When pulling the next driver from assignment_queues, skip any
--    driver whose availability_mode is no longer 'available'.
--    This fixes Gap 2 (driver went offline after queue was built).
-- ────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION assignNextNearestDriver(p_assignment_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_assignment       assignments%ROWTYPE;
  v_dhalao           dhalaos%ROWTYPE;
  v_next_queue       assignment_queues%ROWTYPE;
  v_new_assignment_id UUID;
  v_driver_mode      TEXT;
BEGIN
  INSERT INTO automation_logs (assignment_id, status)
  VALUES (p_assignment_id, '[Phase19] assignNextNearestDriver() called');

  -- ── Fetch assignment ──────────────────────────────────────────
  SELECT * INTO v_assignment FROM assignments WHERE id = p_assignment_id;
  IF NOT FOUND THEN
    INSERT INTO automation_logs (assignment_id, status)
    VALUES (p_assignment_id, '[Phase19] Error: Assignment not found');
    RETURN;
  END IF;

  -- ── Bail if already finalised ─────────────────────────────────
  IF v_assignment.status IN ('completed', 'accepted', 'arrived') THEN
    INSERT INTO automation_logs (assignment_id, status)
    VALUES (p_assignment_id, '[Phase19] STOP: Assignment already ' || v_assignment.status);
    RETURN;
  END IF;

  SELECT * INTO v_dhalao FROM dhalaos WHERE id = v_assignment.dhalao_id;

  -- ── Mark current queue entry as rejected / expired ───────────
  UPDATE assignment_queues
  SET status = CASE
        WHEN v_assignment.status = 'expired' THEN 'expired'
        ELSE 'rejected'
      END
  WHERE assignment_id = p_assignment_id AND status = 'notified';

  -- ── Find next eligible driver from queue ──────────────────────
  --    GAP 2 FIX: loop through pending queue entries and skip any
  --    driver whose availability_mode is no longer 'available'.
  LOOP
    SELECT aq.* INTO v_next_queue
    FROM assignment_queues aq
    WHERE aq.assignment_id = p_assignment_id
      AND aq.status = 'pending'
    ORDER BY aq.queue_order ASC
    LIMIT 1;

    -- No more candidates in queue → exhausted
    IF v_next_queue.id IS NULL THEN
      UPDATE assignments SET status = 'expired' WHERE id = p_assignment_id;
      UPDATE dhalaos SET status = 'waiting_for_driver' WHERE id = v_assignment.dhalao_id;
      INSERT INTO automation_logs (dhalao_name, fill_level, status)
      VALUES (v_dhalao.dhalao_name, v_dhalao.fill_level,
              '[Phase19] All drivers exhausted. No available driver found.');
      RETURN;
    END IF;

    -- Check current availability_mode of this queued driver
    SELECT availability_mode INTO v_driver_mode
    FROM drivers WHERE id = v_next_queue.driver_id;

    IF v_driver_mode = 'available' THEN
      -- Good — this driver is still eligible
      EXIT;
    ELSE
      -- Driver went offline/busy since queue was built — skip them
      UPDATE assignment_queues
      SET status = 'skipped'          -- new terminal status
      WHERE id = v_next_queue.id;

      INSERT INTO automation_logs (assignment_id, driver_id, status)
      VALUES (p_assignment_id, v_next_queue.driver_id,
              '[Phase19] Skipped: driver availability_mode = ' || COALESCE(v_driver_mode, 'null'));
    END IF;
  END LOOP;

  -- ── Mark chosen entry as notified ────────────────────────────
  UPDATE assignment_queues SET status = 'notified' WHERE id = v_next_queue.id;

  -- ── Update or create assignment row ──────────────────────────
  IF v_assignment.driver_id IS NULL THEN
    -- First driver for this assignment
    UPDATE assignments
    SET driver_id   = v_next_queue.driver_id,
        status      = 'pending',
        assigned_at = NOW(),
        distance_km = v_next_queue.distance_km
    WHERE id = p_assignment_id;

    v_new_assignment_id := p_assignment_id;
    INSERT INTO automation_logs (assignment_id, driver_id, status)
    VALUES (v_new_assignment_id, v_next_queue.driver_id,
            '[Phase19] Assignment updated with first driver');
  ELSE
    -- Previous driver rejected/expired — create new assignment row
    INSERT INTO assignments (dhalao_id, driver_id, status, assigned_at, distance_km)
    VALUES (v_assignment.dhalao_id, v_next_queue.driver_id, 'pending', NOW(), v_next_queue.distance_km)
    RETURNING id INTO v_new_assignment_id;

    -- Re-root remaining queue to new assignment
    UPDATE assignment_queues
    SET assignment_id = v_new_assignment_id
    WHERE assignment_id = p_assignment_id
      AND status IN ('pending', 'notified');

    INSERT INTO automation_logs (assignment_id, driver_id, status)
    VALUES (v_new_assignment_id, v_next_queue.driver_id,
            '[Phase19] New Assignment row created for next driver');
  END IF;

  -- ── Mark selected driver as operationally assigned ────────────
  UPDATE drivers SET status = 'assigned' WHERE id = v_next_queue.driver_id;

  -- ── Insert notification (triggers realtime broadcast) ─────────
  INSERT INTO notifications
    (driver_id, assignment_id, dhalao_id, title, message, status, expires_at, is_read)
  VALUES (
    v_next_queue.driver_id,
    v_new_assignment_id,
    v_assignment.dhalao_id,
    'New Assignment',
    'Dhalao at ' || COALESCE(v_dhalao.address, v_dhalao.dhalao_name, 'Unknown location')
      || ' needs collection. Fill level: ' || v_dhalao.fill_level || '%',
    'pending',
    NOW() + INTERVAL '5 minutes',
    FALSE
  );

  INSERT INTO automation_logs (assignment_id, driver_id, status)
  VALUES (v_new_assignment_id, v_next_queue.driver_id,
          '[Phase19] Notification inserted and realtime event dispatched');
END;
$$;


-- ────────────────────────────────────────────────────────────────
-- 3. FIX: check_expired_assignments
--    Only restore status = 'available' if the driver has NOT set
--    themselves offline. Offline drivers keep status = 'offline'
--    so the next engine pass won't accidentally select them.
--    Also updates check_expired_notifications (if that cron runs).
-- ────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION check_expired_assignments()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT * FROM assignments
    WHERE status = 'pending'
      AND (EXTRACT(EPOCH FROM NOW()) - EXTRACT(EPOCH FROM assigned_at)) >= 300
  LOOP
    UPDATE assignments SET status = 'expired' WHERE id = r.id;

    -- GAP 3 FIX: only restore to 'available' if the driver is not
    -- intentionally offline (availability_mode != 'offline').
    UPDATE drivers
    SET status = 'available'
    WHERE id = r.driver_id
      AND status = 'assigned'
      AND availability_mode = 'available';  -- do NOT resurrect offline drivers

    INSERT INTO automation_logs (assignment_id, driver_id, dhalao_id, status)
    VALUES (r.id, r.driver_id, r.dhalao_id, '[Phase19] Assignment expired (backend cron)');

    PERFORM assignNextNearestDriver(r.id);
  END LOOP;
END;
$$;

-- Mirror fix in the notifications-based cron (if it's the active one)
CREATE OR REPLACE FUNCTION check_expired_notifications()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT * FROM notifications
    WHERE status = 'pending'
      AND EXTRACT(EPOCH FROM expires_at) <= EXTRACT(EPOCH FROM NOW())
  LOOP
    UPDATE notifications SET status = 'expired' WHERE id = r.id;
    UPDATE assignments  SET status = 'expired' WHERE id = r.assignment_id;

    -- GAP 3 FIX (mirror)
    UPDATE drivers
    SET status = 'available'
    WHERE id = r.driver_id
      AND status = 'assigned'
      AND availability_mode = 'available';

    INSERT INTO automation_logs (assignment_id, driver_id, dhalao_id, status)
    VALUES (r.assignment_id, r.driver_id, r.dhalao_id, '[Phase19] Notification expired (backend cron)');

    PERFORM assignNextNearestDriver(r.assignment_id);
  END LOOP;
END;
$$;


-- ────────────────────────────────────────────────────────────────
-- 4. FIX: handle_driver_offline
--    In addition to cancelling pending notifications, also remove
--    the driver's pending entries from ALL assignment queues.
--    This prevents Gap 4 — the loop in assignNextNearestDriver
--    would eventually reach them and skip, but purging up-front
--    is cleaner and avoids unnecessary iterations.
-- ────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION handle_driver_offline(p_driver_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_notif        RECORD;
  v_notif_count  INT := 0;
  v_queue_count  INT := 0;
BEGIN
  -- ── Cancel all pending notifications for this driver ──────────
  FOR v_notif IN
    SELECT n.id, n.assignment_id
    FROM notifications n
    WHERE n.driver_id = p_driver_id
      AND n.status    = 'pending'
  LOOP
    -- Mark notification cancelled
    UPDATE notifications SET status = 'reassigned' WHERE id = v_notif.id;

    -- Reset assignment status so reassignment can proceed
    UPDATE assignments
    SET status = 'pending'
    WHERE id = v_notif.assignment_id
      AND status = 'pending';

    INSERT INTO automation_logs (assignment_id, driver_id, status)
    VALUES (v_notif.assignment_id, p_driver_id,
            '[Phase19] handle_driver_offline: cancelled pending notification, triggering reassignment');

    -- Trigger reassignment to next eligible driver
    PERFORM assignNextNearestDriver(v_notif.assignment_id);

    v_notif_count := v_notif_count + 1;
  END LOOP;

  -- ── GAP 4 FIX: purge driver from all pending queue positions ──
  --    Mark as 'skipped' so they won't be pulled by any future
  --    assignNextNearestDriver() call.
  UPDATE assignment_queues
  SET status = 'skipped'
  WHERE driver_id = p_driver_id
    AND status    = 'pending';

  GET DIAGNOSTICS v_queue_count = ROW_COUNT;

  INSERT INTO automation_logs (driver_id, status)
  VALUES (p_driver_id,
          '[Phase19] handle_driver_offline: purged ' || v_queue_count || ' pending queue entries');

  RETURN jsonb_build_object(
    'success',          true,
    'notifications_cancelled', v_notif_count,
    'queue_entries_purged',    v_queue_count
  );
END;
$$;


-- ────────────────────────────────────────────────────────────────
-- 5. DB-LEVEL GUARD TRIGGER (Gap 5 — final safety net)
--    Fires BEFORE any INSERT or UPDATE on assignments.
--    If the new driver_id resolves to a driver whose
--    availability_mode is 'offline', the operation is aborted.
--    This ensures no code path — not even raw SQL — can assign
--    a job to an offline driver.
-- ────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION trg_fn_block_offline_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_mode TEXT;
BEGIN
  -- Only check rows where driver_id is being set
  IF NEW.driver_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- Skip check for terminal/finalised statuses that don't create new work
  -- (completed, rejected history rows are fine to keep as-is)
  IF NEW.status IN ('completed', 'rejected', 'expired', 'cancelled') THEN
    RETURN NEW;
  END IF;

  SELECT availability_mode INTO v_mode
  FROM drivers WHERE id = NEW.driver_id;

  IF v_mode = 'offline' THEN
    RAISE EXCEPTION
      '[Phase19] BLOCKED: Cannot assign job to offline driver %. availability_mode = offline.',
      NEW.driver_id
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_block_offline_assignment ON assignments;
CREATE TRIGGER trg_block_offline_assignment
  BEFORE INSERT OR UPDATE OF driver_id, status ON assignments
  FOR EACH ROW
  EXECUTE FUNCTION trg_fn_block_offline_assignment();


-- ────────────────────────────────────────────────────────────────
-- 6. Add 'skipped' as a valid queue status (if not already there)
--    assignment_queues.status CHECK constraint must allow 'skipped'
-- ────────────────────────────────────────────────────────────────
DO $$
BEGIN
  -- Drop old check constraint if it doesn't include 'skipped'
  IF EXISTS (
    SELECT 1 FROM information_schema.table_constraints
    WHERE table_name = 'assignment_queues'
      AND constraint_type = 'CHECK'
      AND constraint_name LIKE '%status%'
  ) THEN
    -- Attempt to alter; if constraint name differs, this is a no-op
    BEGIN
      ALTER TABLE assignment_queues DROP CONSTRAINT IF EXISTS assignment_queues_status_check;
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
  END IF;

  -- Re-add with 'skipped' included
  BEGIN
    ALTER TABLE assignment_queues
      ADD CONSTRAINT assignment_queues_status_check
      CHECK (status IN ('pending', 'notified', 'rejected', 'expired', 'skipped'));
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
END;
$$;


-- ────────────────────────────────────────────────────────────────
-- 7. Realtime — ensure driver_availability_logs is broadcast
--    (phase18 may have already done this; idempotent)
-- ────────────────────────────────────────────────────────────────
ALTER TABLE driver_availability_logs REPLICA IDENTITY FULL;
ALTER TABLE drivers                  REPLICA IDENTITY FULL;

DO $$
BEGIN
  -- Add tables to realtime publication if not already there
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE drivers;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE driver_availability_logs;
  EXCEPTION WHEN duplicate_object THEN NULL;
  END;
END;
$$;


-- ────────────────────────────────────────────────────────────────
-- 8. Grant permissions
-- ────────────────────────────────────────────────────────────────
GRANT EXECUTE ON FUNCTION create_assignment_for_dhalao(UUID)    TO authenticated;
GRANT EXECUTE ON FUNCTION assignNextNearestDriver(UUID)          TO authenticated;
GRANT EXECUTE ON FUNCTION handle_driver_offline(UUID)            TO authenticated;
GRANT EXECUTE ON FUNCTION set_driver_availability(UUID, TEXT)    TO authenticated;
GRANT EXECUTE ON FUNCTION check_expired_assignments()            TO authenticated;
GRANT EXECUTE ON FUNCTION check_expired_notifications()          TO authenticated;


-- ────────────────────────────────────────────────────────────────
-- 9. Reschedule cron (idempotent)
-- ────────────────────────────────────────────────────────────────
DO $$
BEGIN
  BEGIN
    PERFORM cron.unschedule('check_expired_assignments_job');
    PERFORM cron.unschedule('check_expired_notifications_job');
    PERFORM cron.schedule(
      'check_expired_assignments_job',
      '* * * * *',
      'SELECT check_expired_assignments();'
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE '[Phase19] pg_cron not enabled — cron jobs not updated.';
  END;
END;
$$;


-- ────────────────────────────────────────────────────────────────
-- Verification Query (run after applying to confirm live state)
-- ────────────────────────────────────────────────────────────────
-- SELECT
--   proname,
--   CASE WHEN prosrc LIKE '%availability_mode%' THEN '✅ has filter' ELSE '❌ MISSING' END AS avail_filter
-- FROM pg_proc
-- WHERE lower(proname) IN (
--   'create_assignment_for_dhalao',
--   'assignnextnearestdriver',
--   'check_expired_assignments',
--   'check_expired_notifications',
--   'handle_driver_offline'
-- )
-- ORDER BY proname;
