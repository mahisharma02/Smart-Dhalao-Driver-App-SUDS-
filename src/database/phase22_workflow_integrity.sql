-- Apply after phase 20/21. Compatible with the deployed DRVR_APP schema.
BEGIN;
-- The existing function wrote 'completed', which the old check rejected.
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notification_status_check;
ALTER TABLE public.notifications ADD CONSTRAINT notification_status_check
  CHECK (status IN ('pending','accepted','rejected','expired','completed','reassigned'));

-- Reject out-of-range sensor values, including on existing installations.
ALTER TABLE public.dhalaos ADD CONSTRAINT dhalao_fill_level_range CHECK (fill_level BETWEEN 0 AND 100) NOT VALID;

-- A single status trigger releases drivers, without clobbering a new trip.
CREATE OR REPLACE FUNCTION public.trigger_assignment_status_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.status IN ('completed','rejected','expired') AND OLD.status IS DISTINCT FROM NEW.status THEN
    UPDATE drivers d SET
      status = CASE WHEN d.availability_mode='offline' THEN 'offline' ELSE 'available' END,
      availability_mode = CASE WHEN d.availability_mode='offline' THEN 'offline' ELSE 'available' END,
      is_available = d.availability_mode <> 'offline',
      current_assignment_id = NULL,
      completed_jobs = COALESCE(d.completed_jobs,0) + CASE WHEN NEW.status='completed' THEN 1 ELSE 0 END
    WHERE d.id=NEW.driver_id AND NOT EXISTS (
      SELECT 1 FROM assignments a WHERE a.driver_id=d.id AND a.id<>NEW.id
      AND a.status IN ('pending','accepted','arrived','in_progress'));
  END IF;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS auto_restore_driver_trigger ON public.assignments;
DROP TRIGGER IF EXISTS trg_restore_driver_on_completion ON public.assignments;
DROP TRIGGER IF EXISTS trg_release_unsuccessful_driver ON public.assignments;

-- Reassignment is idempotent, and skips drivers who are no longer eligible.
CREATE OR REPLACE FUNCTION public.assignnextnearestdriver(p_assignment_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  a assignments%ROWTYPE;
  h dhalaos%ROWTYPE;
  q assignment_queues%ROWTYPE;
  next_id uuid;
  eligible uuid;
BEGIN
  SELECT * INTO a FROM assignments WHERE id=p_assignment_id FOR UPDATE;
  IF NOT FOUND OR a.status NOT IN ('pending','rejected','expired') THEN RETURN; END IF;
  IF a.status='pending' AND a.driver_id IS NOT NULL THEN RETURN; END IF;
  SELECT * INTO h FROM dhalaos WHERE id=a.dhalao_id;
  IF NOT FOUND OR h.fill_level < 80 THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM assignments WHERE dhalao_id=a.dhalao_id AND id<>a.id
             AND status IN ('pending','accepted','arrived','in_progress')) THEN RETURN; END IF;
  UPDATE assignment_queues SET status=CASE WHEN a.status='expired' THEN 'expired' ELSE 'rejected' END
    WHERE assignment_id=a.id AND status='notified';
  LOOP
    SELECT * INTO q FROM assignment_queues WHERE assignment_id=a.id AND status='pending'
      ORDER BY queue_order,id LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN
      IF a.status='pending' THEN UPDATE assignments SET status='expired' WHERE id=a.id; END IF;
      UPDATE dhalaos SET status='waiting_for_driver' WHERE id=a.dhalao_id;
      RETURN;
    END IF;
    SELECT d.id INTO eligible FROM drivers d WHERE d.id=q.driver_id
      AND d.status='available' AND d.availability_mode='available'
      AND NOT EXISTS (SELECT 1 FROM assignments x WHERE x.driver_id=d.id
        AND x.status IN ('pending','accepted','arrived','in_progress'))
      FOR NO KEY UPDATE OF d SKIP LOCKED;
    IF FOUND THEN EXIT; END IF;
    UPDATE assignment_queues SET status='skipped' WHERE id=q.id;
  END LOOP;
  UPDATE assignment_queues SET status='notified' WHERE id=q.id;
  IF a.driver_id IS NULL AND a.status='pending' THEN
    UPDATE assignments SET driver_id=q.driver_id, assigned_at=now(),distance_km=q.distance_km WHERE id=a.id;
    next_id:=a.id;
  ELSE
    INSERT INTO assignments(dhalao_id,driver_id,status,assigned_at,distance_km)
      VALUES(a.dhalao_id,q.driver_id,'pending',now(),q.distance_km) RETURNING id INTO next_id;
    UPDATE assignment_queues SET assignment_id=next_id
      WHERE assignment_id=a.id AND status IN ('pending','notified');
  END IF;
  UPDATE dhalaos SET status='assigned' WHERE id=a.dhalao_id;
  UPDATE drivers SET status='assigned',availability_mode='busy',is_available=false,current_assignment_id=next_id
    WHERE id=q.driver_id;
  INSERT INTO notifications(driver_id,assignment_id,dhalao_id,title,message,status,expires_at,is_read)
  VALUES(q.driver_id,next_id,a.dhalao_id,'New Assignment',
    'Dhalao at '||COALESCE(h.address,h.dhalao_name)||' needs collection. Fill level: '||h.fill_level||'%',
    'pending',now()+interval '5 minutes',false);
END; $$;

CREATE OR REPLACE FUNCTION public.create_assignment_for_dhalao(p_dhalao_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE h dhalaos%ROWTYPE; a_id uuid; n int;
BEGIN
  SELECT * INTO h FROM dhalaos WHERE id=p_dhalao_id FOR UPDATE;
  IF NOT FOUND OR h.fill_level < 80 THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM assignments WHERE dhalao_id=h.id
             AND status IN ('pending','accepted','arrived','in_progress')) THEN RETURN; END IF;
  INSERT INTO assignments(dhalao_id,status,assigned_at) VALUES(h.id,'pending',now()) RETURNING id INTO a_id;
  WITH eligible AS (
    SELECT d.id, round(haversine_km(coalesce(l.latitude,d.latitude),coalesce(l.longitude,d.longitude),
      h.latitude,h.longitude)::numeric,3) AS dist
    FROM drivers d LEFT JOIN LATERAL (
      SELECT latitude,longitude FROM driver_locations WHERE driver_id=d.id ORDER BY recorded_at DESC NULLS LAST,id LIMIT 1
    ) l ON true
    WHERE d.status='available' AND d.availability_mode='available'
      AND coalesce(l.latitude,d.latitude) BETWEEN -90 AND 90
      AND coalesce(l.longitude,d.longitude) BETWEEN -180 AND 180
      AND (coalesce(l.latitude,d.latitude)<>0 OR coalesce(l.longitude,d.longitude)<>0)
      AND NOT EXISTS (SELECT 1 FROM assignments x WHERE x.driver_id=d.id
        AND x.status IN ('pending','accepted','arrived','in_progress'))
  )
  INSERT INTO assignment_queues(assignment_id,driver_id,distance_km,queue_order)
  SELECT a_id,id,dist,row_number() OVER (ORDER BY dist,id) FROM eligible;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n=0 THEN
    DELETE FROM assignments WHERE id=a_id;
    UPDATE dhalaos SET status='waiting_for_driver' WHERE id=h.id;
    RETURN;
  END IF;
  PERFORM assignnextnearestdriver(a_id);
END; $$;

CREATE OR REPLACE FUNCTION public.trg_fn_driver_available()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE h_id uuid;
BEGIN
  IF NEW.status='available' AND NEW.availability_mode='available'
     AND (OLD.status IS DISTINCT FROM NEW.status OR OLD.availability_mode IS DISTINCT FROM NEW.availability_mode) THEN
    FOR h_id IN SELECT id FROM dhalaos WHERE status='waiting_for_driver' AND fill_level>=80 ORDER BY id FOR UPDATE SKIP LOCKED LOOP
      PERFORM create_assignment_for_dhalao(h_id);
    END LOOP;
  END IF;
  RETURN NEW;
END; $$;

-- Atomic driver response: the assignment row is the shared lock with cron.
CREATE OR REPLACE FUNCTION public.respond_to_assignment(p_assignment_id uuid,p_notification_id uuid,p_accept boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE a assignments%ROWTYPE; n notifications%ROWTYPE;
BEGIN
  SELECT * INTO a FROM assignments WHERE id=p_assignment_id FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM drivers WHERE id=a.driver_id AND auth_user_id=auth.uid()) THEN
    RETURN jsonb_build_object('success',false,'error','Unauthorized assignment');
  END IF;
  SELECT * INTO n FROM notifications WHERE id=p_notification_id AND assignment_id=a.id AND driver_id=a.driver_id FOR UPDATE;
  IF NOT FOUND OR a.status<>'pending' OR n.status<>'pending' OR p_accept IS NULL THEN
    RETURN jsonb_build_object('success',false,'error','Request is no longer pending or has expired');
  END IF;
  IF n.expires_at IS NULL OR n.expires_at<=clock_timestamp() THEN
    UPDATE notifications SET status='expired' WHERE id=n.id;
    UPDATE assignments SET status='expired' WHERE id=a.id;
    PERFORM assignnextnearestdriver(a.id);
    RETURN jsonb_build_object('success',false,'error','Request has expired');
  END IF;
  IF p_accept THEN
    UPDATE assignments SET status='accepted',accepted_at=now() WHERE id=a.id;
    UPDATE notifications SET status='accepted',is_read=true WHERE id=n.id;
    UPDATE drivers SET status='assigned',availability_mode='busy',is_available=false,current_assignment_id=a.id WHERE id=a.driver_id;
  ELSE
    UPDATE notifications SET status='rejected',is_read=true WHERE id=n.id;
    UPDATE assignments SET status='rejected' WHERE id=a.id;
    PERFORM assignnextnearestdriver(a.id);
  END IF;
  INSERT INTO automation_logs(assignment_id,driver_id,notification_id,status)
    VALUES(a.id,a.driver_id,n.id,CASE WHEN p_accept THEN 'Assignment accepted' ELSE 'Assignment rejected' END);
  RETURN jsonb_build_object('success',true);
END; $$;

CREATE OR REPLACE FUNCTION public.check_expired_assignments()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r record;
BEGIN
  FOR r IN SELECT a.id FROM assignments a WHERE a.status='pending'
    AND (a.assigned_at<=now()-interval '5 minutes' OR EXISTS (
      SELECT 1 FROM notifications n WHERE n.assignment_id=a.id AND n.status='pending' AND n.expires_at<=now()))
    FOR UPDATE OF a SKIP LOCKED
  LOOP
    UPDATE notifications SET status='expired' WHERE assignment_id=r.id AND status='pending';
    UPDATE assignments SET status='expired' WHERE id=r.id AND status='pending';
    IF FOUND THEN PERFORM assignnextnearestdriver(r.id); END IF;
  END LOOP;
END; $$;
CREATE OR REPLACE FUNCTION public.check_expired_notifications()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN PERFORM check_expired_assignments(); END; $$;

CREATE OR REPLACE FUNCTION public.complete_collection(p_assignment_id uuid,p_driver_id uuid,p_dhalao_id uuid,p_proof_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE a assignments%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM drivers WHERE id=p_driver_id AND auth_user_id=auth.uid()) THEN
    RETURN jsonb_build_object('success',false,'error','Unauthorized driver');
  END IF;
  SELECT * INTO a FROM assignments WHERE id=p_assignment_id AND driver_id=p_driver_id AND dhalao_id=p_dhalao_id FOR UPDATE;
  IF NOT FOUND OR a.status NOT IN ('accepted','arrived','in_progress','completed') THEN
    RETURN jsonb_build_object('success',false,'error','Invalid assignment');
  END IF;
  PERFORM 1 FROM collection_proofs WHERE id=p_proof_id AND assignment_id=a.id
    AND driver_id=a.driver_id AND dhalao_id=a.dhalao_id AND verification_status IN ('uploaded','verified')
    AND length(trim(photo_url))>0 FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'error','Valid collection proof is required'); END IF;
  IF a.status='completed' THEN RETURN jsonb_build_object('success',true,'assignment_id',a.id); END IF;
  IF a.status NOT IN ('arrived','in_progress') THEN
    RETURN jsonb_build_object('success',false,'error','Mark arrival before completing the collection');
  END IF;
  UPDATE dhalaos SET fill_level=0,status='available',last_emptied=now(),last_collected_at=now() WHERE id=a.dhalao_id;
  UPDATE collection_proofs SET verification_status='verified' WHERE id=p_proof_id;
  UPDATE notifications SET status='completed',is_read=true WHERE assignment_id=a.id AND driver_id=a.driver_id AND status='accepted';
  UPDATE assignments SET status='completed',completed_at=now() WHERE id=a.id;
  INSERT INTO dhalao_history(dhalao_id,fill_level) VALUES(a.dhalao_id,0);
  INSERT INTO automation_logs(assignment_id,driver_id,status) VALUES(a.id,a.driver_id,'Collection completed');
  RETURN jsonb_build_object('success',true,'assignment_id',a.id,'dhalao_id',a.dhalao_id,'driver_id',a.driver_id);
END; $$;

-- Keep the existing RPC contract. Busy is not user-selectable.
CREATE OR REPLACE FUNCTION public.set_driver_availability(p_driver_id uuid,p_mode text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE old_mode text;
BEGIN
  IF p_mode IS NULL OR p_mode NOT IN ('available','offline') THEN
    RETURN jsonb_build_object('success',false,'error','Invalid availability mode');
  END IF;
  SELECT availability_mode INTO old_mode FROM drivers WHERE id=p_driver_id AND auth_user_id=auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'error','Unauthorized driver'); END IF;
  IF EXISTS(SELECT 1 FROM assignments WHERE driver_id=p_driver_id AND status IN ('pending','accepted','arrived','in_progress')) THEN
    RETURN jsonb_build_object('success',false,'error','Resolve the active assignment first');
  END IF;
  UPDATE drivers SET availability_mode=p_mode,status=p_mode,is_available=(p_mode='available') WHERE id=p_driver_id;
  IF p_mode='offline' THEN UPDATE assignment_queues SET status='skipped' WHERE driver_id=p_driver_id AND status='pending'; END IF;
  RETURN jsonb_build_object('success',true,'previous_mode',old_mode,'new_mode',p_mode);
END; $$;

-- Existing client calls this after successfully going offline; the ownership
-- and active-trip checks prevent interference with another driver's work.
CREATE OR REPLACE FUNCTION public.handle_driver_offline(p_driver_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE n int;
BEGIN
  IF NOT EXISTS(SELECT 1 FROM drivers WHERE id=p_driver_id AND auth_user_id=auth.uid() AND availability_mode='offline') THEN
    RETURN jsonb_build_object('success',false,'error','Unauthorized or driver not offline');
  END IF;
  UPDATE assignment_queues SET status='skipped' WHERE driver_id=p_driver_id AND status='pending';
  GET DIAGNOSTICS n=ROW_COUNT;
  RETURN jsonb_build_object('success',true,'notifications_cancelled',0,'queue_entries_purged',n);
END; $$;

-- GPS updates were failing because driver_locations has neither updated_at
-- nor accuracy nor a unique driver_id constraint. Lock the owning driver
-- and atomically update its latest existing position.
CREATE OR REPLACE FUNCTION public.record_driver_location(p_driver_id uuid,p_latitude double precision,p_longitude double precision)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE loc_id uuid;
BEGIN
  IF p_latitude IS NULL OR p_longitude IS NULL OR p_latitude NOT BETWEEN -90 AND 90 OR p_longitude NOT BETWEEN -180 AND 180 THEN
    RETURN jsonb_build_object('success',false,'error','Invalid GPS coordinates');
  END IF;
  PERFORM 1 FROM drivers WHERE id=p_driver_id AND auth_user_id=auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success',false,'error','Unauthorized driver'); END IF;
  SELECT id INTO loc_id FROM driver_locations WHERE driver_id=p_driver_id ORDER BY recorded_at DESC NULLS LAST,id LIMIT 1;
  IF loc_id IS NULL THEN
    INSERT INTO driver_locations(driver_id,latitude,longitude,recorded_at) VALUES(p_driver_id,p_latitude,p_longitude,now());
  ELSE
    UPDATE driver_locations SET latitude=p_latitude,longitude=p_longitude,recorded_at=now() WHERE id=loc_id;
  END IF;
  UPDATE drivers SET latitude=p_latitude,longitude=p_longitude WHERE id=p_driver_id;
  RETURN jsonb_build_object('success',true);
END; $$;
REVOKE EXECUTE ON FUNCTION public.record_driver_location(uuid,double precision,double precision) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.record_driver_location(uuid,double precision,double precision) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.respond_to_assignment(uuid,uuid,boolean),public.complete_collection(uuid,uuid,uuid,uuid),public.set_driver_availability(uuid,text),public.handle_driver_offline(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.respond_to_assignment(uuid,uuid,boolean),public.complete_collection(uuid,uuid,uuid,uuid),public.set_driver_availability(uuid,text),public.handle_driver_offline(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.check_expired_assignments(),public.check_expired_notifications() FROM PUBLIC,anon,authenticated;
COMMIT;
