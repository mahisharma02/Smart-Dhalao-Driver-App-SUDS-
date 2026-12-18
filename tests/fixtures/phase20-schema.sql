create role anon; create role authenticated; create role service_role; create schema auth; create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create table assignments (id uuid default gen_random_uuid() not null,dhalao_id uuid,driver_id uuid,status text default 'pending'::text,assigned_at timestamp with time zone default now(),accepted_at timestamp with time zone,completed_at timestamp with time zone,distance_km numeric);
create table collection_proofs (id uuid default gen_random_uuid() not null,assignment_id uuid,driver_id uuid,dhalao_id uuid,photo_url text not null,latitude double precision,longitude double precision,distance_from_dhalao double precision,verification_status text default 'uploaded'::text,remarks text,uploaded_at timestamp with time zone default now(),created_at timestamp with time zone default now());
create table dhalao_history (id uuid default gen_random_uuid() not null,dhalao_id uuid,fill_level integer,recorded_at timestamp with time zone default now());
create table dhalaos (id uuid default gen_random_uuid() not null,dhalao_name text not null,address text,latitude double precision not null,longitude double precision not null,fill_level integer default 0,status text default 'normal'::text,last_emptied timestamp with time zone,created_at timestamp with time zone default now(),last_collected_at timestamp with time zone);
create table driver_locations (id uuid default gen_random_uuid() not null,driver_id uuid,latitude double precision,longitude double precision,recorded_at timestamp with time zone default now());
create table drivers (id uuid default gen_random_uuid() not null,name text not null,email text not null,phone text,latitude double precision default 0,longitude double precision default 0,status text default 'available'::text,completed_jobs integer default 0,acceptance_rate numeric default 100,created_at timestamp with time zone default now(),auth_user_id uuid,monthly_completed_jobs integer default 0,lifetime_completed_jobs integer default 0,monthly_bonus integer default 0,base_salary integer default 10000,total_salary integer default 10000,current_badge text default 'Bronze Driver'::text,performance_rating double precision default 5.0,average_response_time integer default 0,average_trip_distance double precision default 0.0,last_bonus_update timestamp with time zone default now(),is_available boolean default true,current_assignment_id uuid,availability_mode text default 'available'::text not null);
create table notifications (id uuid default gen_random_uuid() not null,driver_id uuid,dhalao_id uuid,message text,status text default 'pending'::text,expires_at timestamp with time zone,created_at timestamp with time zone default now(),assignment_id uuid,title text default 'New Assignment'::text,is_read boolean default false);
create table assignment_queues (id uuid default gen_random_uuid() not null,assignment_id uuid,driver_id uuid,distance_km numeric not null,queue_order integer not null,status text default 'pending'::text,created_at timestamp with time zone default now());
create table automation_logs (id uuid default gen_random_uuid() not null,dhalao_name text,fill_level integer,driver_id uuid,distance_km double precision,assignment_id uuid,notification_id uuid,status text,created_at timestamp with time zone default now());
create table driver_availability_logs (id uuid default gen_random_uuid() not null,driver_id uuid not null,previous_mode text not null,new_mode text not null,changed_at timestamp with time zone default now() not null);
alter table assignment_queues add constraint assignment_queues_assignment_id_driver_id_key UNIQUE (assignment_id, driver_id);
alter table assignment_queues add constraint assignment_queues_pkey PRIMARY KEY (id);
alter table assignment_queues add constraint assignment_queues_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'notified'::text, 'rejected'::text, 'expired'::text, 'skipped'::text])));
alter table assignments add constraint assignment_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text, 'arrived'::text, 'in_progress'::text, 'completed'::text, 'rejected'::text, 'expired'::text])));
alter table assignments add constraint assignments_pkey PRIMARY KEY (id);
alter table collection_proofs add constraint collection_proofs_pkey PRIMARY KEY (id);
alter table dhalaos add constraint dhalaos_pkey PRIMARY KEY (id);
alter table drivers add constraint drivers_auth_user_id_key UNIQUE (auth_user_id);
alter table drivers add constraint drivers_availability_mode_check CHECK ((availability_mode = ANY (ARRAY['available'::text, 'busy'::text, 'offline'::text])));
alter table drivers add constraint drivers_email_key UNIQUE (email);
alter table drivers add constraint drivers_pkey PRIMARY KEY (id);
alter table notifications add constraint notification_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text, 'rejected'::text, 'expired'::text])));
alter table notifications add constraint notifications_pkey PRIMARY KEY (id);
alter table assignment_queues add constraint assignment_queues_assignment_id_fkey FOREIGN KEY (assignment_id) REFERENCES assignments(id) ON DELETE CASCADE;
alter table assignment_queues add constraint assignment_queues_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES drivers(id) ON DELETE CASCADE;
alter table assignments add constraint assignments_dhalao_id_fkey FOREIGN KEY (dhalao_id) REFERENCES dhalaos(id) ON DELETE CASCADE;
alter table assignments add constraint assignments_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES drivers(id) ON DELETE CASCADE;
alter table collection_proofs add constraint collection_proofs_assignment_id_fkey FOREIGN KEY (assignment_id) REFERENCES assignments(id) ON DELETE CASCADE;
alter table collection_proofs add constraint collection_proofs_dhalao_id_fkey FOREIGN KEY (dhalao_id) REFERENCES dhalaos(id) ON DELETE CASCADE;
alter table collection_proofs add constraint collection_proofs_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES drivers(id) ON DELETE CASCADE;
alter table notifications add constraint notifications_assignment_id_fkey FOREIGN KEY (assignment_id) REFERENCES assignments(id) ON DELETE CASCADE;
alter table notifications add constraint notifications_dhalao_id_fkey FOREIGN KEY (dhalao_id) REFERENCES dhalaos(id) ON DELETE CASCADE;
alter table notifications add constraint notifications_driver_id_fkey FOREIGN KEY (driver_id) REFERENCES drivers(id) ON DELETE CASCADE;
create function haversine_km(a double precision,b double precision,c double precision,d double precision) returns double precision language sql immutable as $$ select 6371*2*asin(sqrt(least(1,power(sin(radians(c-a)/2),2)+cos(radians(a))*cos(radians(c))*power(sin(radians(d-b)/2),2)))) $$;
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
create trigger assignment_status_trigger AFTER UPDATE on assignments for each row EXECUTE FUNCTION trigger_assignment_status_change();
create trigger auto_restore_driver_trigger AFTER UPDATE on assignments for each row EXECUTE FUNCTION auto_restore_driver_on_assignment_change();
create trigger trg_block_offline_assignment BEFORE INSERT OR UPDATE on assignments for each row EXECUTE FUNCTION trg_fn_block_offline_assignment();
create trigger trg_restore_driver_on_completion AFTER UPDATE on assignments for each row EXECUTE FUNCTION trg_fn_restore_driver_on_completion();
create trigger trg_auto_assign AFTER UPDATE on dhalaos for each row EXECUTE FUNCTION trg_fn_auto_assign();
create trigger trg_driver_available AFTER UPDATE on drivers for each row EXECUTE FUNCTION trg_fn_driver_available();
create trigger trg_log_availability_change AFTER UPDATE on drivers for each row EXECUTE FUNCTION trg_fn_log_availability_change();

