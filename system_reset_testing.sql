-- ============================================================
-- COMPLETE SYSTEM RESET FOR TESTING
-- Smart Dhalao Driver App — Production Supabase Database
-- ============================================================
-- SAFE VERSION: Does NOT use DISABLE TRIGGER USER (requires
-- superuser role not available in Supabase anon/service role).
--
-- Strategy: Reset tables in the correct order so triggers
-- do NOT fire undesired cascade effects:
--   1. notifications first (avoids reassignment triggers)
--   2. assignment_queues (clears queue state)
--   3. assignments (marks all non-final as expired)
--   4. drivers (sets available — triggers only fire on
--              waiting_for_driver dhalaos, so do this before
--              resetting dhalaos)
--   5. dhalaos (set fill_level=0 — triggers only fire when
--               fill_level crosses 80 threshold upward,
--               so going 0→0 is safe)
--
-- This is safe to run in the Supabase SQL Editor directly.
-- ============================================================

-- ────────────────────────────────────────────────────────────
-- STEP 1: Expire all pending notifications
--         (prevents trg_reassign_on_reject from firing)
-- ────────────────────────────────────────────────────────────
UPDATE notifications
SET status = 'expired'
WHERE status = 'pending';

-- ────────────────────────────────────────────────────────────
-- STEP 2: Expire all pending/notified assignment queue entries
-- ────────────────────────────────────────────────────────────
UPDATE assignment_queues
SET status = 'expired'
WHERE status IN ('pending', 'notified');

-- ────────────────────────────────────────────────────────────
-- STEP 3: Mark all active assignments as expired
-- ────────────────────────────────────────────────────────────
UPDATE assignments
SET
  status       = 'expired',
  completed_at = NOW()
WHERE status IN ('pending', 'accepted', 'arrived');

-- ────────────────────────────────────────────────────────────
-- STEP 4: Reset ALL drivers to available
--         Do this BEFORE resetting dhalaos.
--         (trg_driver_available fires only for dhalaos with
--          status='waiting_for_driver' AND fill_level>=80,
--          which we will clear in Step 5)
-- ────────────────────────────────────────────────────────────
UPDATE drivers
SET
  status            = 'available',
  availability_mode = 'available';

-- ────────────────────────────────────────────────────────────
-- STEP 5: Reset ALL dhalaos
--         fill_level=0 will NOT trigger trg_auto_assign because
--         that trigger only fires when fill_level crosses FROM
--         below 80 TO >= 80 (NEW.fill_level>=80 AND OLD<80).
--         Going to 0 is always safe.
-- ────────────────────────────────────────────────────────────
UPDATE dhalaos
SET
  fill_level   = 0,
  status       = 'available',
  last_emptied = NOW();

-- ────────────────────────────────────────────────────────────
-- STEP 6: Log the reset
-- ────────────────────────────────────────────────────────────
INSERT INTO automation_logs (dhalao_name, status)
VALUES ('SYSTEM', '[RESET] Full test reset completed at ' || NOW()::TEXT);


-- ============================================================
-- VERIFICATION — Run these after the reset
-- ============================================================

-- 1. Summary counts (all should be 0 except total)
SELECT
  (SELECT COUNT(*) FROM drivers)                                                      AS total_drivers,
  (SELECT COUNT(*) FROM drivers WHERE status = 'available')                           AS available_drivers,
  (SELECT COUNT(*) FROM drivers WHERE status != 'available')                          AS non_available_drivers,
  (SELECT COUNT(*) FROM drivers WHERE availability_mode != 'available')               AS non_avail_mode_drivers,
  (SELECT COUNT(*) FROM dhalaos)                                                      AS total_dhalaos,
  (SELECT COUNT(*) FROM dhalaos WHERE fill_level = 0)                                 AS empty_dhalaos,
  (SELECT COUNT(*) FROM dhalaos WHERE fill_level > 0)                                 AS non_empty_dhalaos,
  (SELECT COUNT(*) FROM dhalaos WHERE status != 'available')                          AS stuck_dhalaos,
  (SELECT COUNT(*) FROM assignments WHERE status IN ('pending','accepted','arrived'))  AS active_assignments,
  (SELECT COUNT(*) FROM notifications WHERE status = 'pending')                       AS pending_notifications,
  (SELECT COUNT(*) FROM assignment_queues WHERE status IN ('pending','notified'))      AS active_queue_entries;

-- 2. All drivers detail
SELECT id, name, phone, status, availability_mode FROM drivers ORDER BY name;

-- 3. All dhalaos detail
SELECT id, dhalao_name, fill_level, status, last_emptied FROM dhalaos ORDER BY dhalao_name;
