-- ============================================================
-- Smart Dhalao Driver App — Phase 3 Database Migration
-- (Driver Performance & Incentive System)
-- Run this ENTIRE script in Supabase SQL Editor (once)
-- ============================================================

-- 1. Create driver_monthly_stats Table
CREATE TABLE IF NOT EXISTS driver_monthly_stats (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  driver_id UUID REFERENCES drivers(id) ON DELETE CASCADE,
  month INT NOT NULL,
  year INT NOT NULL,
  completed_jobs INT DEFAULT 0,
  accepted_jobs INT DEFAULT 0,
  rejected_jobs INT DEFAULT 0,
  expired_jobs INT DEFAULT 0,
  acceptance_rate FLOAT DEFAULT 100.0,
  average_response_time_seconds INT DEFAULT 0,
  average_trip_distance_km FLOAT DEFAULT 0.0,
  monthly_bonus INT DEFAULT 0,
  base_salary INT DEFAULT 10000,
  total_salary INT DEFAULT 10000,
  performance_rating FLOAT DEFAULT 5.0,
  badge TEXT DEFAULT 'Bronze Driver',
  target_jobs INT DEFAULT 60,
  target_progress INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(driver_id, month, year)
);

-- Enable RLS for driver_monthly_stats
ALTER TABLE driver_monthly_stats ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "auth_all" ON driver_monthly_stats;
CREATE POLICY "auth_all" ON driver_monthly_stats FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 2. Modify Drivers Table
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS monthly_completed_jobs INT DEFAULT 0;
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS lifetime_completed_jobs INT DEFAULT 0;
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS monthly_bonus INT DEFAULT 0;
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS base_salary INT DEFAULT 10000;
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS total_salary INT DEFAULT 10000;
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS current_badge TEXT DEFAULT 'Bronze Driver';
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS performance_rating FLOAT DEFAULT 5.0;
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS average_response_time INT DEFAULT 0;
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS average_trip_distance FLOAT DEFAULT 0.0;
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS last_bonus_update TIMESTAMPTZ DEFAULT NOW();

-- Setup Realtime for driver_monthly_stats
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'driver_monthly_stats'
  ) THEN
    EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE driver_monthly_stats';
  END IF;
END
$$;

-- 3. Core Calculation Trigger Function
CREATE OR REPLACE FUNCTION trg_fn_calculate_driver_stats()
RETURNS TRIGGER 
SECURITY DEFINER
AS $$
DECLARE
  v_driver_id UUID;
  v_month INT := EXTRACT(MONTH FROM NOW());
  v_year INT := EXTRACT(YEAR FROM NOW());
  v_completed INT;
  v_lifetime_completed INT;
  v_accepted INT;
  v_rejected INT;
  v_expired INT;
  v_total_notifications INT;
  v_acceptance_rate FLOAT;
  v_avg_response_time INT;
  v_avg_distance FLOAT;
  v_bonus INT;
  v_base_salary INT;
  v_total_salary INT;
  v_badge TEXT;
  v_rating FLOAT;
  v_target_progress INT;
BEGIN
  -- Determine which driver triggered this
  IF TG_TABLE_NAME = 'assignments' THEN
    v_driver_id := NEW.driver_id;
  ELSIF TG_TABLE_NAME = 'notifications' THEN
    v_driver_id := NEW.driver_id;
  END IF;

  IF v_driver_id IS NULL THEN RETURN NEW; END IF;

  -- Ensure monthly stats row exists
  INSERT INTO driver_monthly_stats (driver_id, month, year)
  VALUES (v_driver_id, v_month, v_year)
  ON CONFLICT DO NOTHING;

  -- Count completed jobs this month
  SELECT COUNT(*) INTO v_completed
  FROM assignments
  WHERE driver_id = v_driver_id AND status = 'completed'
    AND EXTRACT(MONTH FROM completed_at) = v_month
    AND EXTRACT(YEAR FROM completed_at) = v_year;

  -- Count lifetime completed jobs
  SELECT COUNT(*) INTO v_lifetime_completed
  FROM assignments
  WHERE driver_id = v_driver_id AND status = 'completed';

  -- Acceptance statistics (for this month)
  SELECT COUNT(*) INTO v_accepted
  FROM notifications
  WHERE driver_id = v_driver_id AND status = 'accepted'
    AND EXTRACT(MONTH FROM created_at) = v_month
    AND EXTRACT(YEAR FROM created_at) = v_year;

  SELECT COUNT(*) INTO v_rejected
  FROM notifications
  WHERE driver_id = v_driver_id AND status = 'rejected'
    AND EXTRACT(MONTH FROM created_at) = v_month
    AND EXTRACT(YEAR FROM created_at) = v_year;

  SELECT COUNT(*) INTO v_expired
  FROM notifications
  WHERE driver_id = v_driver_id AND status = 'expired'
    AND EXTRACT(MONTH FROM created_at) = v_month
    AND EXTRACT(YEAR FROM created_at) = v_year;

  v_total_notifications := v_accepted + v_rejected + v_expired;
  
  IF v_total_notifications > 0 THEN
    v_acceptance_rate := ROUND((v_accepted::FLOAT / v_total_notifications::FLOAT) * 100.0, 1);
  ELSE
    v_acceptance_rate := 100.0;
  END IF;

  -- Average response time (seconds) - difference between created_at and accepted_at in assignments?
  -- Wait, assignments don't have accepted_at in the prompt schema, let's use assignments.assigned_at and assignments.accepted_at
  SELECT COALESCE(AVG(EXTRACT(EPOCH FROM (accepted_at - assigned_at))), 0) INTO v_avg_response_time
  FROM assignments
  WHERE driver_id = v_driver_id AND status IN ('completed', 'accepted', 'arrived')
    AND accepted_at IS NOT NULL AND assigned_at IS NOT NULL
    AND EXTRACT(MONTH FROM assigned_at) = v_month
    AND EXTRACT(YEAR FROM assigned_at) = v_year;

  -- Average distance
  SELECT COALESCE(AVG(distance_km), 0.0) INTO v_avg_distance
  FROM assignments
  WHERE driver_id = v_driver_id AND status = 'completed'
    AND EXTRACT(MONTH FROM completed_at) = v_month
    AND EXTRACT(YEAR FROM completed_at) = v_year;

  -- Bonus and Salary
  SELECT base_salary INTO v_base_salary FROM drivers WHERE id = v_driver_id;
  IF v_base_salary IS NULL THEN v_base_salary := 10000; END IF;

  v_bonus := v_completed * 25;
  v_total_salary := v_base_salary + v_bonus;

  -- Target Progress (Max 100%)
  v_target_progress := LEAST(ROUND((v_completed::FLOAT / 60.0) * 100.0), 100);

  -- Badges (Based on lifetime jobs)
  IF v_lifetime_completed >= 250 THEN v_badge := 'Diamond Driver';
  ELSIF v_lifetime_completed >= 150 THEN v_badge := 'Platinum Driver';
  ELSIF v_lifetime_completed >= 100 THEN v_badge := 'Gold Driver';
  ELSIF v_lifetime_completed >= 50 THEN v_badge := 'Silver Driver';
  ELSIF v_lifetime_completed >= 25 THEN v_badge := 'Bronze Driver';
  ELSE v_badge := 'Rookie Driver';
  END IF;

  -- Performance Rating (Max 5.0)
  v_rating := 5.0;
  -- Penalize for bad acceptance rate
  IF v_acceptance_rate < 50.0 THEN v_rating := v_rating - 1.5;
  ELSIF v_acceptance_rate < 80.0 THEN v_rating := v_rating - 0.5;
  END IF;
  -- Penalize for slow response (over 2 mins)
  IF v_avg_response_time > 120 THEN v_rating := v_rating - 0.5; END IF;
  -- Bonus for high completion
  IF v_completed > 40 AND v_rating < 5.0 THEN v_rating := LEAST(5.0, v_rating + 0.2); END IF;
  -- Bound between 1.0 and 5.0
  v_rating := GREATEST(1.0, LEAST(5.0, ROUND(v_rating::NUMERIC, 1)));

  -- Update Monthly Stats
  UPDATE driver_monthly_stats SET
    completed_jobs = v_completed,
    accepted_jobs = v_accepted,
    rejected_jobs = v_rejected,
    expired_jobs = v_expired,
    acceptance_rate = v_acceptance_rate,
    average_response_time_seconds = v_avg_response_time,
    average_trip_distance_km = ROUND(v_avg_distance::NUMERIC, 2),
    monthly_bonus = v_bonus,
    base_salary = v_base_salary,
    total_salary = v_total_salary,
    performance_rating = v_rating,
    badge = v_badge,
    target_progress = v_target_progress,
    updated_at = NOW()
  WHERE driver_id = v_driver_id AND month = v_month AND year = v_year;

  -- Update Drivers Table
  UPDATE drivers SET
    monthly_completed_jobs = v_completed,
    lifetime_completed_jobs = v_lifetime_completed,
    monthly_bonus = v_bonus,
    base_salary = v_base_salary,
    total_salary = v_total_salary,
    current_badge = v_badge,
    performance_rating = v_rating,
    average_response_time = v_avg_response_time,
    average_trip_distance = ROUND(v_avg_distance::NUMERIC, 2),
    last_bonus_update = NOW()
  WHERE id = v_driver_id;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Attach triggers to recalculate when assignments or notifications change
DROP TRIGGER IF EXISTS trg_driver_stats_assignment ON assignments;
CREATE TRIGGER trg_driver_stats_assignment
AFTER UPDATE OF status ON assignments
FOR EACH ROW
EXECUTE FUNCTION trg_fn_calculate_driver_stats();

DROP TRIGGER IF EXISTS trg_driver_stats_notification ON notifications;
CREATE TRIGGER trg_driver_stats_notification
AFTER UPDATE OF status ON notifications
FOR EACH ROW
EXECUTE FUNCTION trg_fn_calculate_driver_stats();

-- Initial sync script for existing data (Optional but good)
-- DO $$
-- DECLARE
--   r RECORD;
-- BEGIN
--   FOR r IN SELECT * FROM assignments WHERE status = 'completed' LOOP
--     UPDATE assignments SET status = 'completed' WHERE id = r.id; -- Will trigger the recalculation
--   END LOOP;
-- END $$;
