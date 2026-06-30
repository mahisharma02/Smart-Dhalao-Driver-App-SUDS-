-- =====================================================================================
-- SMART DHALAO — DRIVER APP RLS POLICIES (PHASE 9)
-- =====================================================================================
-- Run this in the Supabase SQL Editor to secure driver app tables.

-- 1. Enable RLS on all relevant tables
ALTER TABLE public.drivers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.driver_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.driver_monthly_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dhalao_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_logs ENABLE ROW LEVEL SECURITY;

-- 2. Drop existing policies to avoid conflicts
DROP POLICY IF EXISTS "driver_read_own_profile" ON public.drivers;
DROP POLICY IF EXISTS "driver_update_own_profile" ON public.drivers;
DROP POLICY IF EXISTS "driver_read_own_assignments" ON public.assignments;
DROP POLICY IF EXISTS "driver_update_own_assignments" ON public.assignments;
DROP POLICY IF EXISTS "driver_read_own_notifications" ON public.notifications;
DROP POLICY IF EXISTS "driver_update_own_notifications" ON public.notifications;
DROP POLICY IF EXISTS "driver_manage_own_locations" ON public.driver_locations;
DROP POLICY IF EXISTS "driver_read_own_stats" ON public.driver_monthly_stats;

-- 3. Base Grants
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.drivers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.assignments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notifications TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.driver_locations TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.driver_monthly_stats TO authenticated;

-- 4. Drivers Table Policies
CREATE POLICY "driver_read_own_profile" ON public.drivers
FOR SELECT TO authenticated USING (auth.uid() = auth_user_id);

CREATE POLICY "driver_update_own_profile" ON public.drivers
FOR UPDATE TO authenticated USING (auth.uid() = auth_user_id);

-- 5. Assignments Table Policies
CREATE POLICY "driver_read_own_assignments" ON public.assignments
FOR SELECT TO authenticated USING (
  driver_id IN (SELECT id FROM public.drivers WHERE auth_user_id = auth.uid())
);

CREATE POLICY "driver_update_own_assignments" ON public.assignments
FOR UPDATE TO authenticated USING (
  driver_id IN (SELECT id FROM public.drivers WHERE auth_user_id = auth.uid())
);

-- 6. Notifications Table Policies
CREATE POLICY "driver_read_own_notifications" ON public.notifications
FOR SELECT TO authenticated USING (
  driver_id IN (SELECT id FROM public.drivers WHERE auth_user_id = auth.uid())
);

CREATE POLICY "driver_update_own_notifications" ON public.notifications
FOR UPDATE TO authenticated USING (
  driver_id IN (SELECT id FROM public.drivers WHERE auth_user_id = auth.uid())
);

-- 7. Driver Locations Table Policies
CREATE POLICY "driver_manage_own_locations" ON public.driver_locations
FOR ALL TO authenticated USING (
  driver_id IN (SELECT id FROM public.drivers WHERE auth_user_id = auth.uid())
) WITH CHECK (
  driver_id IN (SELECT id FROM public.drivers WHERE auth_user_id = auth.uid())
);

-- 8. Driver Monthly Stats Policies
CREATE POLICY "driver_read_own_stats" ON public.driver_monthly_stats
FOR SELECT TO authenticated USING (
  driver_id IN (SELECT id FROM public.drivers WHERE auth_user_id = auth.uid())
);
