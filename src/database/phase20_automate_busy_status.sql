-- ============================================================
-- Phase 20: Automate Busy Driver Status
-- Removes manual "busy" from driver-facing RPC.
-- Busy is now set automatically:
--   • ACCEPT  → availability_mode = 'busy'   (system)
--   • COMPLETE → availability_mode = 'available' (system)
-- Drivers can only manually toggle: available ↔ offline
-- ============================================================


-- ────────────────────────────────────────────────────────────────
-- 1. UPDATE set_driver_availability
--    Reject 'busy' as a manual driver choice.
--    Only 'available' and 'offline' are permitted via this RPC.
-- ────────────────────────────────────────────────────────────────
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
  -- Only 'available' and 'offline' are driver-selectable
  -- 'busy' is managed automatically by the assignment system
  IF p_mode NOT IN ('available', 'offline') THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Invalid mode: "' || COALESCE(p_mode, 'null') || '". Drivers can only set: available, offline. Busy is managed automatically.'
    );
  END IF;

  -- Verify driver ownership
  IF NOT EXISTS (
    SELECT 1 FROM drivers WHERE id = p_driver_id AND auth_user_id = auth.uid()
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized or driver not found');
  END IF;

  -- Get current mode
  SELECT availability_mode INTO v_prev_mode FROM drivers WHERE id = p_driver_id;

  -- Update availability_mode and sync operational status
  UPDATE drivers
    SET availability_mode = p_mode,
        status = CASE
          WHEN p_mode = 'offline' THEN 'offline'
          WHEN p_mode = 'available' AND status = 'offline' THEN 'available'
          ELSE status
        END
    WHERE id = p_driver_id;

  INSERT INTO automation_logs (driver_id, status)
  VALUES (p_driver_id, '[Phase20] set_driver_availability: ' || COALESCE(v_prev_mode, 'null') || ' -> ' || p_mode);

  RETURN jsonb_build_object('success', true, 'previous_mode', v_prev_mode, 'new_mode', p_mode);
END;
$$;


-- ────────────────────────────────────────────────────────────────
-- 2. UPDATE assignNextNearestDriver
--    When a driver is assigned (notified), also set
--    availability_mode = 'busy' automatically.
-- ────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION assignNextNearestDriver(p_assignment_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_assignment        assignments%ROWTYPE;
  v_dhalao            dhalaos%ROWTYPE;
  v_next_queue        assignment_queues%ROWTYPE;
  v_new_assignment_id UUID;
  v_driver_mode       TEXT;
BEGIN
  INSERT INTO automation_logs (assignment_id, status)
  VALUES (p_assignment_id, '[Phase20] assignNextNearestDriver() called');

  SELECT * INTO v_assignment FROM assignments WHERE id = p_assignment_id;
  IF NOT FOUND THEN
    INSERT INTO automation_logs (assignment_id, status)
    VALUES (p_assignment_id, '[Phase20] Error: Assignment not found');
    RETURN;
  END IF;

  IF v_assignment.status IN ('completed', 'accepted', 'arrived') THEN
    INSERT INTO automation_logs (assignment_id, status)
    VALUES (p_assignment_id, '[Phase20] STOP: Assignment already ' || v_assignment.status);
    RETURN;
  END IF;

  SELECT * INTO v_dhalao FROM dhalaos WHERE id = v_assignment.dhalao_id;

  UPDATE assignment_queues
  SET status = CASE
        WHEN v_assignment.status = 'expired' THEN 'expired'
        ELSE 'rejected'
      END
  WHERE assignment_id = p_assignment_id AND status = 'notified';

  LOOP
    SELECT aq.* INTO v_next_queue
    FROM assignment_queues aq
    WHERE aq.assignment_id = p_assignment_id
      AND aq.status = 'pending'
    ORDER BY aq.queue_order ASC
    LIMIT 1;

    IF v_next_queue.id IS NULL THEN
      UPDATE assignments SET status = 'expired' WHERE id = p_assignment_id;
      UPDATE dhalaos SET status = 'waiting_for_driver' WHERE id = v_assignment.dhalao_id;
      INSERT INTO automation_logs (dhalao_name, fill_level, status)
      VALUES (v_dhalao.dhalao_name, v_dhalao.fill_level,
              '[Phase20] All drivers exhausted. No available driver found.');
      RETURN;
    END IF;

    SELECT availability_mode INTO v_driver_mode
    FROM drivers WHERE id = v_next_queue.driver_id;

    IF v_driver_mode = 'available' THEN
      EXIT;
    ELSE
      UPDATE assignment_queues SET status = 'skipped' WHERE id = v_next_queue.id;
      INSERT INTO automation_logs (assignment_id, driver_id, status)
      VALUES (p_assignment_id, v_next_queue.driver_id,
              '[Phase20] Skipped: driver availability_mode = ' || COALESCE(v_driver_mode, 'null'));
    END IF;
  END LOOP;

  UPDATE assignment_queues SET status = 'notified' WHERE id = v_next_queue.id;

  IF v_assignment.driver_id IS NULL THEN
    UPDATE assignments
    SET driver_id   = v_next_queue.driver_id,
        status      = 'pending',
        assigned_at = NOW(),
        distance_km = v_next_queue.distance_km
    WHERE id = p_assignment_id;
    v_new_assignment_id := p_assignment_id;
  ELSE
    INSERT INTO assignments (dhalao_id, driver_id, status, assigned_at, distance_km)
    VALUES (v_assignment.dhalao_id, v_next_queue.driver_id, 'pending', NOW(), v_next_queue.distance_km)
    RETURNING id INTO v_new_assignment_id;

    UPDATE assignment_queues
    SET assignment_id = v_new_assignment_id
    WHERE assignment_id = p_assignment_id
      AND status IN ('pending', 'notified');
  END IF;

  -- [Phase 20] Auto-busy: set both status and availability_mode
  UPDATE drivers
  SET status            = 'assigned',
      availability_mode = 'busy'
  WHERE id = v_next_queue.driver_id;

  INSERT INTO automation_logs (assignment_id, driver_id, status)
  VALUES (v_new_assignment_id, v_next_queue.driver_id,
          '[Phase20] Driver status=assigned, availability_mode=busy (auto)');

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
          '[Phase20] Notification inserted');
END;
$$;


-- ────────────────────────────────────────────────────────────────
-- 3. TRIGGER: Auto-restore availability_mode on assignment completion
--    Fires when assignment.status transitions to 'completed'
-- ────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION trg_fn_restore_driver_on_completion()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed' THEN
    IF NEW.driver_id IS NOT NULL THEN
      UPDATE drivers
      SET status            = 'available',
          availability_mode = 'available'
      WHERE id = NEW.driver_id
        AND availability_mode != 'offline';

      INSERT INTO automation_logs (assignment_id, driver_id, status)
      VALUES (NEW.id, NEW.driver_id,
              '[Phase20] Assignment completed -> driver availability_mode=available (auto)');
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_restore_driver_on_completion ON assignments;
CREATE TRIGGER trg_restore_driver_on_completion
  AFTER UPDATE OF status ON assignments
  FOR EACH ROW
  EXECUTE FUNCTION trg_fn_restore_driver_on_completion();


-- ────────────────────────────────────────────────────────────────
-- 4. UPDATE check_expired_assignments / check_expired_notifications
--    Restore availability_mode on expiry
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

    UPDATE drivers
    SET status            = 'available',
        availability_mode = 'available'
    WHERE id = r.driver_id
      AND status = 'assigned'
      AND availability_mode != 'offline';

    INSERT INTO automation_logs (assignment_id, driver_id, dhalao_id, status)
    VALUES (r.id, r.driver_id, r.dhalao_id,
            '[Phase20] Assignment expired -> driver availability_mode=available (auto)');

    PERFORM assignNextNearestDriver(r.id);
  END LOOP;
END;
$$;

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

    UPDATE drivers
    SET status            = 'available',
        availability_mode = 'available'
    WHERE id = r.driver_id
      AND status = 'assigned'
      AND availability_mode != 'offline';

    INSERT INTO automation_logs (assignment_id, driver_id, dhalao_id, status)
    VALUES (r.assignment_id, r.driver_id, r.dhalao_id,
            '[Phase20] Notification expired -> driver availability_mode=available (auto)');

    PERFORM assignNextNearestDriver(r.assignment_id);
  END LOOP;
END;
$$;


-- ────────────────────────────────────────────────────────────────
-- 5. UPDATE handle_driver_offline (Phase 20 aligned)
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
  FOR v_notif IN
    SELECT n.id, n.assignment_id
    FROM notifications n
    WHERE n.driver_id = p_driver_id
      AND n.status    = 'pending'
  LOOP
    UPDATE notifications SET status = 'reassigned' WHERE id = v_notif.id;
    UPDATE assignments
    SET status = 'pending'
    WHERE id = v_notif.assignment_id AND status = 'pending';

    INSERT INTO automation_logs (assignment_id, driver_id, status)
    VALUES (v_notif.assignment_id, p_driver_id,
            '[Phase20] handle_driver_offline: cancelled pending notification, triggering reassignment');

    PERFORM assignNextNearestDriver(v_notif.assignment_id);
    v_notif_count := v_notif_count + 1;
  END LOOP;

  UPDATE assignment_queues
  SET status = 'skipped'
  WHERE driver_id = p_driver_id AND status = 'pending';

  GET DIAGNOSTICS v_queue_count = ROW_COUNT;

  INSERT INTO automation_logs (driver_id, status)
  VALUES (p_driver_id,
          '[Phase20] handle_driver_offline: purged ' || v_queue_count || ' pending queue entries');

  RETURN jsonb_build_object(
    'success',                  true,
    'notifications_cancelled',  v_notif_count,
    'queue_entries_purged',     v_queue_count
  );
END;
$$;


-- ────────────────────────────────────────────────────────────────
-- 6. Grant permissions
-- ────────────────────────────────────────────────────────────────
GRANT EXECUTE ON FUNCTION set_driver_availability(UUID, TEXT)           TO authenticated;
GRANT EXECUTE ON FUNCTION assignNextNearestDriver(UUID)                  TO authenticated;
GRANT EXECUTE ON FUNCTION handle_driver_offline(UUID)                    TO authenticated;
GRANT EXECUTE ON FUNCTION check_expired_assignments()                    TO authenticated;
GRANT EXECUTE ON FUNCTION check_expired_notifications()                  TO authenticated;
GRANT EXECUTE ON FUNCTION trg_fn_restore_driver_on_completion()          TO authenticated;


-- ────────────────────────────────────────────────────────────────
-- Verification queries (run after applying in Supabase SQL editor)
-- ────────────────────────────────────────────────────────────────
-- Check function signatures:
-- SELECT proname FROM pg_proc WHERE proname IN (
--   'set_driver_availability','assignnextnearestdriver',
--   'check_expired_assignments','handle_driver_offline',
--   'trg_fn_restore_driver_on_completion'
-- );
--
-- Check trigger exists:
-- SELECT tgname FROM pg_trigger WHERE tgname = 'trg_restore_driver_on_completion';
--
-- Verify no driver can be manually set to busy via RPC:
-- SELECT set_driver_availability('<driver-uuid>', 'busy');
-- -> Should return: {"success": false, "error": "Invalid mode: ..."}
