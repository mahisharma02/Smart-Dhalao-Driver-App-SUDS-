-- ============================================================
-- Smart Dhalao — Phase 10: COMPLETE COLLECTION FINAL FIX
-- Run this ENTIRE script in Supabase SQL Editor
-- Fixes all bugs in the assignment completion workflow
-- ============================================================

-- ── STEP 1: Add missing columns to drivers table if not exist ──
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS is_available BOOLEAN DEFAULT true;
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS current_assignment_id UUID;

-- ── STEP 2: Sync is_available with status for existing rows ───
UPDATE drivers SET is_available = (status = 'available');

-- ── STEP 3: Drop the old auto-complete trigger so complete_collection
--            doesn't cause a double-completion race condition ────────
DROP TRIGGER IF EXISTS trg_auto_complete ON dhalaos;
-- We keep the function but disable the trigger.
-- complete_collection() is now the single source of truth.

-- ── STEP 3b: MUST DROP old function before changing return type ───
-- PostgreSQL error 42P13: cannot change return type of existing function
-- Old function returns VOID; new one returns JSONB — must DROP first.
DROP FUNCTION IF EXISTS complete_collection(uuid, uuid, uuid, uuid);

-- ── STEP 4: THE DEFINITIVE complete_collection() FUNCTION ─────────
CREATE OR REPLACE FUNCTION complete_collection(
  p_assignment_id UUID,
  p_driver_id     UUID,
  p_dhalao_id     UUID,
  p_proof_id      UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_dhalao_name TEXT;
  v_notification_id UUID;
BEGIN
  -- Log: Step 1 — Received
  INSERT INTO automation_logs (assignment_id, driver_id, status)
  VALUES (p_assignment_id, p_driver_id, 'complete_collection() called');

  -- Validate: assignment must exist and belong to this driver
  IF NOT EXISTS (
    SELECT 1 FROM assignments
    WHERE id = p_assignment_id
      AND driver_id = p_driver_id
      AND status IN ('accepted', 'arrived')
  ) THEN
    INSERT INTO automation_logs (assignment_id, driver_id, status)
    VALUES (p_assignment_id, p_driver_id, 'FAILED: Assignment not found or wrong status');
    RETURN jsonb_build_object('success', false, 'error', 'Assignment not found, already completed, or does not belong to this driver');
  END IF;

  -- Validate: dhalao must exist
  SELECT dhalao_name INTO v_dhalao_name FROM dhalaos WHERE id = p_dhalao_id;
  IF v_dhalao_name IS NULL THEN
    INSERT INTO automation_logs (assignment_id, driver_id, status)
    VALUES (p_assignment_id, p_driver_id, 'FAILED: Dhalao not found: ' || p_dhalao_id::TEXT);
    RETURN jsonb_build_object('success', false, 'error', 'Dhalao not found');
  END IF;

  -- Log: Step 2 — Validation passed
  INSERT INTO automation_logs (assignment_id, driver_id, status)
  VALUES (p_assignment_id, p_driver_id, 'Validation passed. Beginning atomic updates.');

  -- ── UPDATE 1: Reset Dhalao (fill_level=0, status=empty) ────────
  UPDATE dhalaos
  SET
    fill_level      = 0,
    status          = 'empty',
    last_collected_at = NOW(),
    last_emptied    = NOW()   -- keep for backward compat
  WHERE id = p_dhalao_id;

  INSERT INTO automation_logs (assignment_id, driver_id, status)
  VALUES (p_assignment_id, p_driver_id, 'Step 1/5 ✓ Dhalao reset to 0%');

  -- ── UPDATE 2: Complete the Assignment ──────────────────────────
  UPDATE assignments
  SET
    status        = 'completed',
    completed_at  = NOW()
  WHERE id = p_assignment_id;

  INSERT INTO automation_logs (assignment_id, driver_id, status)
  VALUES (p_assignment_id, p_driver_id, 'Step 2/5 ✓ Assignment marked completed');

  -- ── UPDATE 3: Free the Driver ──────────────────────────────────
  UPDATE drivers
  SET
    status                = 'available',
    is_available          = true,
    current_assignment_id = NULL
  WHERE id = p_driver_id;

  INSERT INTO automation_logs (assignment_id, driver_id, status)
  VALUES (p_assignment_id, p_driver_id, 'Step 3/5 ✓ Driver marked available');

  -- ── UPDATE 4: Mark Notification Completed ─────────────────────
  SELECT id INTO v_notification_id
  FROM notifications
  WHERE assignment_id = p_assignment_id
    AND driver_id = p_driver_id
    AND status = 'accepted'
  LIMIT 1;

  IF v_notification_id IS NOT NULL THEN
    UPDATE notifications
    SET
      status  = 'completed',
      is_read = true
    WHERE id = v_notification_id;

    INSERT INTO automation_logs (assignment_id, driver_id, status)
    VALUES (p_assignment_id, p_driver_id, 'Step 4/5 ✓ Notification marked completed');
  ELSE
    INSERT INTO automation_logs (assignment_id, driver_id, status)
    VALUES (p_assignment_id, p_driver_id, 'Step 4/5 ⚠ No accepted notification found (skipped)');
  END IF;

  -- ── UPDATE 5: Verify proof if provided ────────────────────────
  IF p_proof_id IS NOT NULL THEN
    UPDATE collection_proofs
    SET verification_status = 'verified'
    WHERE id = p_proof_id;

    INSERT INTO automation_logs (assignment_id, driver_id, status)
    VALUES (p_assignment_id, p_driver_id, 'Step 5/5 ✓ Proof verified');
  ELSE
    INSERT INTO automation_logs (assignment_id, driver_id, status)
    VALUES (p_assignment_id, p_driver_id, 'Step 5/5 - No proof ID provided (skipped)');
  END IF;

  -- ── Record Dhalao History ──────────────────────────────────────
  INSERT INTO dhalao_history (dhalao_id, fill_level)
  VALUES (p_dhalao_id, 0);

  -- ── Final Log ──────────────────────────────────────────────────
  INSERT INTO automation_logs (dhalao_name, driver_id, assignment_id, status)
  VALUES (v_dhalao_name, p_driver_id, p_assignment_id, 'Transaction committed ✓ — All updates successful');

  RETURN jsonb_build_object(
    'success', true,
    'assignment_id', p_assignment_id,
    'driver_id', p_driver_id,
    'dhalao_id', p_dhalao_id,
    'dhalao_name', v_dhalao_name,
    'message', 'Collection completed successfully'
  );

EXCEPTION WHEN OTHERS THEN
  -- Log the exact SQL error
  INSERT INTO automation_logs (assignment_id, driver_id, status)
  VALUES (
    p_assignment_id,
    p_driver_id,
    'EXCEPTION in complete_collection: ' || SQLERRM || ' | SQLSTATE: ' || SQLSTATE
  );
  RETURN jsonb_build_object(
    'success', false,
    'error', SQLERRM,
    'sqlstate', SQLSTATE
  );
END;
$$;

-- ── STEP 5: Grant execution to authenticated role ──────────────
GRANT EXECUTE ON FUNCTION complete_collection(UUID, UUID, UUID, UUID) TO authenticated;

-- ── STEP 6: Ensure Realtime is enabled on all critical tables ──
DO $$
DECLARE
  t TEXT;
  tables_to_add TEXT[] := ARRAY[
    'dhalaos', 'assignments', 'drivers', 'notifications',
    'collection_proofs', 'driver_locations', 'automation_logs'
  ];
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

-- ── STEP 7: Add last_collected_at column if missing ─────────── 
ALTER TABLE dhalaos ADD COLUMN IF NOT EXISTS last_collected_at TIMESTAMPTZ;

-- ── STEP 8: Restore trg_driver_available so freed driver is
--            instantly considered for 'waiting_for_driver' dhalaos ─
CREATE OR REPLACE FUNCTION trg_fn_driver_available()
RETURNS TRIGGER AS $$
DECLARE
  v_dhalao_id UUID;
  v_assign_id UUID;
BEGIN
  IF NEW.status = 'available' AND (OLD.status IS NULL OR OLD.status != 'available') THEN
    FOR v_dhalao_id IN
      SELECT id FROM dhalaos
      WHERE status = 'waiting_for_driver' AND fill_level >= 80
    LOOP
      SELECT id INTO v_assign_id
      FROM assignments
      WHERE dhalao_id = v_dhalao_id AND status NOT IN ('completed')
      ORDER BY assigned_at DESC
      LIMIT 1;

      IF v_assign_id IS NULL THEN
        PERFORM create_assignment_for_dhalao(v_dhalao_id);
      ELSE
        PERFORM assignNextNearestDriver(v_assign_id);
      END IF;
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_driver_available ON drivers;
CREATE TRIGGER trg_driver_available
  AFTER UPDATE OF status ON drivers
  FOR EACH ROW
  EXECUTE FUNCTION trg_fn_driver_available();

-- ── STEP 9: Verify the function exists ────────────────────────
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc
    WHERE proname = 'complete_collection'
  ) THEN
    INSERT INTO automation_logs (status)
    VALUES ('Phase 10 migration SUCCESS: complete_collection() installed');
  ELSE
    RAISE EXCEPTION 'complete_collection() was NOT created!';
  END IF;
END;
$$;

-- ── VERIFICATION QUERIES ───────────────────────────────────────
-- Run these to verify:
-- SELECT proname, prosrc FROM pg_proc WHERE proname = 'complete_collection';
-- SELECT trigger_name, event_object_table FROM information_schema.triggers WHERE trigger_schema = 'public';
-- SELECT * FROM automation_logs ORDER BY created_at DESC LIMIT 10;
