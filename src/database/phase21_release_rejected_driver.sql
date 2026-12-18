-- Optional follow-up for a database already migrated through Phase 20.
-- Apply to a staging database first. This script changes functions/triggers only.
BEGIN;

-- Restore a reserved driver after a terminal unsuccessful assignment, unless
-- they have another live assignment. Phase 20 marks drivers busy at dispatch.
CREATE OR REPLACE FUNCTION public.trg_fn_release_unsuccessful_driver()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.status IN ('rejected', 'expired', 'cancelled')
     AND OLD.status IS DISTINCT FROM NEW.status
     AND NEW.driver_id IS NOT NULL THEN
    UPDATE public.drivers AS d
       SET status = 'available', availability_mode = 'available'
     WHERE d.id = NEW.driver_id
       AND d.availability_mode = 'busy'
       AND NOT EXISTS (
         SELECT 1 FROM public.assignments AS a
          WHERE a.driver_id = d.id
            AND a.id <> NEW.id
            AND a.status IN ('pending', 'accepted', 'arrived')
       );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_release_unsuccessful_driver ON public.assignments;
CREATE TRIGGER trg_release_unsuccessful_driver
AFTER UPDATE OF status ON public.assignments
FOR EACH ROW EXECUTE FUNCTION public.trg_fn_release_unsuccessful_driver();

-- A pending-only update prevents a cron snapshot from expiring a trip that
-- was accepted concurrently. Mark the notification expired as well.
CREATE OR REPLACE FUNCTION public.check_expired_assignments()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT id, driver_id, dhalao_id FROM public.assignments
    WHERE status = 'pending' AND assigned_at <= now() - interval '5 minutes'
    FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE public.notifications SET status = 'expired'
    WHERE assignment_id = r.id AND status = 'pending';
    UPDATE public.assignments SET status = 'expired'
    WHERE id = r.id AND status = 'pending';
    IF FOUND THEN
      PERFORM public.assignNextNearestDriver(r.id);
    END IF;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.check_expired_notifications()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM public.check_expired_assignments();
END;
$$;

REVOKE EXECUTE ON FUNCTION public.trg_fn_release_unsuccessful_driver() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.check_expired_assignments() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.check_expired_notifications() FROM PUBLIC, anon, authenticated;
COMMIT;
