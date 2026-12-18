-- Schema-only snapshot of live DRVR_APP, no production rows, keys or credentials.
-- Auth/Storage service internals are represented by minimal role-compatible fixture tables.
CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
CREATE SCHEMA auth; CREATE SCHEMA storage;
GRANT USAGE ON SCHEMA public,auth,storage TO anon,authenticated,service_role;
CREATE TABLE auth.users(id uuid primary key default gen_random_uuid(),email text, raw_user_meta_data jsonb default '{}', raw_app_meta_data jsonb default '{}');
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb) $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_user::text $$;
CREATE TABLE storage.buckets(id text primary key,public boolean default false,file_size_limit bigint,allowed_mime_types text[]);
CREATE TABLE storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,owner uuid,metadata jsonb,owner_id text,unique(bucket_id,name));
INSERT INTO storage.buckets(id,public) VALUES('collection-proofs',true),('driver-documents',true);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY; ALTER TABLE storage.buckets ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.assignment_queues ("id" uuid DEFAULT gen_random_uuid() NOT NULL,"assignment_id" uuid,"driver_id" uuid,"distance_km" numeric NOT NULL,"queue_order" integer NOT NULL,"status" text DEFAULT 'pending'::text,"created_at" timestamp with time zone DEFAULT now());
ALTER TABLE public.assignment_queues ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.assignments ("id" uuid DEFAULT gen_random_uuid() NOT NULL,"dhalao_id" uuid,"driver_id" uuid,"status" text DEFAULT 'pending'::text,"assigned_at" timestamp with time zone DEFAULT now(),"accepted_at" timestamp with time zone,"completed_at" timestamp with time zone,"distance_km" numeric);
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.automation_logs ("id" uuid DEFAULT gen_random_uuid() NOT NULL,"dhalao_name" text,"fill_level" integer,"driver_id" uuid,"distance_km" double precision,"assignment_id" uuid,"notification_id" uuid,"status" text,"created_at" timestamp with time zone DEFAULT now());
ALTER TABLE public.automation_logs ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.collection_proofs ("id" uuid DEFAULT gen_random_uuid() NOT NULL,"assignment_id" uuid,"driver_id" uuid,"dhalao_id" uuid,"photo_url" text NOT NULL,"latitude" double precision,"longitude" double precision,"distance_from_dhalao" double precision,"verification_status" text DEFAULT 'uploaded'::text,"remarks" text,"uploaded_at" timestamp with time zone DEFAULT now(),"created_at" timestamp with time zone DEFAULT now());
ALTER TABLE public.collection_proofs ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.dhalao_history ("id" uuid DEFAULT gen_random_uuid() NOT NULL,"dhalao_id" uuid,"fill_level" integer,"recorded_at" timestamp with time zone DEFAULT now());
ALTER TABLE public.dhalao_history ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.dhalaos ("id" uuid DEFAULT gen_random_uuid() NOT NULL,"dhalao_name" text NOT NULL,"address" text,"latitude" double precision NOT NULL,"longitude" double precision NOT NULL,"fill_level" integer DEFAULT 0,"status" text DEFAULT 'normal'::text,"last_emptied" timestamp with time zone,"created_at" timestamp with time zone DEFAULT now(),"last_collected_at" timestamp with time zone);
ALTER TABLE public.dhalaos ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.driver_applications ("id" uuid DEFAULT gen_random_uuid() NOT NULL,"full_name" text NOT NULL,"email" text NOT NULL,"phone" text NOT NULL,"date_of_birth" date,"address" text,"aadhaar_number" text,"licence_number" text NOT NULL,"licence_expiry" date,"vehicle_type" text DEFAULT 'Auto/Mini Truck'::text,"years_experience" integer DEFAULT 0,"emergency_contact_name" text,"emergency_contact_phone" text,"photo_url" text,"aadhaar_url" text,"licence_url" text,"police_verification_url" text,"address_proof_url" text,"application_status" text DEFAULT 'pending'::text,"rejection_remarks" text,"approved_by" text,"approved_at" timestamp with time zone,"driver_id" uuid,"generated_driver_code" text,"submitted_at" timestamp with time zone DEFAULT now(),"updated_at" timestamp with time zone DEFAULT now());
ALTER TABLE public.driver_applications ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.driver_availability_logs ("id" uuid DEFAULT gen_random_uuid() NOT NULL,"driver_id" uuid NOT NULL,"previous_mode" text NOT NULL,"new_mode" text NOT NULL,"changed_at" timestamp with time zone DEFAULT now() NOT NULL);
ALTER TABLE public.driver_availability_logs ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.driver_locations ("id" uuid DEFAULT gen_random_uuid() NOT NULL,"driver_id" uuid,"latitude" double precision,"longitude" double precision,"recorded_at" timestamp with time zone DEFAULT now());
ALTER TABLE public.driver_locations ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.driver_monthly_stats ("id" uuid DEFAULT gen_random_uuid() NOT NULL,"driver_id" uuid,"month" integer NOT NULL,"year" integer NOT NULL,"completed_jobs" integer DEFAULT 0,"accepted_jobs" integer DEFAULT 0,"rejected_jobs" integer DEFAULT 0,"expired_jobs" integer DEFAULT 0,"acceptance_rate" double precision DEFAULT 100.0,"average_response_time_seconds" integer DEFAULT 0,"average_trip_distance_km" double precision DEFAULT 0.0,"monthly_bonus" integer DEFAULT 0,"base_salary" integer DEFAULT 10000,"total_salary" integer DEFAULT 10000,"performance_rating" double precision DEFAULT 5.0,"badge" text DEFAULT 'Bronze Driver'::text,"target_jobs" integer DEFAULT 60,"target_progress" integer DEFAULT 0,"created_at" timestamp with time zone DEFAULT now(),"updated_at" timestamp with time zone DEFAULT now());
ALTER TABLE public.driver_monthly_stats ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.drivers ("id" uuid DEFAULT gen_random_uuid() NOT NULL,"name" text NOT NULL,"email" text NOT NULL,"phone" text,"latitude" double precision DEFAULT 0,"longitude" double precision DEFAULT 0,"status" text DEFAULT 'available'::text,"completed_jobs" integer DEFAULT 0,"acceptance_rate" numeric DEFAULT 100,"created_at" timestamp with time zone DEFAULT now(),"auth_user_id" uuid,"monthly_completed_jobs" integer DEFAULT 0,"lifetime_completed_jobs" integer DEFAULT 0,"monthly_bonus" integer DEFAULT 0,"base_salary" integer DEFAULT 10000,"total_salary" integer DEFAULT 10000,"current_badge" text DEFAULT 'Bronze Driver'::text,"performance_rating" double precision DEFAULT 5.0,"average_response_time" integer DEFAULT 0,"average_trip_distance" double precision DEFAULT 0.0,"last_bonus_update" timestamp with time zone DEFAULT now(),"is_available" boolean DEFAULT true,"current_assignment_id" uuid,"availability_mode" text DEFAULT 'available'::text NOT NULL);
ALTER TABLE public.drivers ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.notifications ("id" uuid DEFAULT gen_random_uuid() NOT NULL,"driver_id" uuid,"dhalao_id" uuid,"message" text,"status" text DEFAULT 'pending'::text,"expires_at" timestamp with time zone,"created_at" timestamp with time zone DEFAULT now(),"assignment_id" uuid,"title" text DEFAULT 'New Assignment'::text,"is_read" boolean DEFAULT false);
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignment_queues ADD CONSTRAINT "assignment_queues_assignment_id_driver_id_key" UNIQUE (assignment_id, driver_id);
ALTER TABLE public.assignment_queues ADD CONSTRAINT "assignment_queues_pkey" PRIMARY KEY (id);
ALTER TABLE public.assignment_queues ADD CONSTRAINT "assignment_queues_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'notified'::text, 'rejected'::text, 'expired'::text, 'skipped'::text])));
ALTER TABLE public.assignments ADD CONSTRAINT "assignment_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text, 'arrived'::text, 'in_progress'::text, 'completed'::text, 'rejected'::text, 'expired'::text])));
ALTER TABLE public.assignments ADD CONSTRAINT "assignments_pkey" PRIMARY KEY (id);
ALTER TABLE public.automation_logs ADD CONSTRAINT "automation_logs_pkey" PRIMARY KEY (id);
ALTER TABLE public.collection_proofs ADD CONSTRAINT "collection_proofs_pkey" PRIMARY KEY (id);
ALTER TABLE public.dhalao_history ADD CONSTRAINT "dhalao_history_pkey" PRIMARY KEY (id);
ALTER TABLE public.dhalaos ADD CONSTRAINT "dhalaos_pkey" PRIMARY KEY (id);
ALTER TABLE public.driver_applications ADD CONSTRAINT "driver_applications_email_key" UNIQUE (email);
ALTER TABLE public.driver_applications ADD CONSTRAINT "driver_applications_email_unique" UNIQUE (email);
ALTER TABLE public.driver_applications ADD CONSTRAINT "driver_applications_pkey" PRIMARY KEY (id);
ALTER TABLE public.driver_availability_logs ADD CONSTRAINT "driver_availability_logs_pkey" PRIMARY KEY (id);
ALTER TABLE public.driver_locations ADD CONSTRAINT "driver_locations_pkey" PRIMARY KEY (id);
ALTER TABLE public.driver_monthly_stats ADD CONSTRAINT "driver_monthly_stats_driver_id_month_year_key" UNIQUE (driver_id, month, year);
ALTER TABLE public.driver_monthly_stats ADD CONSTRAINT "driver_monthly_stats_pkey" PRIMARY KEY (id);
ALTER TABLE public.drivers ADD CONSTRAINT "drivers_auth_user_id_key" UNIQUE (auth_user_id);
ALTER TABLE public.drivers ADD CONSTRAINT "drivers_availability_mode_check" CHECK ((availability_mode = ANY (ARRAY['available'::text, 'busy'::text, 'offline'::text])));
ALTER TABLE public.drivers ADD CONSTRAINT "drivers_email_key" UNIQUE (email);
ALTER TABLE public.drivers ADD CONSTRAINT "drivers_pkey" PRIMARY KEY (id);
ALTER TABLE public.notifications ADD CONSTRAINT "notification_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text, 'rejected'::text, 'expired'::text])));
ALTER TABLE public.notifications ADD CONSTRAINT "notifications_pkey" PRIMARY KEY (id);
ALTER TABLE public.assignment_queues ADD CONSTRAINT "assignment_queues_assignment_id_fkey" FOREIGN KEY (assignment_id) REFERENCES assignments(id) ON DELETE CASCADE;
ALTER TABLE public.assignment_queues ADD CONSTRAINT "assignment_queues_driver_id_fkey" FOREIGN KEY (driver_id) REFERENCES drivers(id) ON DELETE CASCADE;
ALTER TABLE public.assignments ADD CONSTRAINT "assignments_dhalao_id_fkey" FOREIGN KEY (dhalao_id) REFERENCES dhalaos(id) ON DELETE CASCADE;
ALTER TABLE public.assignments ADD CONSTRAINT "assignments_driver_id_fkey" FOREIGN KEY (driver_id) REFERENCES drivers(id) ON DELETE CASCADE;
ALTER TABLE public.collection_proofs ADD CONSTRAINT "collection_proofs_assignment_id_fkey" FOREIGN KEY (assignment_id) REFERENCES assignments(id) ON DELETE CASCADE;
ALTER TABLE public.collection_proofs ADD CONSTRAINT "collection_proofs_dhalao_id_fkey" FOREIGN KEY (dhalao_id) REFERENCES dhalaos(id) ON DELETE CASCADE;
ALTER TABLE public.collection_proofs ADD CONSTRAINT "collection_proofs_driver_id_fkey" FOREIGN KEY (driver_id) REFERENCES drivers(id) ON DELETE CASCADE;
ALTER TABLE public.dhalao_history ADD CONSTRAINT "dhalao_history_dhalao_id_fkey" FOREIGN KEY (dhalao_id) REFERENCES dhalaos(id) ON DELETE CASCADE;
ALTER TABLE public.driver_applications ADD CONSTRAINT "driver_applications_driver_id_fkey" FOREIGN KEY (driver_id) REFERENCES drivers(id) ON DELETE SET NULL;
ALTER TABLE public.driver_availability_logs ADD CONSTRAINT "driver_availability_logs_driver_id_fkey" FOREIGN KEY (driver_id) REFERENCES drivers(id) ON DELETE CASCADE;
ALTER TABLE public.driver_locations ADD CONSTRAINT "driver_locations_driver_id_fkey" FOREIGN KEY (driver_id) REFERENCES drivers(id) ON DELETE CASCADE;
ALTER TABLE public.driver_monthly_stats ADD CONSTRAINT "driver_monthly_stats_driver_id_fkey" FOREIGN KEY (driver_id) REFERENCES drivers(id) ON DELETE CASCADE;
ALTER TABLE public.notifications ADD CONSTRAINT "notifications_assignment_id_fkey" FOREIGN KEY (assignment_id) REFERENCES assignments(id) ON DELETE CASCADE;
ALTER TABLE public.notifications ADD CONSTRAINT "notifications_dhalao_id_fkey" FOREIGN KEY (dhalao_id) REFERENCES dhalaos(id) ON DELETE CASCADE;
ALTER TABLE public.notifications ADD CONSTRAINT "notifications_driver_id_fkey" FOREIGN KEY (driver_id) REFERENCES drivers(id) ON DELETE CASCADE;
CREATE INDEX idx_assignment_driver ON public.assignments USING btree (driver_id);
CREATE INDEX idx_assignments_dhalao_status ON public.assignments USING btree (dhalao_id, status);
CREATE INDEX idx_dhalao_fill ON public.dhalaos USING btree (fill_level);
CREATE INDEX idx_driver_applications_driver_id ON public.driver_applications USING btree (driver_id);
CREATE INDEX idx_driver_applications_status ON public.driver_applications USING btree (application_status);
CREATE INDEX idx_driver_applications_submitted_at ON public.driver_applications USING btree (submitted_at DESC);
CREATE INDEX idx_driver_locations_latest ON public.driver_locations USING btree (driver_id, recorded_at DESC);
CREATE INDEX idx_driver_status ON public.drivers USING btree (status);
CREATE INDEX idx_drivers_status ON public.drivers USING btree (status);
SET check_function_bodies=false;
CREATE OR REPLACE FUNCTION public.accept_assignment(p_assignment_id uuid, p_notification_id uuid, p_driver_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
  -- Update notification
  UPDATE notifications SET status = 'accepted', is_read = true WHERE id = p_notification_id;
  
  -- Update queue
  UPDATE assignment_queues SET status = 'accepted' WHERE assignment_id = p_assignment_id AND driver_id = p_driver_id;
  
  -- Lock assignment
  UPDATE assignments SET status = 'accepted', driver_id = p_driver_id, accepted_at = NOW() WHERE id = p_assignment_id;
  
  -- Update driver
  UPDATE drivers SET status = 'busy' WHERE id = p_driver_id;

  -- Expire any OTHER pending notifications for this assignment (fail-safe)
  UPDATE notifications SET status = 'expired' WHERE assignment_id = p_assignment_id AND status = 'pending' AND id != p_notification_id;

  INSERT INTO automation_logs (assignment_id, driver_id, status) VALUES (p_assignment_id, p_driver_id, 'Accepted | Assignment Locked');
END;
$function$
;
CREATE OR REPLACE FUNCTION public.approve_driver_application(p_application_id uuid, p_auth_user_id uuid, p_generated_code text, p_approved_by text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_app   driver_applications%ROWTYPE;
  v_driver_id UUID;
BEGIN
  SELECT * INTO v_app FROM driver_applications WHERE id = p_application_id;
  
  IF NOT FOUND THEN
    RETURN json_build_object('success', false, 'error', 'Application not found');
  END IF;
  
  IF v_app.application_status != 'pending' THEN
    RETURN json_build_object('success', false, 'error', 'Application already processed');
  END IF;

  -- Insert into existing drivers table (or update if trigger already created it)
  INSERT INTO drivers (
    name, email, phone, auth_user_id, status,
    latitude, longitude
  ) VALUES (
    v_app.full_name,
    v_app.email,
    v_app.phone,
    p_auth_user_id,
    'available',
    0.0, 0.0
  )
  ON CONFLICT (email) DO UPDATE
  SET
    name = EXCLUDED.name,
    phone = EXCLUDED.phone,
    auth_user_id = EXCLUDED.auth_user_id,
    status = EXCLUDED.status,
    latitude = EXCLUDED.latitude,
    longitude = EXCLUDED.longitude
  RETURNING id INTO v_driver_id;

  -- Update application
  UPDATE driver_applications
  SET
    application_status  = 'approved',
    driver_id           = v_driver_id,
    generated_driver_code = p_generated_code,
    approved_by         = p_approved_by,
    approved_at         = NOW(),
    updated_at          = NOW()
  WHERE id = p_application_id;

  -- Initialize driver_monthly_stats for the current month
  INSERT INTO driver_monthly_stats (
    driver_id,
    month,
    year,
    completed_jobs,
    accepted_jobs,
    rejected_jobs,
    expired_jobs,
    acceptance_rate,
    average_response_time_seconds
  ) VALUES (
    v_driver_id,
    EXTRACT(MONTH FROM CURRENT_DATE),
    EXTRACT(YEAR FROM CURRENT_DATE),
    0,
    0,
    0,
    0,
    100.0,
    0
  );

  RETURN json_build_object(
    'success', true,
    'driver_id', v_driver_id,
    'driver_code', p_generated_code
  );
END;
$function$
;
CREATE OR REPLACE FUNCTION public.assign_next_nearest_driver(p_assignment_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_assignment  assignments%ROWTYPE;
  v_dhalao      dhalaos%ROWTYPE;
  v_driver_id   UUID;
  v_dist        FLOAT;
  v_msg         TEXT;
BEGIN
  -- We assume AssignmentEngine.js has already logged 'Reject button clicked', 'Notification updated', 'Assignment updated', 'Calling assignNextNearestDriver()'
  INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, 'assignNextNearestDriver() started');

  -- Fetch the current assignment
  SELECT * INTO v_assignment FROM assignments WHERE id = p_assignment_id;
  
  IF NOT FOUND THEN
    INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, 'Error: Assignment not found');
    RETURN;
  END IF;

  -- Fetch dhalao details
  SELECT * INTO v_dhalao FROM dhalaos WHERE id = v_assignment.dhalao_id;

  INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, 'Finding next driver...');

  -- Find the nearest available driver EXCLUDING those who already received a notification
  SELECT
    d.id AS driver_id,
    haversine_km(
      COALESCE((SELECT latitude FROM driver_locations WHERE driver_id = d.id LIMIT 1), d.latitude, 0.0),
      COALESCE((SELECT longitude FROM driver_locations WHERE driver_id = d.id LIMIT 1), d.longitude, 0.0),
      v_dhalao.latitude, v_dhalao.longitude
    ) AS distance_km
  INTO v_driver_id, v_dist
  FROM drivers d
  WHERE d.status = 'available'
    AND d.id NOT IN (
      SELECT driver_id FROM notifications WHERE assignment_id = p_assignment_id
    )
  ORDER BY distance_km ASC
  LIMIT 1;

  -- If NO available drivers are left
  IF v_driver_id IS NULL THEN
    UPDATE assignments SET status = 'expired' WHERE id = p_assignment_id;
    UPDATE dhalaos SET status = 'waiting_for_driver' WHERE id = v_assignment.dhalao_id;
    INSERT INTO automation_logs (dhalao_name, fill_level, status)
    VALUES (v_dhalao.dhalao_name, v_dhalao.fill_level, 'Error: No available drivers found');
    RETURN;
  END IF;

  INSERT INTO automation_logs (assignment_id, driver_id, status) VALUES (p_assignment_id, v_driver_id, 'Next driver found');

  -- Update the existing assignment to point to the new driver
  UPDATE assignments 
  SET driver_id = v_driver_id, 
      status = 'pending', 
      assigned_at = NOW(), 
      distance_km = ROUND(v_dist::NUMERIC, 3)
  WHERE id = p_assignment_id;

  INSERT INTO automation_logs (assignment_id, driver_id, status) VALUES (p_assignment_id, v_driver_id, 'Creating notification');

  -- Build notification message
  v_msg := 'Dhalao at ' || COALESCE(v_dhalao.address, 'Unknown location')
         || ' needs collection. Fill level: ' || v_dhalao.fill_level || '%';

  -- Create a new 5-minute notification for the new driver
  INSERT INTO notifications
    (driver_id, dhalao_id, assignment_id, title, message, status, expires_at, is_read)
  VALUES
    (v_driver_id, v_assignment.dhalao_id, p_assignment_id,
     'New Assignment', v_msg, 'pending',
     NOW() + INTERVAL '5 minutes', FALSE);

  INSERT INTO automation_logs (assignment_id, driver_id, status) VALUES (p_assignment_id, v_driver_id, 'Notification inserted');
  
  -- Supabase Realtime will automatically broadcast the INSERT above.
  INSERT INTO automation_logs (assignment_id, driver_id, status) VALUES (p_assignment_id, v_driver_id, 'Realtime broadcast sent');

END;
$function$
;
CREATE OR REPLACE FUNCTION public.assignnextdriver(p_assignment_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_assignment  assignments%ROWTYPE;
  v_dhalao      dhalaos%ROWTYPE;
  v_next_queue  assignment_queues%ROWTYPE;
  v_msg         TEXT;
BEGIN
  INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, 'Calling assignNextDriver()');

  -- Fetch assignment
  SELECT * INTO v_assignment FROM assignments WHERE id = p_assignment_id;
  IF NOT FOUND THEN
    INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, 'failed: assignment not found');
    RETURN;
  END IF;

  -- If assignment is already completed or accepted, do nothing
  IF v_assignment.status IN ('completed', 'accepted', 'arrived') THEN
    INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, 'Assignment already ' || v_assignment.status);
    RETURN;
  END IF;

  SELECT * INTO v_dhalao FROM dhalaos WHERE id = v_assignment.dhalao_id;

  -- Find the next pending driver in the queue who is still available
  -- We lock the row to prevent race conditions
  SELECT aq.* INTO v_next_queue
  FROM assignment_queues aq
  JOIN drivers d ON d.id = aq.driver_id
  WHERE aq.assignment_id = p_assignment_id
    AND aq.status = 'pending'
    AND d.status = 'available'
  ORDER BY aq.queue_order ASC
  FOR UPDATE
  LIMIT 1;

  -- If no drivers available in queue
  IF v_next_queue.id IS NULL THEN
    UPDATE assignments SET status = 'expired' WHERE id = p_assignment_id;
    UPDATE dhalaos SET status = 'waiting_for_driver' WHERE id = v_assignment.dhalao_id;
    INSERT INTO automation_logs (dhalao_name, fill_level, status)
    VALUES (v_dhalao.dhalao_name, v_dhalao.fill_level, 'No Driver Available');
    RETURN;
  END IF;

  -- Update queue status to notified
  UPDATE assignment_queues SET status = 'notified' WHERE id = v_next_queue.id;

  -- Update assignment to point to new driver
  UPDATE assignments 
  SET driver_id = v_next_queue.driver_id, 
      status = 'pending', 
      assigned_at = NOW(), 
      distance_km = v_next_queue.distance_km
  WHERE id = p_assignment_id;

  -- Build message
  v_msg := 'Dhalao at ' || COALESCE(v_dhalao.address, 'Unknown location') || ' needs collection. Fill level: ' || v_dhalao.fill_level || '%';

  -- Create 5-minute notification
  INSERT INTO notifications
    (driver_id, dhalao_id, assignment_id, title, message, status, expires_at, is_read)
  VALUES
    (v_next_queue.driver_id, v_assignment.dhalao_id, p_assignment_id,
     'New Assignment', v_msg, 'pending',
     NOW() + INTERVAL '5 minutes', FALSE);

  -- Logs
  INSERT INTO automation_logs (dhalao_name, driver_id, assignment_id, status)
  VALUES (v_dhalao.dhalao_name, v_next_queue.driver_id, p_assignment_id, 'Driver ' || v_next_queue.queue_order || ' Notified');

END;
$function$
;
CREATE OR REPLACE FUNCTION public.assignnextnearestdriver(p_assignment_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.auto_restore_driver_on_assignment_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
    IF NEW.status IN ('completed', 'rejected', 'expired')
       AND OLD.status NOT IN ('completed', 'rejected', 'expired') THEN
        UPDATE public.drivers SET status = 'available'
        WHERE id = NEW.driver_id AND status = 'busy';
    END IF;
    RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.check_expired_assignments()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.check_expired_notifications()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.complete_assignment_rpc(p_assignment_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
    v_dhalao_id UUID;
    v_driver_id UUID;
BEGIN
    SELECT dhalao_id, driver_id INTO v_dhalao_id, v_driver_id
    FROM public.assignments WHERE id = p_assignment_id;
    IF NOT FOUND THEN RETURN FALSE; END IF;

    UPDATE public.assignments SET status = 'completed', completed_at = NOW() WHERE id = p_assignment_id;
    UPDATE public.drivers SET status = 'available', completed_jobs = COALESCE(completed_jobs, 0) + 1 WHERE id = v_driver_id;
    UPDATE public.notifications SET status = 'completed' WHERE dhalao_id = v_dhalao_id AND driver_id = v_driver_id AND status != 'completed';
    UPDATE public.dhalaos SET fill_level = 0, status = 'available', last_emptied = NOW() WHERE id = v_dhalao_id;

    BEGIN
        INSERT INTO public.dhalao_history (dhalao_id, fill_level, recorded_at) VALUES (v_dhalao_id, 0, NOW());
    EXCEPTION WHEN others THEN NULL;
    END;
    RETURN TRUE;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.complete_collection(p_assignment_id uuid, p_driver_id uuid, p_dhalao_id uuid, p_proof_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.create_assignment_for_dhalao(p_dhalao_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_dhalao            dhalaos%ROWTYPE;
  v_assign_id         UUID;
  v_count             INT := 0;
  v_total_drivers     INT := 0;
  v_status_filtered   INT := 0;
  v_avail_filtered    INT := 0;
BEGIN
  SELECT * INTO v_dhalao FROM dhalaos WHERE id = p_dhalao_id;
  IF NOT FOUND THEN RETURN; END IF;

  -- ── DEBUG: total drivers ──────────────────────────────────────
  SELECT COUNT(*) INTO v_total_drivers FROM drivers;
  INSERT INTO automation_logs (dhalao_name, status)
  VALUES (v_dhalao.dhalao_name, 'Phase19 create_assignment_for_dhalao: total drivers = ' || v_total_drivers);

  -- ── DEBUG: after operational status filter ────────────────────
  SELECT COUNT(*) INTO v_status_filtered
  FROM drivers WHERE status = 'available';
  INSERT INTO automation_logs (dhalao_name, status)
  VALUES (v_dhalao.dhalao_name, 'After status=available filter: ' || v_status_filtered);

  -- ── DEBUG: after availability_mode filter ─────────────────────
  SELECT COUNT(*) INTO v_avail_filtered
  FROM drivers WHERE status = 'available' AND availability_mode = 'available';
  INSERT INTO automation_logs (dhalao_name, status)
  VALUES (v_dhalao.dhalao_name, 'After availability_mode=available filter: ' || v_avail_filtered);

  -- ── Guard: if an active chain already exists, route through it ─
  SELECT id INTO v_assign_id
  FROM assignments
  WHERE dhalao_id = p_dhalao_id
    AND status NOT IN ('completed', 'expired')
  ORDER BY assigned_at DESC
  LIMIT 1;

  IF v_assign_id IS NOT NULL THEN
    INSERT INTO automation_logs (assignment_id, status)
    VALUES (v_assign_id, 'Phase19: active chain exists — calling assignNextNearestDriver');
    PERFORM assignNextNearestDriver(v_assign_id);
    RETURN;
  END IF;

  -- ── Fresh assignment ──────────────────────────────────────────
  INSERT INTO automation_logs (dhalao_name, fill_level, status)
  VALUES (v_dhalao.dhalao_name, v_dhalao.fill_level, 'Phase19: Assignment Created (fresh)');

  INSERT INTO assignments (dhalao_id, status, assigned_at)
  VALUES (p_dhalao_id, 'pending', NOW())
  RETURNING id INTO v_assign_id;

  -- ── Build candidate queue using CTE (NO TEMP TABLE) ──────────
  --    CRITICAL: Temp tables inside trigger functions can fail with
  --    "relation already exists" when the connection pooler reuses
  --    a session. Using a CTE avoids this problem entirely.
  --
  --    BOTH status = 'available' AND availability_mode = 'available'
  --    must be true. This is the core fix for Gap 1.
  --
  --    NOTE: The WITH clause MUST precede INSERT (correct PG syntax).
  WITH eligible_drivers AS (
    SELECT
      d.id AS driver_id,
      ROUND(haversine_km(
        COALESCE((SELECT latitude  FROM driver_locations WHERE driver_id = d.id LIMIT 1), d.latitude,  0.0),
        COALESCE((SELECT longitude FROM driver_locations WHERE driver_id = d.id LIMIT 1), d.longitude, 0.0),
        v_dhalao.latitude,
        v_dhalao.longitude
      )::NUMERIC, 3) AS dist
    FROM drivers d
    WHERE d.status            = 'available'       -- operational status
      AND d.availability_mode = 'available'        -- driver preference  ← GAP 1 FIX
      AND COALESCE(
            (SELECT latitude  FROM driver_locations WHERE driver_id = d.id LIMIT 1),
            d.latitude
          ) IS NOT NULL
      AND COALESCE(
            (SELECT longitude FROM driver_locations WHERE driver_id = d.id LIMIT 1),
            d.longitude
          ) IS NOT NULL
  )
  INSERT INTO assignment_queues (assignment_id, driver_id, distance_km, queue_order)
  SELECT
    v_assign_id,
    driver_id,
    dist,
    ROW_NUMBER() OVER (ORDER BY dist ASC)
  FROM eligible_drivers;

  GET DIAGNOSTICS v_count = ROW_COUNT;

  INSERT INTO automation_logs (dhalao_name, assignment_id, status)
  VALUES (v_dhalao.dhalao_name, v_assign_id, 'Phase19: Queue Built: ' || v_count || ' drivers');

  -- ── Kick off the assignment chain ─────────────────────────────
  PERFORM assignNextNearestDriver(v_assign_id);
END;
$function$
;
CREATE OR REPLACE FUNCTION public.find_next_available_driver(p_dhalao_id uuid, p_lat double precision, p_lon double precision)
 RETURNS TABLE(driver_id uuid, distance_km double precision)
 LANGUAGE plpgsql
AS $function$
BEGIN
  RETURN QUERY
  SELECT
    d.id AS driver_id,
    haversine_km(
      COALESCE(dl.latitude,  d.latitude,  0.0),
      COALESCE(dl.longitude, d.longitude, 0.0),
      p_lat, p_lon
    ) AS distance_km
  FROM drivers d
  LEFT JOIN LATERAL (
    SELECT latitude, longitude
    FROM   driver_locations
    WHERE  driver_id = d.id
    LIMIT  1
  ) dl ON true
  WHERE d.status = 'available'
    AND d.id NOT IN (
      SELECT n.driver_id
      FROM   notifications n
      WHERE  n.dhalao_id   = p_dhalao_id
        AND  n.created_at  > NOW() - INTERVAL '5 minutes'
    )
  ORDER BY distance_km ASC
  LIMIT 1;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.handle_driver_offline(p_driver_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
  INSERT INTO public.drivers (id, auth_user_id, name, email, status)
  VALUES (
    NEW.id, 
    NEW.id, 
    COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)), 
    NEW.email, 
    'offline'
  )
  ON CONFLICT (id) DO NOTHING;
  
  RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.haversine_distance_km(lat1 double precision, lon1 double precision, lat2 double precision, lon2 double precision)
 RETURNS double precision
 LANGUAGE plpgsql
 IMMUTABLE
AS $function$
DECLARE
    r FLOAT := 6371;
    dlat FLOAT := (lat2 - lat1) * PI() / 180.0;
    dlon FLOAT := (lon2 - lon1) * PI() / 180.0;
    a FLOAT;
    c FLOAT;
BEGIN
    a := SIN(dlat/2)^2 + COS(lat1 * PI() / 180.0) * COS(lat2 * PI() / 180.0) * SIN(dlon/2)^2;
    c := 2 * ASIN(SQRT(a));
    RETURN r * c;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.haversine_km(lat1 double precision, lon1 double precision, lat2 double precision, lon2 double precision)
 RETURNS double precision
 LANGUAGE plpgsql
 IMMUTABLE STRICT
AS $function$
DECLARE
  r    FLOAT := 6371.0;
  dlat FLOAT := radians(lat2 - lat1);
  dlon FLOAT := radians(lon2 - lon1);
  a    FLOAT;
BEGIN
  a := sin(dlat/2)^2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(dlon/2)^2;
  RETURN r * 2.0 * atan2(sqrt(a), sqrt(1.0 - a));
END;
$function$
;
CREATE OR REPLACE FUNCTION public.log_forensic_trace(p_step_name text, p_dhalao_id uuid DEFAULT NULL::uuid, p_driver_id uuid DEFAULT NULL::uuid, p_assignment_id uuid DEFAULT NULL::uuid, p_notification_id uuid DEFAULT NULL::uuid, p_status text DEFAULT 'TRACE'::text, p_error_message text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
    v_dhalao_name TEXT := 'Unknown';
    v_fill_level INT := 0;
BEGIN
    IF p_dhalao_id IS NOT NULL THEN
        SELECT dhalao_name, fill_level INTO v_dhalao_name, v_fill_level
        FROM public.dhalaos WHERE id = p_dhalao_id;
    END IF;

    INSERT INTO public.automation_logs (
        dhalao_name, 
        fill_level, 
        driver_id, 
        assignment_id, 
        notification_id, 
        status, 
        created_at
    ) VALUES (
        v_dhalao_name || ' [' || p_step_name || ']' || COALESCE(' - ' || p_error_message, ''),
        v_fill_level,
        p_driver_id,
        p_assignment_id,
        p_notification_id,
        p_status,
        NOW()
    );
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'Failed to insert forensic trace: %', SQLERRM;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.notify_next_driver_in_queue(p_dhalao_id uuid)
 RETURNS void
 LANGUAGE plpgsql
AS $function$
DECLARE
  v_queue       dhalao_driver_queues%ROWTYPE;
  v_dhalao      dhalaos%ROWTYPE;
  v_driver_id   UUID;
  v_dist        FLOAT;
  v_assign_id   UUID;
  v_msg         TEXT;
  v_status      TEXT;
  i             INT;
BEGIN
  -- Lock the queue row so multiple expirations/rejections don't race
  SELECT * INTO v_queue FROM dhalao_driver_queues WHERE dhalao_id = p_dhalao_id FOR UPDATE;
  
  -- If there's no queue, or we're past the end, abort.
  IF NOT FOUND OR v_queue.current_index > array_length(v_queue.queue_driver_ids, 1) THEN
    UPDATE dhalaos SET status = 'waiting_for_driver' WHERE id = p_dhalao_id;
    INSERT INTO automation_logs (dhalao_name, status)
    SELECT dhalao_name, 'no_driver_available' FROM dhalaos WHERE id = p_dhalao_id;
    RETURN;
  END IF;

  SELECT * INTO v_dhalao FROM dhalaos WHERE id = p_dhalao_id;

  -- Iterate through remaining queue to find the next AVAILABLE driver
  FOR i IN v_queue.current_index .. array_length(v_queue.queue_driver_ids, 1) LOOP
    v_driver_id := v_queue.queue_driver_ids[i];
    v_dist := v_queue.distances_km[i];

    -- Verify driver is still available
    SELECT status INTO v_status FROM drivers WHERE id = v_driver_id;
    
    IF v_status = 'available' THEN
      -- Update queue's current_index
      UPDATE dhalao_driver_queues SET current_index = i + 1 WHERE dhalao_id = p_dhalao_id;

      -- Create assignment (pending)
      INSERT INTO assignments (dhalao_id, driver_id, status, assigned_at, distance_km)
      VALUES (p_dhalao_id, v_driver_id, 'pending', NOW(), ROUND(v_dist::NUMERIC, 3))
      RETURNING id INTO v_assign_id;

      -- Build notification message
      v_msg := 'Dhalao at ' || COALESCE(v_dhalao.address, 'Unknown location')
             || ' needs collection. Fill level: ' || v_dhalao.fill_level || '%';

      -- Create notification
      INSERT INTO notifications
        (driver_id, dhalao_id, assignment_id, title, message, status, expires_at, is_read)
      VALUES
        (v_driver_id, p_dhalao_id, v_assign_id,
         'New Assignment', v_msg, 'pending',
         NOW() + INTERVAL '2 minutes', FALSE);

      -- Logs
      INSERT INTO automation_logs (dhalao_name, fill_level, driver_id, distance_km, assignment_id, status)
      VALUES (v_dhalao.dhalao_name, v_dhalao.fill_level, v_driver_id, v_dist, v_assign_id, 'assignment_created');
      INSERT INTO automation_logs (dhalao_name, driver_id, assignment_id, status)
      VALUES (v_dhalao.dhalao_name, v_driver_id, v_assign_id, 'notification_sent');
      
      -- Exit after notifying one driver
      RETURN;
    END IF;
  END LOOP;

  -- If we loop through the rest and no one is available
  UPDATE dhalao_driver_queues SET current_index = array_length(v_queue.queue_driver_ids, 1) + 1 WHERE dhalao_id = p_dhalao_id;
  UPDATE dhalaos SET status = 'waiting_for_driver' WHERE id = p_dhalao_id;
  INSERT INTO automation_logs (dhalao_name, fill_level, status)
  VALUES (v_dhalao.dhalao_name, v_dhalao.fill_level, 'no_driver_available');

END;
$function$
;
CREATE OR REPLACE FUNCTION public.reject_assignment(p_assignment_id uuid, p_notification_id uuid, p_driver_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
  INSERT INTO automation_logs (assignment_id, driver_id, status) VALUES (p_assignment_id, p_driver_id, 'Reject Received');
  
  -- Update notification
  UPDATE notifications SET status = 'rejected' WHERE id = p_notification_id;
  
  -- Update queue
  UPDATE assignment_queues SET status = 'rejected' WHERE assignment_id = p_assignment_id AND driver_id = p_driver_id;
  
  -- Update assignment (trigger stats properly)
  UPDATE assignments SET status = 'rejected' WHERE id = p_assignment_id;

  -- Cascade
  PERFORM assignNextDriver(p_assignment_id);
END;
$function$
;
CREATE OR REPLACE FUNCTION public.reject_assignment_rpc(p_assignment_id uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
    v_dhalao_id       UUID;
    v_driver_id       UUID;
    v_status          TEXT;
    v_fill_level      INT;
    v_dhalao_name     TEXT;
    v_dhalao_lat      FLOAT;
    v_dhalao_lon      FLOAT;
    next_driver_id    UUID;
    next_distance     FLOAT;
    new_assignment_id UUID;
    new_notif_id      UUID;
BEGIN
    RAISE NOTICE '[REJECT_RPC_STARTED] assignment=%', p_assignment_id;

    SELECT dhalao_id, driver_id, status
    INTO v_dhalao_id, v_driver_id, v_status
    FROM public.assignments WHERE id = p_assignment_id;

    IF v_dhalao_id IS NULL THEN
        RAISE NOTICE '[REJECT_RPC] Assignment not found';
        RETURN jsonb_build_object('success', false, 'error', 'Assignment not found');
    END IF;

    IF v_status NOT IN ('pending', 'accepted') THEN
        RAISE NOTICE '[REJECT_RPC] Already %', v_status;
        RETURN jsonb_build_object('success', false, 'error', 'Assignment already ' || v_status);
    END IF;

    SELECT fill_level, dhalao_name, latitude, longitude
    INTO v_fill_level, v_dhalao_name, v_dhalao_lat, v_dhalao_lon
    FROM public.dhalaos WHERE id = v_dhalao_id;

    RAISE NOTICE '[DRIVER_REJECTED] dhalao=% fill=% driver=%', v_dhalao_name, v_fill_level, v_driver_id;

    -- Mark assignment rejected
    UPDATE public.assignments SET status = p_reason WHERE id = p_assignment_id;

    -- Mark notification rejected
    UPDATE public.notifications
    SET status = p_reason
    WHERE dhalao_id = v_dhalao_id AND driver_id = v_driver_id AND status = 'pending';

    -- Restore rejecting driver immediately
    UPDATE public.drivers SET status = 'available' WHERE id = v_driver_id;
    RAISE NOTICE '[DRIVER_REJECTED] Driver % restored to available', v_driver_id;

    -- Reset dhalao to available (no trigger needed — we handle next driver below)
    UPDATE public.dhalaos SET status = 'available' WHERE id = v_dhalao_id;

    -- Search for next available driver
    RAISE NOTICE '[SEARCHING_NEXT_DRIVER] for dhalao=%', v_dhalao_name;

    SELECT d.id,
           COALESCE(
             public.haversine_distance_km(
               COALESCE(loc.latitude, d.latitude, 0),
               COALESCE(loc.longitude, d.longitude, 0),
               COALESCE(v_dhalao_lat, 0),
               COALESCE(v_dhalao_lon, 0)
             ), 9999
           ) AS dist
    INTO next_driver_id, next_distance
    FROM public.drivers d
    LEFT JOIN (
        SELECT DISTINCT ON (driver_id) driver_id, latitude, longitude
        FROM public.driver_locations ORDER BY driver_id, recorded_at DESC
    ) loc ON loc.driver_id = d.id
    WHERE d.status = 'available'
      AND NOT EXISTS (
          SELECT 1 FROM public.assignments a
          WHERE a.dhalao_id = v_dhalao_id
            AND a.driver_id = d.id
            AND a.status IN ('rejected', 'expired')
            AND a.assigned_at > NOW() - INTERVAL '1 hour'
      )
    ORDER BY dist ASC
    LIMIT 1;

    IF next_driver_id IS NULL THEN
        RAISE NOTICE '[NO_ELIGIBLE_DRIVERS] for dhalao=%', v_dhalao_name;
        UPDATE public.dhalaos SET status = 'waiting_for_driver' WHERE id = v_dhalao_id;
        INSERT INTO public.automation_logs
            (dhalao_name, fill_level, driver_id, distance_km, assignment_id, notification_id, status)
        VALUES (v_dhalao_name, v_fill_level, NULL, NULL, NULL, NULL, 'FAILED_NO_DRIVERS');
        RETURN jsonb_build_object('success', true, 'next_driver', false, 'reason', 'No available drivers remain');
    END IF;

    RAISE NOTICE '[NEXT_DRIVER_FOUND] driver=% distance=%', next_driver_id, next_distance;

    -- New assignment
    INSERT INTO public.assignments (dhalao_id, driver_id, status, assigned_at)
    VALUES (v_dhalao_id, next_driver_id, 'pending', NOW())
    RETURNING id INTO new_assignment_id;

    RAISE NOTICE '[NEW_ASSIGNMENT_CREATED] id=%', new_assignment_id;

    -- New notification WITH assignment_id embedded
    INSERT INTO public.notifications
        (driver_id, dhalao_id, assignment_id, message, status, expires_at)
    VALUES (
        next_driver_id, v_dhalao_id, new_assignment_id,
        '🚨 New collection request: ' || v_dhalao_name ||
        ' is at ' || v_fill_level ||
        '% capacity. Please proceed immediately. Request expires in 2 minutes.',
        'pending', NOW() + INTERVAL '2 minutes'
    )
    RETURNING id INTO new_notif_id;

    RAISE NOTICE '[NEW_NOTIFICATION_CREATED] id=% driver=% [REALTIME_SENT]', new_notif_id, next_driver_id;

    -- Mark dhalao assigned
    UPDATE public.dhalaos SET status = 'assigned' WHERE id = v_dhalao_id;

    -- Audit log
    INSERT INTO public.automation_logs
        (dhalao_name, fill_level, driver_id, distance_km, assignment_id, notification_id, status)
    VALUES (v_dhalao_name, v_fill_level, next_driver_id, next_distance,
            new_assignment_id, new_notif_id, 'REASSIGNED');

    RAISE NOTICE '[REASSIGNMENT_COMPLETE] next_driver=% assignment=% notification=%',
        next_driver_id, new_assignment_id, new_notif_id;

    RETURN jsonb_build_object(
        'success', true,
        'next_driver_id', next_driver_id,
        'new_assignment_id', new_assignment_id,
        'new_notification_id', new_notif_id
    );
END;
$function$
;
CREATE OR REPLACE FUNCTION public.reject_by_notification_rpc(p_notification_id uuid, p_reason text DEFAULT 'rejected'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
    v_notification    RECORD;
    v_assignment_id   UUID;
    v_assignment      RECORD;
    v_dhalao          RECORD;
    next_driver_id    UUID;
    next_distance     FLOAT;
    new_assignment_id UUID;
    new_notif_id      UUID;
    v_dhalao_id       UUID;
    v_driver_id       UUID;
BEGIN
    -- STEP 1 & 2: Start and Fetch
    PERFORM public.log_forensic_trace('STEP 1: RPC Started', NULL, NULL, NULL, p_notification_id, 'TRACE', 'reason: ' || p_reason);

    SELECT id, driver_id, dhalao_id, assignment_id, status
    INTO v_notification
    FROM public.notifications WHERE id = p_notification_id;

    IF v_notification.id IS NULL THEN
        PERFORM public.log_forensic_trace('FAILED: Notification Not Found', NULL, NULL, NULL, p_notification_id, 'ERROR', 'Could not find notification row');
        RETURN jsonb_build_object('success', false, 'error', 'Notification not found: ' || p_notification_id);
    END IF;

    v_dhalao_id := v_notification.dhalao_id;
    v_driver_id := v_notification.driver_id;

    PERFORM public.log_forensic_trace('STEP 2: Notification Fetched', v_dhalao_id, v_driver_id, v_notification.assignment_id, p_notification_id, 'TRACE');

    IF v_notification.status NOT IN ('pending') THEN
        PERFORM public.log_forensic_trace('FAILED: Notification Not Pending', v_dhalao_id, v_driver_id, v_notification.assignment_id, p_notification_id, 'ERROR', 'Status was ' || v_notification.status);
        RETURN jsonb_build_object('success', false, 'error', 'Notification already ' || v_notification.status);
    END IF;

    -- STEP 3: Current assignment fetched
    v_assignment_id := v_notification.assignment_id;

    IF v_assignment_id IS NULL THEN
        SELECT id INTO v_assignment_id
        FROM public.assignments
        WHERE dhalao_id = v_dhalao_id
          AND driver_id = v_driver_id
          AND status IN ('pending', 'accepted')
        ORDER BY assigned_at DESC LIMIT 1;
    END IF;

    PERFORM public.log_forensic_trace('STEP 3: Assignment Fetched', v_dhalao_id, v_driver_id, v_assignment_id, p_notification_id, 'TRACE');

    -- STEP 4: Rejected driver marked
    UPDATE public.notifications SET status = p_reason WHERE id = p_notification_id;
    
    IF v_assignment_id IS NOT NULL THEN
        UPDATE public.assignments SET status = p_reason WHERE id = v_assignment_id;
    END IF;

    UPDATE public.drivers SET status = 'available' WHERE id = v_driver_id;

    PERFORM public.log_forensic_trace('STEP 4: Driver & Assignment Marked Rejected', v_dhalao_id, v_driver_id, v_assignment_id, p_notification_id, 'TRACE');

    -- STEP 5: Next available drivers query executed
    SELECT fill_level, dhalao_name, latitude, longitude INTO v_dhalao
    FROM public.dhalaos WHERE id = v_dhalao_id;

    PERFORM public.log_forensic_trace('STEP 5: Executing Next Driver Query', v_dhalao_id, NULL, NULL, NULL, 'TRACE');

    -- STEP 6 & 7: Candidate drivers returned & Nearest selected
    SELECT d.id,
           COALESCE(public.haversine_distance_km(
             COALESCE(loc.latitude, d.latitude, 0),
             COALESCE(loc.longitude, d.longitude, 0),
             COALESCE(v_dhalao.latitude, 0), COALESCE(v_dhalao.longitude, 0)
           ), 9999) AS dist
    INTO next_driver_id, next_distance
    FROM public.drivers d
    LEFT JOIN (
        SELECT DISTINCT ON (driver_id) driver_id, latitude, longitude
        FROM public.driver_locations ORDER BY driver_id, recorded_at DESC
    ) loc ON loc.driver_id = d.id
    WHERE d.status = 'available'
      AND NOT EXISTS (
          SELECT 1 FROM public.assignments a
          WHERE a.dhalao_id = v_dhalao_id AND a.driver_id = d.id
            AND a.status IN ('rejected', 'expired')
            AND a.assigned_at > NOW() - INTERVAL '1 hour'
      )
      AND NOT EXISTS (
          SELECT 1 FROM public.notifications n
          WHERE n.dhalao_id = v_dhalao_id AND n.driver_id = d.id
            AND n.status IN ('rejected', 'expired')
            AND n.created_at > NOW() - INTERVAL '1 hour'
      )
    ORDER BY dist ASC LIMIT 1;

    IF next_driver_id IS NULL THEN
        UPDATE public.dhalaos SET status = 'waiting_for_driver' WHERE id = v_dhalao_id;
        PERFORM public.log_forensic_trace('FAILED: No Eligible Drivers Found', v_dhalao_id, NULL, NULL, NULL, 'FAILED_NO_DRIVERS', 'Query returned null');
        RETURN jsonb_build_object('success', true, 'next_driver', false, 'reason', 'No available drivers remain');
    END IF;

    PERFORM public.log_forensic_trace('STEP 7: Next Driver Found', v_dhalao_id, next_driver_id, NULL, NULL, 'TRACE', 'Distance: ' || next_distance);

    -- STEP 8: New assignment inserted
    INSERT INTO public.assignments (dhalao_id, driver_id, status, assigned_at)
    VALUES (v_dhalao_id, next_driver_id, 'pending', NOW())
    RETURNING id INTO new_assignment_id;

    PERFORM public.log_forensic_trace('STEP 8: New Assignment Created', v_dhalao_id, next_driver_id, new_assignment_id, NULL, 'TRACE');

    -- STEP 9: New notification inserted
    INSERT INTO public.notifications (driver_id, dhalao_id, assignment_id, message, status, expires_at)
    VALUES (
        next_driver_id, v_dhalao_id, new_assignment_id,
        '🚨 New collection request: ' || v_dhalao.dhalao_name || ' is at ' || v_dhalao.fill_level ||
        '% capacity. Please proceed immediately. Request expires in 2 minutes.',
        'pending', NOW() + INTERVAL '2 minutes'
    ) RETURNING id INTO new_notif_id;

    PERFORM public.log_forensic_trace('STEP 9: New Notification Created', v_dhalao_id, next_driver_id, new_assignment_id, new_notif_id, 'TRACE');

    -- STEP 10: Realtime event fired (implicitly happens on insert) & Dhalao updated
    UPDATE public.dhalaos SET status = 'assigned' WHERE id = v_dhalao_id;

    PERFORM public.log_forensic_trace('STEP 10 & 11: Transaction Complete', v_dhalao_id, next_driver_id, new_assignment_id, new_notif_id, 'REASSIGNED');

    RETURN jsonb_build_object(
        'success', true,
        'next_driver_id', next_driver_id,
        'new_assignment_id', new_assignment_id,
        'new_notification_id', new_notif_id
    );
END;
$function$
;
CREATE OR REPLACE FUNCTION public.reject_driver_application(p_application_id uuid, p_remarks text, p_rejected_by text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
  UPDATE driver_applications
  SET
    application_status = 'rejected',
    rejection_remarks  = p_remarks,
    approved_by        = p_rejected_by,
    updated_at         = NOW()
  WHERE id = p_application_id;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.set_driver_availability(p_driver_id uuid, p_mode text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.set_updated_at()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.trg_fn_auto_assign()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.fill_level >= 80
     AND (OLD.fill_level IS NULL OR OLD.fill_level < 80)
  THEN
    PERFORM create_assignment_for_dhalao(NEW.id);
  END IF;
  RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.trg_fn_auto_complete()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  v_assignment assignments%ROWTYPE;
  v_proof_id UUID;
BEGIN
  -- When sensor drops <= 20
  IF NEW.fill_level <= 20 AND OLD.fill_level > 20 THEN
    
    -- Find active accepted assignment for this dhalao (including arrived)
    SELECT * INTO v_assignment
    FROM   assignments
    WHERE  dhalao_id = NEW.id AND status IN ('accepted', 'arrived')
    ORDER  BY accepted_at DESC
    LIMIT  1;

    IF v_assignment.id IS NOT NULL THEN
      -- Check if verification proof has been uploaded
      SELECT id INTO v_proof_id 
      FROM collection_proofs 
      WHERE assignment_id = v_assignment.id AND verification_status = 'uploaded'
      LIMIT 1;

      -- ONLY proceed if proof exists!
      IF v_proof_id IS NOT NULL THEN
        
        -- Complete assignment
        UPDATE assignments
        SET status = 'completed', completed_at = NOW()
        WHERE id = v_assignment.id;

        -- Verify proof
        UPDATE collection_proofs
        SET verification_status = 'verified'
        WHERE id = v_proof_id;

        -- Free driver & increment stats
        UPDATE drivers 
        SET status = 'available', 
            completed_jobs = COALESCE(completed_jobs, 0) + 1
        WHERE id = v_assignment.driver_id;

        -- Stamp dhalao
        UPDATE dhalaos SET last_emptied = NOW()
        WHERE id = NEW.id;

        -- History record
        INSERT INTO dhalao_history
          (dhalao_id, fill_level)
        VALUES
          (NEW.id, NEW.fill_level);

        -- Logs
        INSERT INTO automation_logs (dhalao_name, fill_level, driver_id, assignment_id, status)
        VALUES (NEW.dhalao_name, NEW.fill_level, v_assignment.driver_id, v_assignment.id, 'sensor_confirmed');

        INSERT INTO automation_logs (dhalao_name, fill_level, driver_id, distance_km, assignment_id, status)
        VALUES (NEW.dhalao_name, NEW.fill_level, v_assignment.driver_id, v_assignment.distance_km, v_assignment.id, 'trip_completed');
                
        INSERT INTO automation_logs (dhalao_name, fill_level, driver_id, assignment_id, status)
        VALUES (NEW.dhalao_name, NEW.fill_level, v_assignment.driver_id, v_assignment.id, 'driver_available');

      ELSE
        -- Log that sensor fired but proof is missing
        INSERT INTO automation_logs (dhalao_name, fill_level, driver_id, assignment_id, status)
        VALUES (NEW.dhalao_name, NEW.fill_level, v_assignment.driver_id, v_assignment.id, 'sensor_dropped_without_proof');
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.trg_fn_block_offline_assignment()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  v_mode TEXT;
BEGIN
  -- Only check rows where driver_id is being set
  IF NEW.driver_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- Skip check for terminal/finalised statuses that don't create new work
  -- (completed, rejected history rows are fine to keep as-is)
  IF NEW.status IN ('completed', 'rejected', 'expired', 'cancelled') THEN
    RETURN NEW;
  END IF;

  SELECT availability_mode INTO v_mode
  FROM drivers WHERE id = NEW.driver_id;

  IF v_mode = 'offline' THEN
    RAISE EXCEPTION
      '[Phase19] BLOCKED: Cannot assign job to offline driver %. availability_mode = offline.',
      NEW.driver_id
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.trg_fn_driver_available()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.trg_fn_log_availability_change()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF OLD.availability_mode IS DISTINCT FROM NEW.availability_mode THEN
    INSERT INTO driver_availability_logs (driver_id, previous_mode, new_mode)
    VALUES (NEW.id, OLD.availability_mode, NEW.availability_mode);
  END IF;
  RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.trg_fn_restore_driver_on_completion()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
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
$function$
;
CREATE OR REPLACE FUNCTION public.trigger_assignment_status_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
    -- 1. When an assignment is COMPLETED
    IF NEW.status = 'completed' AND OLD.status != 'completed' THEN
        UPDATE public.drivers
        SET status = 'available',
            completed_jobs = COALESCE(completed_jobs, 0) + 1
        WHERE id = NEW.driver_id;
    END IF;
    
    -- 2. When an assignment is REJECTED or EXPIRED
    IF NEW.status IN ('rejected', 'expired') AND OLD.status NOT IN ('rejected', 'expired') THEN
        UPDATE public.drivers
        SET status = 'available'
        WHERE id = NEW.driver_id;
    END IF;

    RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.trigger_dhalao_assignment()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
    nearest_driver_id UUID;
    nearest_distance  FLOAT;
    v_assignment_id   UUID;
    v_notification_id UUID;
BEGIN
    RAISE NOTICE '[TRIGGER FIRED] dhalao=% fill=% status=%', NEW.dhalao_name, NEW.fill_level, NEW.status;

    IF NEW.fill_level >= 80 AND NEW.status NOT IN ('assigned', 'in_progress') THEN

        IF EXISTS (
            SELECT 1 FROM public.assignments
            WHERE dhalao_id = NEW.id AND status IN ('pending', 'accepted', 'in_progress')
        ) THEN
            INSERT INTO public.automation_logs (dhalao_name, fill_level, status)
            VALUES (NEW.dhalao_name, NEW.fill_level, 'DUPLICATE_SKIPPED');
            RAISE NOTICE '[DUPLICATE SKIPPED]';
            RETURN NEW;
        END IF;

        SELECT d.id,
               COALESCE(public.haversine_distance_km(
                 COALESCE(loc.latitude, d.latitude, 0),
                 COALESCE(loc.longitude, d.longitude, 0),
                 COALESCE(NEW.latitude, 0), COALESCE(NEW.longitude, 0)
               ), 9999) AS dist
        INTO nearest_driver_id, nearest_distance
        FROM public.drivers d
        LEFT JOIN (
            SELECT DISTINCT ON (driver_id) driver_id, latitude, longitude
            FROM public.driver_locations ORDER BY driver_id, recorded_at DESC
        ) loc ON loc.driver_id = d.id
        WHERE d.status = 'available'
          AND NOT EXISTS (
              SELECT 1 FROM public.assignments a
              WHERE a.dhalao_id = NEW.id AND a.driver_id = d.id
                AND a.status IN ('rejected', 'expired')
                AND a.assigned_at > NOW() - INTERVAL '1 hour'
          )
        ORDER BY dist ASC LIMIT 1;

        IF nearest_driver_id IS NOT NULL THEN
            INSERT INTO public.assignments (dhalao_id, driver_id, status, assigned_at)
            VALUES (NEW.id, nearest_driver_id, 'pending', NOW())
            RETURNING id INTO v_assignment_id;

            -- *** CRITICAL FIX: assignment_id NOW embedded in notification ***
            INSERT INTO public.notifications (driver_id, dhalao_id, assignment_id, message, status, expires_at)
            VALUES (
                nearest_driver_id, NEW.id, v_assignment_id,
                '🚨 New collection request: ' || NEW.dhalao_name || ' is at ' || NEW.fill_level ||
                '% capacity. Please proceed immediately. Request expires in 2 minutes.',
                'pending', NOW() + INTERVAL '2 minutes'
            ) RETURNING id INTO v_notification_id;

            INSERT INTO public.automation_logs
                (dhalao_name, fill_level, driver_id, distance_km, assignment_id, notification_id, status)
            VALUES (NEW.dhalao_name, NEW.fill_level, nearest_driver_id,
                    nearest_distance, v_assignment_id, v_notification_id, 'SUCCESS');

            RAISE NOTICE '[SUCCESS] assignment=% notification=% driver=%', v_assignment_id, v_notification_id, nearest_driver_id;
            NEW.status := 'assigned';
        ELSE
            INSERT INTO public.automation_logs (dhalao_name, fill_level, status)
            VALUES (NEW.dhalao_name, NEW.fill_level, 'FAILED_NO_DRIVERS');
            RAISE NOTICE '[FAILED_NO_DRIVERS]';
            NEW.status := 'waiting_for_driver';
        END IF;
    ELSE
        RAISE NOTICE '[SKIPPED] fill=% status=%', NEW.fill_level, NEW.status;
    END IF;

    RETURN NEW;
END;
$function$
;
CREATE OR REPLACE FUNCTION public.trigger_reassignment(p_dhalao_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
    -- Update the dhalao back to 'available'
    -- This UPDATE statement will immediately be intercepted by the 
    -- BEFORE UPDATE trigger 'dhalao_automation_trigger'.
    -- The trigger will see NEW.status = 'available' and NEW.fill_level >= 80
    -- and will automatically assign the next driver, skipping the rejected driver.
    UPDATE public.dhalaos
    SET status = 'available',
        fill_level = fill_level -- Touch fill_level to guarantee trigger fires
    WHERE id = p_dhalao_id;
END;
$function$
;
SET check_function_bodies=true;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION handle_new_user();
CREATE TRIGGER assignment_status_trigger AFTER UPDATE ON public.assignments FOR EACH ROW EXECUTE FUNCTION trigger_assignment_status_change();
CREATE TRIGGER auto_restore_driver_trigger AFTER UPDATE ON public.assignments FOR EACH ROW EXECUTE FUNCTION auto_restore_driver_on_assignment_change();
CREATE TRIGGER trg_block_offline_assignment BEFORE INSERT OR UPDATE OF driver_id, status ON public.assignments FOR EACH ROW EXECUTE FUNCTION trg_fn_block_offline_assignment();
CREATE TRIGGER trg_restore_driver_on_completion AFTER UPDATE OF status ON public.assignments FOR EACH ROW EXECUTE FUNCTION trg_fn_restore_driver_on_completion();
CREATE TRIGGER trg_auto_assign AFTER UPDATE OF fill_level ON public.dhalaos FOR EACH ROW EXECUTE FUNCTION trg_fn_auto_assign();
CREATE TRIGGER trg_driver_applications_updated_at BEFORE UPDATE ON public.driver_applications FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_driver_available AFTER UPDATE OF status ON public.drivers FOR EACH ROW EXECUTE FUNCTION trg_fn_driver_available();
CREATE TRIGGER trg_log_availability_change AFTER UPDATE ON public.drivers FOR EACH ROW EXECUTE FUNCTION trg_fn_log_availability_change();
CREATE POLICY "auth_all_queues" ON public.assignment_queues AS PERMISSIVE FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "authenticated_insert_assignments" ON public.assignments AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "driver_read_own_assignments" ON public.assignments AS PERMISSIVE FOR SELECT TO authenticated USING ((driver_id IN ( SELECT drivers.id
   FROM drivers
  WHERE (drivers.auth_user_id = auth.uid()))));
CREATE POLICY "driver_update_own_assignments" ON public.assignments AS PERMISSIVE FOR UPDATE TO authenticated USING ((driver_id IN ( SELECT drivers.id
   FROM drivers
  WHERE (drivers.auth_user_id = auth.uid()))));
CREATE POLICY "drivers_select_own_assignments" ON public.assignments AS PERMISSIVE FOR SELECT TO authenticated USING ((driver_id IN ( SELECT drivers.id
   FROM drivers
  WHERE (drivers.auth_user_id = auth.uid()))));
CREATE POLICY "drivers_update_own_assignments" ON public.assignments AS PERMISSIVE FOR UPDATE TO authenticated USING ((driver_id IN ( SELECT drivers.id
   FROM drivers
  WHERE (drivers.auth_user_id = auth.uid())))) WITH CHECK ((driver_id IN ( SELECT drivers.id
   FROM drivers
  WHERE (drivers.auth_user_id = auth.uid()))));
CREATE POLICY "service_role_full_access_assignments" ON public.assignments AS PERMISSIVE FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "auth_all" ON public.automation_logs AS PERMISSIVE FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "auth_all" ON public.collection_proofs AS PERMISSIVE FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "auth_all" ON public.dhalao_history AS PERMISSIVE FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "authenticated_insert_dhalao_history" ON public.dhalao_history AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "authenticated_select_dhalao_history" ON public.dhalao_history AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "authenticated_select_dhalaos" ON public.dhalaos AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "authenticated_update_dhalaos" ON public.dhalaos AS PERMISSIVE FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "service_role_full_access_dhalaos" ON public.dhalaos AS PERMISSIVE FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "Anon can insert application" ON public.driver_applications AS PERMISSIVE FOR INSERT TO anon,authenticated WITH CHECK (true);
CREATE POLICY "Officers can delete applications" ON public.driver_applications AS PERMISSIVE FOR DELETE TO authenticated USING ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = 'officer'::text));
CREATE POLICY "Officers can select all applications" ON public.driver_applications AS PERMISSIVE FOR SELECT TO authenticated USING ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = 'officer'::text));
CREATE POLICY "Officers can update applications" ON public.driver_applications AS PERMISSIVE FOR UPDATE TO authenticated USING ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = 'officer'::text)) WITH CHECK ((((auth.jwt() -> 'user_metadata'::text) ->> 'role'::text) = 'officer'::text));
CREATE POLICY "officers_can_read" ON public.driver_applications AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "officers_can_update" ON public.driver_applications AS PERMISSIVE FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "public_can_apply" ON public.driver_applications AS PERMISSIVE FOR INSERT TO anon,authenticated WITH CHECK (true);
CREATE POLICY "driver_can_read_own_availability_logs" ON public.driver_availability_logs AS PERMISSIVE FOR SELECT TO public USING ((driver_id IN ( SELECT drivers.id
   FROM drivers
  WHERE (drivers.auth_user_id = auth.uid()))));
CREATE POLICY "auth_all" ON public.driver_locations AS PERMISSIVE FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "driver_manage_own_locations" ON public.driver_locations AS PERMISSIVE FOR ALL TO authenticated USING ((driver_id IN ( SELECT drivers.id
   FROM drivers
  WHERE (drivers.auth_user_id = auth.uid())))) WITH CHECK ((driver_id IN ( SELECT drivers.id
   FROM drivers
  WHERE (drivers.auth_user_id = auth.uid()))));
CREATE POLICY "auth_all" ON public.driver_monthly_stats AS PERMISSIVE FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "driver_read_own_stats" ON public.driver_monthly_stats AS PERMISSIVE FOR SELECT TO authenticated USING ((driver_id IN ( SELECT drivers.id
   FROM drivers
  WHERE (drivers.auth_user_id = auth.uid()))));
CREATE POLICY "driver_read_own_profile" ON public.drivers AS PERMISSIVE FOR SELECT TO authenticated USING ((auth.uid() = auth_user_id));
CREATE POLICY "driver_update_own_profile" ON public.drivers AS PERMISSIVE FOR UPDATE TO authenticated USING ((auth.uid() = auth_user_id));
CREATE POLICY "drivers_select_all" ON public.drivers AS PERMISSIVE FOR SELECT TO authenticated USING (true);
CREATE POLICY "drivers_update_own_profile" ON public.drivers AS PERMISSIVE FOR UPDATE TO authenticated USING ((auth_user_id = auth.uid())) WITH CHECK ((auth_user_id = auth.uid()));
CREATE POLICY "service_role_full_access_drivers" ON public.drivers AS PERMISSIVE FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "authenticated_insert_notifications" ON public.notifications AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "driver_read_own_notifications" ON public.notifications AS PERMISSIVE FOR SELECT TO authenticated USING ((driver_id IN ( SELECT drivers.id
   FROM drivers
  WHERE (drivers.auth_user_id = auth.uid()))));
CREATE POLICY "driver_update_own_notifications" ON public.notifications AS PERMISSIVE FOR UPDATE TO authenticated USING ((driver_id IN ( SELECT drivers.id
   FROM drivers
  WHERE (drivers.auth_user_id = auth.uid()))));
CREATE POLICY "drivers_select_own_notifications" ON public.notifications AS PERMISSIVE FOR SELECT TO authenticated USING ((driver_id IN ( SELECT drivers.id
   FROM drivers
  WHERE (drivers.auth_user_id = auth.uid()))));
CREATE POLICY "drivers_update_own_notifications" ON public.notifications AS PERMISSIVE FOR UPDATE TO authenticated USING ((driver_id IN ( SELECT drivers.id
   FROM drivers
  WHERE (drivers.auth_user_id = auth.uid())))) WITH CHECK ((driver_id IN ( SELECT drivers.id
   FROM drivers
  WHERE (drivers.auth_user_id = auth.uid()))));
CREATE POLICY "service_role_full_access_notifications" ON public.notifications AS PERMISSIVE FOR ALL TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "Allow authenticated uploads" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((bucket_id = 'collection-proofs'::text));
CREATE POLICY "Allow public reads" ON storage.objects AS PERMISSIVE FOR SELECT TO public USING ((bucket_id = 'collection-proofs'::text));
CREATE POLICY "Officers can read driver documents" ON storage.objects AS PERMISSIVE FOR SELECT TO anon,authenticated USING ((bucket_id = 'driver-documents'::text));
CREATE POLICY "Public can upload driver documents" ON storage.objects AS PERMISSIVE FOR INSERT TO anon,authenticated WITH CHECK ((bucket_id = 'driver-documents'::text));
CREATE POLICY "allow_public_read" ON storage.objects AS PERMISSIVE FOR SELECT TO anon,authenticated USING ((bucket_id = 'driver-documents'::text));
CREATE POLICY "allow_public_upload" ON storage.objects AS PERMISSIVE FOR INSERT TO anon,authenticated WITH CHECK ((bucket_id = 'driver-documents'::text));
CREATE POLICY "anon_can_upload_docs" ON storage.objects AS PERMISSIVE FOR INSERT TO anon,authenticated WITH CHECK ((bucket_id = 'driver-documents'::text));
CREATE POLICY "officer_manage_driver_docs" ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING ((bucket_id = 'driver-documents'::text));
CREATE POLICY "public_can_read_docs" ON storage.objects AS PERMISSIVE FOR SELECT TO anon,authenticated USING ((bucket_id = 'driver-documents'::text));
CREATE POLICY "public_read_driver_docs" ON storage.objects AS PERMISSIVE FOR SELECT TO anon,authenticated USING ((bucket_id = 'driver-documents'::text));
CREATE POLICY "public_upload_driver_docs" ON storage.objects AS PERMISSIVE FOR INSERT TO anon,authenticated WITH CHECK ((bucket_id = 'driver-documents'::text));
CREATE POLICY "recruitment_anon_upload_docs" ON storage.objects AS PERMISSIVE FOR INSERT TO anon,authenticated WITH CHECK ((bucket_id = 'driver-documents'::text));
CREATE POLICY "recruitment_public_read_docs" ON storage.objects AS PERMISSIVE FOR SELECT TO anon,authenticated USING ((bucket_id = 'driver-documents'::text));
GRANT DELETE ON public.assignment_queues TO anon;
GRANT INSERT ON public.assignment_queues TO anon;
GRANT REFERENCES ON public.assignment_queues TO anon;
GRANT SELECT ON public.assignment_queues TO anon;
GRANT TRIGGER ON public.assignment_queues TO anon;
GRANT TRUNCATE ON public.assignment_queues TO anon;
GRANT UPDATE ON public.assignment_queues TO anon;
GRANT DELETE ON public.assignment_queues TO authenticated;
GRANT INSERT ON public.assignment_queues TO authenticated;
GRANT REFERENCES ON public.assignment_queues TO authenticated;
GRANT SELECT ON public.assignment_queues TO authenticated;
GRANT TRIGGER ON public.assignment_queues TO authenticated;
GRANT TRUNCATE ON public.assignment_queues TO authenticated;
GRANT UPDATE ON public.assignment_queues TO authenticated;
GRANT DELETE ON public.assignment_queues TO service_role;
GRANT INSERT ON public.assignment_queues TO service_role;
GRANT REFERENCES ON public.assignment_queues TO service_role;
GRANT SELECT ON public.assignment_queues TO service_role;
GRANT TRIGGER ON public.assignment_queues TO service_role;
GRANT TRUNCATE ON public.assignment_queues TO service_role;
GRANT UPDATE ON public.assignment_queues TO service_role;
GRANT DELETE ON public.assignments TO anon;
GRANT INSERT ON public.assignments TO anon;
GRANT REFERENCES ON public.assignments TO anon;
GRANT SELECT ON public.assignments TO anon;
GRANT TRIGGER ON public.assignments TO anon;
GRANT TRUNCATE ON public.assignments TO anon;
GRANT UPDATE ON public.assignments TO anon;
GRANT DELETE ON public.assignments TO authenticated;
GRANT INSERT ON public.assignments TO authenticated;
GRANT REFERENCES ON public.assignments TO authenticated;
GRANT SELECT ON public.assignments TO authenticated;
GRANT TRIGGER ON public.assignments TO authenticated;
GRANT TRUNCATE ON public.assignments TO authenticated;
GRANT UPDATE ON public.assignments TO authenticated;
GRANT DELETE ON public.assignments TO service_role;
GRANT INSERT ON public.assignments TO service_role;
GRANT REFERENCES ON public.assignments TO service_role;
GRANT SELECT ON public.assignments TO service_role;
GRANT TRIGGER ON public.assignments TO service_role;
GRANT TRUNCATE ON public.assignments TO service_role;
GRANT UPDATE ON public.assignments TO service_role;
GRANT DELETE ON public.automation_logs TO anon;
GRANT INSERT ON public.automation_logs TO anon;
GRANT REFERENCES ON public.automation_logs TO anon;
GRANT SELECT ON public.automation_logs TO anon;
GRANT TRIGGER ON public.automation_logs TO anon;
GRANT TRUNCATE ON public.automation_logs TO anon;
GRANT UPDATE ON public.automation_logs TO anon;
GRANT DELETE ON public.automation_logs TO authenticated;
GRANT INSERT ON public.automation_logs TO authenticated;
GRANT REFERENCES ON public.automation_logs TO authenticated;
GRANT SELECT ON public.automation_logs TO authenticated;
GRANT TRIGGER ON public.automation_logs TO authenticated;
GRANT TRUNCATE ON public.automation_logs TO authenticated;
GRANT UPDATE ON public.automation_logs TO authenticated;
GRANT DELETE ON public.automation_logs TO service_role;
GRANT INSERT ON public.automation_logs TO service_role;
GRANT REFERENCES ON public.automation_logs TO service_role;
GRANT SELECT ON public.automation_logs TO service_role;
GRANT TRIGGER ON public.automation_logs TO service_role;
GRANT TRUNCATE ON public.automation_logs TO service_role;
GRANT UPDATE ON public.automation_logs TO service_role;
GRANT DELETE ON public.collection_proofs TO anon;
GRANT INSERT ON public.collection_proofs TO anon;
GRANT REFERENCES ON public.collection_proofs TO anon;
GRANT SELECT ON public.collection_proofs TO anon;
GRANT TRIGGER ON public.collection_proofs TO anon;
GRANT TRUNCATE ON public.collection_proofs TO anon;
GRANT UPDATE ON public.collection_proofs TO anon;
GRANT DELETE ON public.collection_proofs TO authenticated;
GRANT INSERT ON public.collection_proofs TO authenticated;
GRANT REFERENCES ON public.collection_proofs TO authenticated;
GRANT SELECT ON public.collection_proofs TO authenticated;
GRANT TRIGGER ON public.collection_proofs TO authenticated;
GRANT TRUNCATE ON public.collection_proofs TO authenticated;
GRANT UPDATE ON public.collection_proofs TO authenticated;
GRANT DELETE ON public.collection_proofs TO service_role;
GRANT INSERT ON public.collection_proofs TO service_role;
GRANT REFERENCES ON public.collection_proofs TO service_role;
GRANT SELECT ON public.collection_proofs TO service_role;
GRANT TRIGGER ON public.collection_proofs TO service_role;
GRANT TRUNCATE ON public.collection_proofs TO service_role;
GRANT UPDATE ON public.collection_proofs TO service_role;
GRANT DELETE ON public.dhalao_history TO anon;
GRANT INSERT ON public.dhalao_history TO anon;
GRANT REFERENCES ON public.dhalao_history TO anon;
GRANT SELECT ON public.dhalao_history TO anon;
GRANT TRIGGER ON public.dhalao_history TO anon;
GRANT TRUNCATE ON public.dhalao_history TO anon;
GRANT UPDATE ON public.dhalao_history TO anon;
GRANT DELETE ON public.dhalao_history TO authenticated;
GRANT INSERT ON public.dhalao_history TO authenticated;
GRANT REFERENCES ON public.dhalao_history TO authenticated;
GRANT SELECT ON public.dhalao_history TO authenticated;
GRANT TRIGGER ON public.dhalao_history TO authenticated;
GRANT TRUNCATE ON public.dhalao_history TO authenticated;
GRANT UPDATE ON public.dhalao_history TO authenticated;
GRANT DELETE ON public.dhalao_history TO service_role;
GRANT INSERT ON public.dhalao_history TO service_role;
GRANT REFERENCES ON public.dhalao_history TO service_role;
GRANT SELECT ON public.dhalao_history TO service_role;
GRANT TRIGGER ON public.dhalao_history TO service_role;
GRANT TRUNCATE ON public.dhalao_history TO service_role;
GRANT UPDATE ON public.dhalao_history TO service_role;
GRANT DELETE ON public.dhalaos TO anon;
GRANT INSERT ON public.dhalaos TO anon;
GRANT REFERENCES ON public.dhalaos TO anon;
GRANT SELECT ON public.dhalaos TO anon;
GRANT TRIGGER ON public.dhalaos TO anon;
GRANT TRUNCATE ON public.dhalaos TO anon;
GRANT UPDATE ON public.dhalaos TO anon;
GRANT DELETE ON public.dhalaos TO authenticated;
GRANT INSERT ON public.dhalaos TO authenticated;
GRANT REFERENCES ON public.dhalaos TO authenticated;
GRANT SELECT ON public.dhalaos TO authenticated;
GRANT TRIGGER ON public.dhalaos TO authenticated;
GRANT TRUNCATE ON public.dhalaos TO authenticated;
GRANT UPDATE ON public.dhalaos TO authenticated;
GRANT DELETE ON public.dhalaos TO service_role;
GRANT INSERT ON public.dhalaos TO service_role;
GRANT REFERENCES ON public.dhalaos TO service_role;
GRANT SELECT ON public.dhalaos TO service_role;
GRANT TRIGGER ON public.dhalaos TO service_role;
GRANT TRUNCATE ON public.dhalaos TO service_role;
GRANT UPDATE ON public.dhalaos TO service_role;
GRANT DELETE ON public.driver_applications TO anon;
GRANT INSERT ON public.driver_applications TO anon;
GRANT REFERENCES ON public.driver_applications TO anon;
GRANT SELECT ON public.driver_applications TO anon;
GRANT TRIGGER ON public.driver_applications TO anon;
GRANT TRUNCATE ON public.driver_applications TO anon;
GRANT UPDATE ON public.driver_applications TO anon;
GRANT DELETE ON public.driver_applications TO authenticated;
GRANT INSERT ON public.driver_applications TO authenticated;
GRANT REFERENCES ON public.driver_applications TO authenticated;
GRANT SELECT ON public.driver_applications TO authenticated;
GRANT TRIGGER ON public.driver_applications TO authenticated;
GRANT TRUNCATE ON public.driver_applications TO authenticated;
GRANT UPDATE ON public.driver_applications TO authenticated;
GRANT DELETE ON public.driver_applications TO service_role;
GRANT INSERT ON public.driver_applications TO service_role;
GRANT REFERENCES ON public.driver_applications TO service_role;
GRANT SELECT ON public.driver_applications TO service_role;
GRANT TRIGGER ON public.driver_applications TO service_role;
GRANT TRUNCATE ON public.driver_applications TO service_role;
GRANT UPDATE ON public.driver_applications TO service_role;
GRANT DELETE ON public.driver_availability_logs TO anon;
GRANT INSERT ON public.driver_availability_logs TO anon;
GRANT REFERENCES ON public.driver_availability_logs TO anon;
GRANT SELECT ON public.driver_availability_logs TO anon;
GRANT TRIGGER ON public.driver_availability_logs TO anon;
GRANT TRUNCATE ON public.driver_availability_logs TO anon;
GRANT UPDATE ON public.driver_availability_logs TO anon;
GRANT DELETE ON public.driver_availability_logs TO authenticated;
GRANT INSERT ON public.driver_availability_logs TO authenticated;
GRANT REFERENCES ON public.driver_availability_logs TO authenticated;
GRANT SELECT ON public.driver_availability_logs TO authenticated;
GRANT TRIGGER ON public.driver_availability_logs TO authenticated;
GRANT TRUNCATE ON public.driver_availability_logs TO authenticated;
GRANT UPDATE ON public.driver_availability_logs TO authenticated;
GRANT DELETE ON public.driver_availability_logs TO service_role;
GRANT INSERT ON public.driver_availability_logs TO service_role;
GRANT REFERENCES ON public.driver_availability_logs TO service_role;
GRANT SELECT ON public.driver_availability_logs TO service_role;
GRANT TRIGGER ON public.driver_availability_logs TO service_role;
GRANT TRUNCATE ON public.driver_availability_logs TO service_role;
GRANT UPDATE ON public.driver_availability_logs TO service_role;
GRANT DELETE ON public.driver_locations TO anon;
GRANT INSERT ON public.driver_locations TO anon;
GRANT REFERENCES ON public.driver_locations TO anon;
GRANT SELECT ON public.driver_locations TO anon;
GRANT TRIGGER ON public.driver_locations TO anon;
GRANT TRUNCATE ON public.driver_locations TO anon;
GRANT UPDATE ON public.driver_locations TO anon;
GRANT DELETE ON public.driver_locations TO authenticated;
GRANT INSERT ON public.driver_locations TO authenticated;
GRANT REFERENCES ON public.driver_locations TO authenticated;
GRANT SELECT ON public.driver_locations TO authenticated;
GRANT TRIGGER ON public.driver_locations TO authenticated;
GRANT TRUNCATE ON public.driver_locations TO authenticated;
GRANT UPDATE ON public.driver_locations TO authenticated;
GRANT DELETE ON public.driver_locations TO service_role;
GRANT INSERT ON public.driver_locations TO service_role;
GRANT REFERENCES ON public.driver_locations TO service_role;
GRANT SELECT ON public.driver_locations TO service_role;
GRANT TRIGGER ON public.driver_locations TO service_role;
GRANT TRUNCATE ON public.driver_locations TO service_role;
GRANT UPDATE ON public.driver_locations TO service_role;
GRANT DELETE ON public.driver_monthly_stats TO anon;
GRANT INSERT ON public.driver_monthly_stats TO anon;
GRANT REFERENCES ON public.driver_monthly_stats TO anon;
GRANT SELECT ON public.driver_monthly_stats TO anon;
GRANT TRIGGER ON public.driver_monthly_stats TO anon;
GRANT TRUNCATE ON public.driver_monthly_stats TO anon;
GRANT UPDATE ON public.driver_monthly_stats TO anon;
GRANT DELETE ON public.driver_monthly_stats TO authenticated;
GRANT INSERT ON public.driver_monthly_stats TO authenticated;
GRANT REFERENCES ON public.driver_monthly_stats TO authenticated;
GRANT SELECT ON public.driver_monthly_stats TO authenticated;
GRANT TRIGGER ON public.driver_monthly_stats TO authenticated;
GRANT TRUNCATE ON public.driver_monthly_stats TO authenticated;
GRANT UPDATE ON public.driver_monthly_stats TO authenticated;
GRANT DELETE ON public.driver_monthly_stats TO service_role;
GRANT INSERT ON public.driver_monthly_stats TO service_role;
GRANT REFERENCES ON public.driver_monthly_stats TO service_role;
GRANT SELECT ON public.driver_monthly_stats TO service_role;
GRANT TRIGGER ON public.driver_monthly_stats TO service_role;
GRANT TRUNCATE ON public.driver_monthly_stats TO service_role;
GRANT UPDATE ON public.driver_monthly_stats TO service_role;
GRANT DELETE ON public.drivers TO anon;
GRANT INSERT ON public.drivers TO anon;
GRANT REFERENCES ON public.drivers TO anon;
GRANT SELECT ON public.drivers TO anon;
GRANT TRIGGER ON public.drivers TO anon;
GRANT TRUNCATE ON public.drivers TO anon;
GRANT UPDATE ON public.drivers TO anon;
GRANT DELETE ON public.drivers TO authenticated;
GRANT INSERT ON public.drivers TO authenticated;
GRANT REFERENCES ON public.drivers TO authenticated;
GRANT SELECT ON public.drivers TO authenticated;
GRANT TRIGGER ON public.drivers TO authenticated;
GRANT TRUNCATE ON public.drivers TO authenticated;
GRANT UPDATE ON public.drivers TO authenticated;
GRANT DELETE ON public.drivers TO service_role;
GRANT INSERT ON public.drivers TO service_role;
GRANT REFERENCES ON public.drivers TO service_role;
GRANT SELECT ON public.drivers TO service_role;
GRANT TRIGGER ON public.drivers TO service_role;
GRANT TRUNCATE ON public.drivers TO service_role;
GRANT UPDATE ON public.drivers TO service_role;
GRANT DELETE ON public.notifications TO anon;
GRANT INSERT ON public.notifications TO anon;
GRANT REFERENCES ON public.notifications TO anon;
GRANT SELECT ON public.notifications TO anon;
GRANT TRIGGER ON public.notifications TO anon;
GRANT TRUNCATE ON public.notifications TO anon;
GRANT UPDATE ON public.notifications TO anon;
GRANT DELETE ON public.notifications TO authenticated;
GRANT INSERT ON public.notifications TO authenticated;
GRANT REFERENCES ON public.notifications TO authenticated;
GRANT SELECT ON public.notifications TO authenticated;
GRANT TRIGGER ON public.notifications TO authenticated;
GRANT TRUNCATE ON public.notifications TO authenticated;
GRANT UPDATE ON public.notifications TO authenticated;
GRANT DELETE ON public.notifications TO service_role;
GRANT INSERT ON public.notifications TO service_role;
GRANT REFERENCES ON public.notifications TO service_role;
GRANT SELECT ON public.notifications TO service_role;
GRANT TRIGGER ON public.notifications TO service_role;
GRANT TRUNCATE ON public.notifications TO service_role;
GRANT UPDATE ON public.notifications TO service_role;
GRANT DELETE ON storage.buckets TO anon;
GRANT INSERT ON storage.buckets TO anon;
GRANT SELECT ON storage.buckets TO anon;
GRANT UPDATE ON storage.buckets TO anon;
GRANT DELETE ON storage.buckets TO authenticated;
GRANT INSERT ON storage.buckets TO authenticated;
GRANT SELECT ON storage.buckets TO authenticated;
GRANT UPDATE ON storage.buckets TO authenticated;
GRANT DELETE ON storage.buckets TO service_role;
GRANT INSERT ON storage.buckets TO service_role;
GRANT REFERENCES ON storage.buckets TO service_role;
GRANT SELECT ON storage.buckets TO service_role;
GRANT TRIGGER ON storage.buckets TO service_role;
GRANT TRUNCATE ON storage.buckets TO service_role;
GRANT UPDATE ON storage.buckets TO service_role;
GRANT DELETE ON storage.objects TO anon;
GRANT INSERT ON storage.objects TO anon;
GRANT SELECT ON storage.objects TO anon;
GRANT UPDATE ON storage.objects TO anon;
GRANT DELETE ON storage.objects TO authenticated;
GRANT INSERT ON storage.objects TO authenticated;
GRANT SELECT ON storage.objects TO authenticated;
GRANT UPDATE ON storage.objects TO authenticated;
GRANT DELETE ON storage.objects TO service_role;
GRANT INSERT ON storage.objects TO service_role;
GRANT REFERENCES ON storage.objects TO service_role;
GRANT SELECT ON storage.objects TO service_role;
GRANT TRIGGER ON storage.objects TO service_role;
GRANT TRUNCATE ON storage.objects TO service_role;
GRANT UPDATE ON storage.objects TO service_role;
