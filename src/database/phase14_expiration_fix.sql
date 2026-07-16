-- phase14_expiration_fix.sql
-- Restores expiration logic to rely purely on the assignments table
-- and enforces bulletproof timestamp comparison.

CREATE OR REPLACE FUNCTION check_expired_assignments()
RETURNS VOID
SECURITY DEFINER
AS $$
DECLARE
  r RECORD;
BEGIN
  -- Loop through all pending assignments that have expired (older than 5 minutes)
  -- Uses EXTRACT(EPOCH) to avoid any timezone/timestamp implicit conversion bugs
  FOR r IN 
    SELECT * FROM assignments 
    WHERE status = 'pending' 
      AND (EXTRACT(EPOCH FROM NOW()) - EXTRACT(EPOCH FROM assigned_at)) >= 300
  LOOP
    -- 1. Mark as expired
    UPDATE assignments SET status = 'expired' WHERE id = r.id;
    
    -- 2. Ensure driver is marked available again if they were assigned
    UPDATE drivers SET status = 'available' WHERE id = r.driver_id AND status = 'assigned';
    
    -- 3. Log
    INSERT INTO automation_logs (assignment_id, driver_id, dhalao_id, status)
    VALUES (r.id, r.driver_id, r.dhalao_id, 'expired (auto backend cron)');
    
    -- 4. Call engine to reassign
    PERFORM assignNextNearestDriver(r.id);
  END LOOP;
END;
$$ LANGUAGE plpgsql;

DO $$
BEGIN
  BEGIN
    -- Unschedule the broken notifications job
    PERFORM cron.unschedule('check_expired_notifications_job');
    -- Schedule the correct assignments job
    PERFORM cron.schedule('check_expired_assignments_job', '* * * * *', 'SELECT check_expired_assignments();');
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'pg_cron not enabled. Timeout must be run manually.';
  END;
END $$;
