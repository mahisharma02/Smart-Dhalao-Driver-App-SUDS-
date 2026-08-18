-- ============================================================
-- COMPLETE SYSTEM RESET FOR TESTING  (v3 — Schema-Verified)
-- Smart Dhalao Driver App — Production Database
-- ============================================================
-- VERIFIED against actual schema on 2026-08-17:
--
-- CONFIRMED TABLES:
--   assignments         (id, dhalao_id, driver_id, status, assigned_at,
--                        accepted_at, completed_at, distance_km)
--   assignment_queues   (id, assignment_id, driver_id, distance_km,
--                        queue_order, status, created_at)
--   automation_logs     (id, dhalao_name, fill_level, driver_id,
--                        distance_km, assignment_id, notification_id, status)
--   collection_proofs   (id, assignment_id, driver_id, dhalao_id, ...)
--   dhalaos             (id, dhalao_name, fill_level, status, last_emptied,
--                        last_collected_at, ...)
--   drivers             (id, name, email, status, availability_mode,
--                        is_available, current_assignment_id, ...)
--   notifications       (id, driver_id, dhalao_id, assignment_id, status,
--                        expires_at, is_read, ...)
--
-- CONFIRMED TRIGGERS ON dhalaos:
--   trg_auto_assign: AFTER UPDATE → trg_fn_auto_assign()
--     Only fires when fill_level crosses FROM <80 TO >=80.
--     Setting fill_level=0 is ALWAYS SAFE (no trigger fires).
--
-- CONFIRMED TRIGGERS ON assignments:
--   trg_restore_driver_on_completion: AFTER UPDATE
--     Fires when status → 'completed'. Sets driver available.
--   assignment_status_trigger: AFTER UPDATE (sets driver status only)
--   auto_restore_driver_trigger: AFTER UPDATE (legacy, checks status='busy')
--   trg_block_offline_assignment: BEFORE INSERT/UPDATE
--     Blocks assignments to offline drivers.
--
-- SAFE EXECUTION ORDER:
--   1. Expire notifications (prevents reassignment cascade)
--   2. Expire assignment_queues (prevents queue processing)
--   3. Expire assignments (triggers fire but driver already
--      being set in step 4, and assignment status change to
--      'expired' won't trigger trg_restore since it only fires
--      on 'completed' — see trigger source)
--   4. Reset drivers (status + availability_mode + is_available)
--   5. Reset dhalaos (fill_level=0, status=available)
--      Going TO 0 never triggers trg_auto_assign.
-- ============================================================

BEGIN;

-- ── STEP 1: Expire all pending notifications ─────────────────
-- Prevents trg_reassign/handle_driver_offline cascades.
UPDATE public.notifications
SET
  status  = 'expired',
  is_read = true
WHERE status = 'pending';

-- ── STEP 2: Expire all pending/notified queue entries ─────────
-- Real statuses in assignment_queues: pending, notified, skipped, completed, expired
UPDATE public.assignment_queues
SET status = 'expired'
WHERE status IN ('pending', 'notified');

-- ── STEP 3: Expire all active assignments ─────────────────────
-- These statuses are active: pending, accepted, arrived
-- Note: trg_restore_driver_on_completion only fires on 'completed'
-- so changing to 'expired' does NOT trigger the driver restore.
-- We reset drivers manually in step 4.
UPDATE public.assignments
SET
  status       = 'expired',
  completed_at = NOW()
WHERE status IN ('pending', 'accepted', 'arrived');

-- ── STEP 4: Reset ALL drivers ─────────────────────────────────
-- Reset ALL three availability fields together:
--   status            → 'available'  (operational state)
--   availability_mode → 'available'  (driver preference — MUST match)
--   is_available      → true         (legacy boolean field)
--   current_assignment_id → NULL     (clear any active assignment ref)
--
-- CRITICAL: Both status AND availability_mode must be 'available'
-- for create_assignment_for_dhalao() to select this driver.
-- Resetting only status but not availability_mode leaves the driver
-- invisible to the assignment engine.
UPDATE public.drivers
SET
  status                = 'available',
  availability_mode     = 'available',
  is_available          = true,
  current_assignment_id = NULL;

-- ── STEP 5: Reset ALL dhalaos ─────────────────────────────────
-- fill_level = 0 NEVER triggers trg_auto_assign because
-- trg_fn_auto_assign only fires when:
--   NEW.fill_level >= 80 AND (OLD.fill_level IS NULL OR OLD.fill_level < 80)
-- Going to 0 never satisfies NEW.fill_level >= 80.
UPDATE public.dhalaos
SET
  fill_level         = 0,
  status             = 'available',
  last_emptied       = NOW(),
  last_collected_at  = NOW();

-- ── STEP 6: Log the reset ─────────────────────────────────────
INSERT INTO public.automation_logs (dhalao_name, status)
VALUES ('SYSTEM', '[RESET v3] Full test reset completed at ' || NOW()::TEXT);

COMMIT;

-- ============================================================
-- VERIFICATION — Run immediately after to confirm success
-- ============================================================

SELECT
  'DRIVERS' AS category,
  COUNT(*) FILTER (WHERE status = 'available')            AS available,
  COUNT(*) FILTER (WHERE status != 'available')           AS non_available,
  COUNT(*) FILTER (WHERE availability_mode = 'available') AS mode_available,
  COUNT(*) FILTER (WHERE availability_mode != 'available')AS mode_non_available,
  COUNT(*) AS total
FROM public.drivers

UNION ALL

SELECT
  'DHALAOS',
  COUNT(*) FILTER (WHERE fill_level = 0),
  COUNT(*) FILTER (WHERE fill_level > 0),
  COUNT(*) FILTER (WHERE status = 'available'),
  COUNT(*) FILTER (WHERE status != 'available'),
  COUNT(*)
FROM public.dhalaos

UNION ALL

SELECT
  'ASSIGNMENTS (active)',
  COUNT(*) FILTER (WHERE status = 'pending'),
  COUNT(*) FILTER (WHERE status = 'accepted'),
  COUNT(*) FILTER (WHERE status = 'arrived'),
  COUNT(*) FILTER (WHERE status NOT IN ('expired','completed','rejected')),
  COUNT(*)
FROM public.assignments

UNION ALL

SELECT
  'NOTIFICATIONS (active)',
  COUNT(*) FILTER (WHERE status = 'pending'),
  0, 0,
  COUNT(*) FILTER (WHERE status NOT IN ('expired','completed','rejected','accepted','reassigned')),
  COUNT(*)
FROM public.notifications

UNION ALL

SELECT
  'QUEUES (active)',
  COUNT(*) FILTER (WHERE status = 'pending'),
  COUNT(*) FILTER (WHERE status = 'notified'),
  0, 0,
  COUNT(*)
FROM public.assignment_queues;
