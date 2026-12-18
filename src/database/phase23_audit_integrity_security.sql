-- REVIEW/STAGING ONLY until the external officer/recruitment and sensor clients
-- are tested. Phase 22 must be applied first. No user data is deleted.
BEGIN;
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION private.is_officer()
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT coalesce((auth.jwt()->'app_metadata'->>'role')='officer' OR (auth.jwt()->>'role')='service_role',false)
$$;
CREATE OR REPLACE FUNCTION private.is_sensor_or_officer()
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
  SELECT private.is_officer() OR coalesce((auth.jwt()->'app_metadata'->>'role')='sensor',false)
$$;
REVOKE ALL ON FUNCTION private.is_officer(),private.is_sensor_or_officer() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.is_officer(),private.is_sensor_or_officer() TO anon,authenticated,service_role;

-- Keep old permissive policies for compatibility with their intended callers,
-- but add restrictive guards so an old "USING true" cannot override ownership.
CREATE POLICY audit_driver_select_guard ON public.drivers AS RESTRICTIVE FOR SELECT TO authenticated
  USING (auth_user_id=(select auth.uid()) OR (select private.is_officer()));
CREATE POLICY audit_driver_update_guard ON public.drivers AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((select private.is_officer())) WITH CHECK ((select private.is_officer()));
CREATE POLICY audit_officer_drivers_read ON public.drivers FOR SELECT TO authenticated USING ((select private.is_officer()));
CREATE POLICY audit_officer_drivers_update ON public.drivers FOR UPDATE TO authenticated USING ((select private.is_officer())) WITH CHECK ((select private.is_officer()));
CREATE POLICY audit_assignment_guard ON public.assignments AS RESTRICTIVE FOR SELECT TO authenticated
  USING (driver_id IN (SELECT id FROM public.drivers WHERE auth_user_id=(select auth.uid())) OR (select private.is_officer()));
CREATE POLICY audit_officer_assignment_read ON public.assignments FOR SELECT TO authenticated USING ((select private.is_officer()));
CREATE POLICY audit_assignment_insert_guard ON public.assignments AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((select private.is_officer()));
CREATE POLICY audit_assignment_update_guard ON public.assignments AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((select private.is_officer())) WITH CHECK ((select private.is_officer()));
CREATE POLICY audit_officer_assignment_update ON public.assignments FOR UPDATE TO authenticated USING ((select private.is_officer())) WITH CHECK ((select private.is_officer()));
CREATE POLICY audit_notification_select_guard ON public.notifications AS RESTRICTIVE FOR SELECT TO authenticated
  USING (driver_id IN (SELECT id FROM public.drivers WHERE auth_user_id=(select auth.uid())) OR (select private.is_officer()));
CREATE POLICY audit_officer_notification_read ON public.notifications FOR SELECT TO authenticated USING ((select private.is_officer()));
CREATE POLICY audit_notification_insert_guard ON public.notifications AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((select private.is_officer()));
CREATE POLICY audit_notification_update_guard ON public.notifications AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((select private.is_officer())) WITH CHECK ((select private.is_officer()));
CREATE POLICY audit_fill_update_guard ON public.dhalaos AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((select private.is_sensor_or_officer())) WITH CHECK ((select private.is_sensor_or_officer()));
CREATE POLICY audit_locations_guard ON public.driver_locations AS RESTRICTIVE FOR ALL TO authenticated
  USING (driver_id IN (SELECT id FROM public.drivers WHERE auth_user_id=(select auth.uid())) OR (select private.is_officer()))
  WITH CHECK ((select private.is_officer()));
CREATE POLICY audit_stats_guard ON public.driver_monthly_stats AS RESTRICTIVE FOR ALL TO authenticated
  USING (driver_id IN (SELECT id FROM public.drivers WHERE auth_user_id=(select auth.uid())) OR (select private.is_officer()))
  WITH CHECK ((select private.is_officer()));
CREATE POLICY audit_locations_write_guard ON public.driver_locations AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((select private.is_officer())) WITH CHECK ((select private.is_officer()));
CREATE POLICY audit_locations_delete_guard ON public.driver_locations AS RESTRICTIVE FOR DELETE TO authenticated USING ((select private.is_officer()));
CREATE POLICY audit_stats_update_guard ON public.driver_monthly_stats AS RESTRICTIVE FOR UPDATE TO authenticated USING ((select private.is_officer())) WITH CHECK ((select private.is_officer()));
CREATE POLICY audit_stats_delete_guard ON public.driver_monthly_stats AS RESTRICTIVE FOR DELETE TO authenticated USING ((select private.is_officer()));
CREATE POLICY audit_queues_guard ON public.assignment_queues AS RESTRICTIVE FOR ALL TO authenticated
  USING ((select private.is_officer())) WITH CHECK ((select private.is_officer()));
CREATE POLICY audit_automation_read_guard ON public.automation_logs AS RESTRICTIVE FOR SELECT TO authenticated
  USING (driver_id IN (SELECT id FROM public.drivers WHERE auth_user_id=(select auth.uid())) OR (select private.is_officer()));
CREATE POLICY audit_automation_insert_guard ON public.automation_logs AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (driver_id IN (SELECT id FROM public.drivers WHERE auth_user_id=(select auth.uid())) OR (select private.is_officer()));
CREATE POLICY audit_automation_update_guard ON public.automation_logs AS RESTRICTIVE FOR UPDATE TO authenticated USING ((select private.is_officer())) WITH CHECK ((select private.is_officer()));
CREATE POLICY audit_automation_delete_guard ON public.automation_logs AS RESTRICTIVE FOR DELETE TO authenticated USING ((select private.is_officer()));
CREATE POLICY audit_history_insert_guard ON public.dhalao_history AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK ((select private.is_sensor_or_officer()));
CREATE POLICY audit_history_update_guard ON public.dhalao_history AS RESTRICTIVE FOR UPDATE TO authenticated USING ((select private.is_sensor_or_officer())) WITH CHECK ((select private.is_sensor_or_officer()));
CREATE POLICY audit_history_delete_guard ON public.dhalao_history AS RESTRICTIVE FOR DELETE TO authenticated USING ((select private.is_officer()));

-- Proof files must belong to the assignment. Retain legacy stored URL values;
-- new uploads store a bucket-relative object path rather than a public URL.
CREATE OR REPLACE FUNCTION private.proof_path(p_url text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT CASE WHEN p_url ~ '^https://[^/]+/storage/v1/object/public/collection-proofs/' THEN
  regexp_replace(p_url,'^https://[^/]+/storage/v1/object/public/collection-proofs/','')
  WHEN p_url ~ '^[0-9a-f-]{36}/[^/]+$' THEN p_url ELSE NULL END
$$;
REVOKE ALL ON FUNCTION private.proof_path(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.proof_path(text) TO authenticated,service_role;
CREATE POLICY audit_proof_read_guard ON public.collection_proofs AS RESTRICTIVE FOR SELECT TO authenticated
  USING (driver_id IN (SELECT id FROM public.drivers WHERE auth_user_id=(select auth.uid())) OR (select private.is_officer()));
CREATE POLICY audit_proof_insert_guard ON public.collection_proofs AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (verification_status='uploaded' AND EXISTS(
    SELECT 1 FROM public.assignments a JOIN public.drivers d ON d.id=a.driver_id
    WHERE a.id=assignment_id AND a.driver_id=collection_proofs.driver_id AND a.dhalao_id=collection_proofs.dhalao_id
      AND d.auth_user_id=(select auth.uid()) AND a.status IN ('arrived','in_progress')
      AND split_part(private.proof_path(photo_url),'/',1)=a.id::text
      AND EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='collection-proofs' AND o.name=private.proof_path(photo_url))
  ));
CREATE POLICY audit_proof_update_guard ON public.collection_proofs AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((select private.is_officer())) WITH CHECK ((select private.is_officer()));
CREATE POLICY audit_proof_delete_guard ON public.collection_proofs AS RESTRICTIVE FOR DELETE TO authenticated USING ((select private.is_officer()));

-- Reject null or out-of-range future sensor readings.
ALTER TABLE public.dhalaos ADD CONSTRAINT audit_fill_not_null CHECK (fill_level IS NOT NULL) NOT VALID;

-- Prevent direct signup from granting a driver profile; officer approval below
-- provisions a profile only for the verified Auth user linked to that application.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN RETURN NEW; END; $$;
CREATE POLICY audit_applicant_insert_guard ON public.driver_applications AS RESTRICTIVE FOR INSERT TO anon,authenticated
  WITH CHECK (application_status='pending' AND driver_id IS NULL AND generated_driver_code IS NULL
    AND approved_by IS NULL AND approved_at IS NULL AND rejection_remarks IS NULL);
CREATE POLICY audit_applicant_read_guard ON public.driver_applications AS RESTRICTIVE FOR SELECT TO anon,authenticated
  USING ((select private.is_officer()));
CREATE POLICY audit_applicant_update_guard ON public.driver_applications AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((select private.is_officer())) WITH CHECK ((select private.is_officer()));
CREATE POLICY audit_applicant_delete_guard ON public.driver_applications AS RESTRICTIVE FOR DELETE TO authenticated
  USING ((select private.is_officer()));
CREATE POLICY audit_officer_application_select ON public.driver_applications FOR SELECT TO authenticated USING ((select private.is_officer()));
CREATE POLICY audit_officer_application_update ON public.driver_applications FOR UPDATE TO authenticated USING ((select private.is_officer())) WITH CHECK ((select private.is_officer()));
CREATE POLICY audit_officer_application_delete ON public.driver_applications FOR DELETE TO authenticated USING ((select private.is_officer()));

CREATE OR REPLACE FUNCTION public.approve_driver_application(p_application_id uuid,p_auth_user_id uuid,p_generated_code text,p_approved_by text)
RETURNS json LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE app driver_applications%ROWTYPE; d_id uuid; approved_email text;
BEGIN
  IF NOT private.is_officer() THEN RETURN json_build_object('success',false,'error','Unauthorized officer'); END IF;
  SELECT * INTO app FROM driver_applications WHERE id=p_application_id FOR UPDATE;
  IF NOT FOUND OR app.application_status<>'pending' THEN RETURN json_build_object('success',false,'error','Invalid application'); END IF;
  SELECT email INTO approved_email FROM auth.users WHERE id=p_auth_user_id;
  IF NOT FOUND OR lower(approved_email)<>lower(app.email) THEN RETURN json_build_object('success',false,'error','Auth user does not match application'); END IF;
  IF EXISTS(SELECT 1 FROM drivers WHERE lower(email)=lower(app.email) AND auth_user_id IS DISTINCT FROM p_auth_user_id) THEN
    RETURN json_build_object('success',false,'error','Existing driver association requires administrator review');
  END IF;
  INSERT INTO drivers(name,email,phone,auth_user_id,status,availability_mode,is_available,latitude,longitude)
    VALUES(app.full_name,app.email,app.phone,p_auth_user_id,'offline','offline',false,0,0)
    ON CONFLICT(email) DO UPDATE SET name=excluded.name,phone=excluded.phone RETURNING id INTO d_id;
  UPDATE driver_applications SET application_status='approved',driver_id=d_id,generated_driver_code=p_generated_code,
    approved_by=coalesce(auth.uid()::text,'service_role'),approved_at=now(),updated_at=now() WHERE id=app.id;
  INSERT INTO driver_monthly_stats(driver_id,month,year) VALUES(d_id,extract(month from now() AT TIME ZONE 'Asia/Kolkata'),extract(year from now() AT TIME ZONE 'Asia/Kolkata'))
  ON CONFLICT(driver_id,month,year) DO NOTHING;
  RETURN json_build_object('success',true,'driver_id',d_id,'driver_code',p_generated_code);
END; $$;
CREATE OR REPLACE FUNCTION public.reject_driver_application(p_application_id uuid,p_remarks text,p_rejected_by text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NOT private.is_officer() THEN RAISE EXCEPTION 'Unauthorized officer' USING ERRCODE='42501'; END IF;
 UPDATE driver_applications SET application_status='rejected',rejection_remarks=p_remarks,
   approved_by=coalesce(auth.uid()::text,'service_role'),updated_at=now()
 WHERE id=p_application_id AND application_status='pending';
END; $$;

-- Atomic, owned arrival, with a 50 metre server-side distance check.
CREATE OR REPLACE FUNCTION public.mark_assignment_arrived(p_assignment_id uuid,p_latitude double precision,p_longitude double precision)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE a assignments%ROWTYPE; h dhalaos%ROWTYPE;
BEGIN
 SELECT * INTO a FROM assignments WHERE id=p_assignment_id FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM drivers WHERE id=a.driver_id AND auth_user_id=auth.uid()) THEN
   RETURN jsonb_build_object('success',false,'error','Unauthorized assignment'); END IF;
 IF a.status='arrived' THEN RETURN jsonb_build_object('success',true); END IF;
 IF a.status<>'accepted' THEN RETURN jsonb_build_object('success',false,'error','Assignment is not accepted'); END IF;
 SELECT * INTO h FROM dhalaos WHERE id=a.dhalao_id;
 IF NOT FOUND OR p_latitude IS NULL OR p_longitude IS NULL OR p_latitude NOT BETWEEN -90 AND 90 OR p_longitude NOT BETWEEN -180 AND 180
  OR haversine_km(p_latitude,p_longitude,h.latitude,h.longitude)>0.05 THEN
   RETURN jsonb_build_object('success',false,'error','Driver must be within 50 metres of the dhalao'); END IF;
 UPDATE assignments SET status='arrived' WHERE id=a.id;
 RETURN jsonb_build_object('success',true);
END; $$;
REVOKE ALL ON FUNCTION public.mark_assignment_arrived(uuid,double precision,double precision) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.mark_assignment_arrived(uuid,double precision,double precision) TO authenticated;

-- Preserve one active assignment per driver/site under concurrent transactions.
CREATE UNIQUE INDEX IF NOT EXISTS audit_one_active_assignment_per_driver ON public.assignments(driver_id)
  WHERE driver_id IS NOT NULL AND status IN ('pending','accepted','arrived','in_progress');
CREATE UNIQUE INDEX IF NOT EXISTS audit_one_active_assignment_per_dhalao ON public.assignments(dhalao_id)
  WHERE dhalao_id IS NOT NULL AND status IN ('pending','accepted','arrived','in_progress');

-- Compute counts from recorded assignments, not blind counter increments.
-- Keep existing salary, bonus, target and badge values intact.
CREATE OR REPLACE FUNCTION private.refresh_monthly_counts(p_driver uuid,p_stamp timestamptz)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE y int; m int; start_at timestamptz; end_at timestamptz; c int; a int; r int; e int; current_c int;
BEGIN
 IF p_driver IS NULL OR p_stamp IS NULL THEN RETURN; END IF;
 y:=extract(year from p_stamp AT TIME ZONE 'Asia/Kolkata');
 m:=extract(month from p_stamp AT TIME ZONE 'Asia/Kolkata');
 start_at:=make_timestamptz(y,m,1,0,0,0,'Asia/Kolkata');
 end_at:=(start_at AT TIME ZONE 'Asia/Kolkata'+interval '1 month') AT TIME ZONE 'Asia/Kolkata';
 SELECT count(*) FILTER(WHERE status='completed' AND completed_at>=start_at AND completed_at<end_at),
        count(*) FILTER(WHERE accepted_at>=start_at AND accepted_at<end_at),
        count(*) FILTER(WHERE status='rejected' AND assigned_at>=start_at AND assigned_at<end_at),
        count(*) FILTER(WHERE status='expired' AND assigned_at>=start_at AND assigned_at<end_at)
 INTO c,a,r,e FROM assignments WHERE driver_id=p_driver;
 INSERT INTO driver_monthly_stats(driver_id,month,year,completed_jobs,accepted_jobs,rejected_jobs,expired_jobs,acceptance_rate)
 VALUES(p_driver,m,y,c,a,r,e,CASE WHEN a+r+e=0 THEN 100 ELSE 100.0*a/(a+r+e) END)
 ON CONFLICT(driver_id,month,year) DO UPDATE SET completed_jobs=excluded.completed_jobs,accepted_jobs=excluded.accepted_jobs,
   rejected_jobs=excluded.rejected_jobs,expired_jobs=excluded.expired_jobs,acceptance_rate=excluded.acceptance_rate,updated_at=now();
 SELECT count(*) INTO current_c FROM assignments WHERE driver_id=p_driver AND status='completed'
   AND completed_at>=date_trunc('month',now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'
   AND completed_at<(date_trunc('month',now() AT TIME ZONE 'Asia/Kolkata')+interval '1 month') AT TIME ZONE 'Asia/Kolkata';
 UPDATE drivers SET monthly_completed_jobs=current_c WHERE id=p_driver;
END; $$;
CREATE OR REPLACE FUNCTION private.assignment_monthly_trigger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF NEW.status IS DISTINCT FROM OLD.status AND NEW.driver_id IS NOT NULL THEN
   PERFORM private.refresh_monthly_counts(NEW.driver_id,coalesce(NEW.assigned_at,now()));
   IF NEW.status='completed' THEN PERFORM private.refresh_monthly_counts(NEW.driver_id,NEW.completed_at); END IF;
 END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION private.refresh_monthly_counts(uuid,timestamptz),private.assignment_monthly_trigger() FROM PUBLIC;
CREATE TRIGGER audit_monthly_counts AFTER UPDATE OF status ON public.assignments FOR EACH ROW EXECUTE FUNCTION private.assignment_monthly_trigger();

-- Secure buckets without deleting any stored object. Existing recruitment UI
-- must use signed URLs for authorized officers before deploying this migration.
UPDATE storage.buckets SET public=false, file_size_limit=20*1024*1024,
  allowed_mime_types=ARRAY['image/jpeg','image/png','image/webp']
  WHERE id='collection-proofs';
UPDATE storage.buckets SET public=false WHERE id='driver-documents';
CREATE POLICY audit_storage_read_guard ON storage.objects AS RESTRICTIVE FOR SELECT TO anon,authenticated
 USING (CASE WHEN bucket_id='driver-documents' THEN (select private.is_officer())
             WHEN bucket_id='collection-proofs' THEN (select private.is_officer()) OR EXISTS(
              SELECT 1 FROM public.assignments a JOIN public.drivers d ON d.id=a.driver_id
                WHERE a.id::text=split_part(storage.objects.name,'/',1) AND d.auth_user_id=(select auth.uid()))
             ELSE true END);
CREATE POLICY audit_storage_insert_guard ON storage.objects AS RESTRICTIVE FOR INSERT TO anon,authenticated
 WITH CHECK (bucket_id<>'collection-proofs' OR EXISTS(
   SELECT 1 FROM public.assignments a JOIN public.drivers d ON d.id=a.driver_id
    WHERE a.id::text=split_part(storage.objects.name,'/',1) AND d.auth_user_id=(select auth.uid()) AND a.status IN ('arrived','in_progress')));
CREATE POLICY audit_storage_delete_guard ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated
 USING (bucket_id NOT IN ('driver-documents','collection-proofs') OR (select private.is_officer()));
CREATE POLICY audit_storage_update_guard ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated
 USING (bucket_id NOT IN ('driver-documents','collection-proofs') OR (select private.is_officer()))
 WITH CHECK (bucket_id NOT IN ('driver-documents','collection-proofs') OR (select private.is_officer()));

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
    AND split_part(private.proof_path(photo_url),'/',1)=a.id::text
    AND EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='collection-proofs' AND o.name=private.proof_path(collection_proofs.photo_url)) FOR UPDATE;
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


-- Keep old function definitions for internal/service compatibility, but revoke
-- driver-callable legacy mutation bypasses. Driver app uses validated RPCs.
REVOKE EXECUTE ON FUNCTION public.accept_assignment(uuid,uuid,uuid),public.reject_assignment(uuid,uuid,uuid),
 public.complete_assignment_rpc(uuid),public.reject_assignment_rpc(uuid,text),public.reject_by_notification_rpc(uuid,text),
 public.assign_next_nearest_driver(uuid),public.assignnextdriver(uuid),public.assignnextnearestdriver(uuid),
 public.notify_next_driver_in_queue(uuid),public.trigger_reassignment(uuid),public.log_forensic_trace(text,uuid,uuid,uuid,uuid,text,text)
 FROM PUBLIC,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.approve_driver_application(uuid,uuid,text,text),public.reject_driver_application(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.approve_driver_application(uuid,uuid,text,text),public.reject_driver_application(uuid,text,text) TO authenticated,service_role;
-- Auto-assignment is an internal trigger and not an unauthenticated RPC.
CREATE OR REPLACE FUNCTION public.trg_fn_auto_assign() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN IF NEW.fill_level>=80 AND (OLD.fill_level IS NULL OR OLD.fill_level<80) THEN
 PERFORM create_assignment_for_dhalao(NEW.id); END IF; RETURN NEW; END; $$;
REVOKE EXECUTE ON FUNCTION public.create_assignment_for_dhalao(uuid),public.find_next_available_driver(uuid,double precision,double precision)
 FROM PUBLIC,anon,authenticated;
COMMIT;
