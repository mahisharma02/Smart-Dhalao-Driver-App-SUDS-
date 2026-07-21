CREATE OR REPLACE FUNCTION public.create_assignment_for_dhalao(p_dhalao_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_dhalao      dhalaos%ROWTYPE;
  v_assign_id   UUID;
  v_count       INT := 0;
  v_total_drivers INT := 0;
  v_status_filtered INT := 0;
  v_location_filtered INT := 0;
BEGIN
  SELECT * INTO v_dhalao FROM dhalaos WHERE id = p_dhalao_id;

  -- DEBUG: Total drivers found
  SELECT count(*) INTO v_total_drivers FROM drivers;
  INSERT INTO automation_logs (dhalao_name, status) VALUES (v_dhalao.dhalao_name, 'Drivers found: ' || v_total_drivers);

  -- DEBUG: Drivers after status filter
  SELECT count(*) INTO v_status_filtered FROM drivers WHERE status = 'available';
  INSERT INTO automation_logs (dhalao_name, status) VALUES (v_dhalao.dhalao_name, 'Drivers after status filter: ' || v_status_filtered);

  -- Hard guard: If there is an ACTIVE assignment (even rejected/pending chain), 
  -- just call assignNextNearestDriver on that assignment instead.
  SELECT id INTO v_assign_id FROM assignments
  WHERE dhalao_id = p_dhalao_id 
    AND status NOT IN ('completed')
  ORDER BY assigned_at DESC
  LIMIT 1;

  IF v_assign_id IS NOT NULL THEN
    INSERT INTO automation_logs (assignment_id, status)
    VALUES (v_assign_id, 'create_assignment_for_dhalao: chain exists, calling assignNextNearestDriver');
    PERFORM assignNextNearestDriver(v_assign_id);
    RETURN;
  END IF;

  INSERT INTO automation_logs (dhalao_name, fill_level, status)
  VALUES (v_dhalao.dhalao_name, v_dhalao.fill_level, 'Assignment Created (fresh)');

  INSERT INTO assignments (dhalao_id, status, assigned_at)
  VALUES (p_dhalao_id, 'pending', NOW())
  RETURNING id INTO v_assign_id;

  -- Create temporary table to hold debug data
  CREATE TEMP TABLE temp_driver_dists ON COMMIT DROP AS
  SELECT 
    d.id AS driver_id, 
    ROUND(haversine_km(
      COALESCE((SELECT latitude FROM driver_locations WHERE driver_id = d.id LIMIT 1), d.latitude),
      COALESCE((SELECT longitude FROM driver_locations WHERE driver_id = d.id LIMIT 1), d.longitude),
      v_dhalao.latitude, v_dhalao.longitude
    )::NUMERIC, 3) AS dist
  FROM drivers d
  WHERE d.status = 'available'
    AND COALESCE((SELECT latitude FROM driver_locations WHERE driver_id = d.id LIMIT 1), d.latitude) IS NOT NULL
    AND COALESCE((SELECT longitude FROM driver_locations WHERE driver_id = d.id LIMIT 1), d.longitude) IS NOT NULL;

  -- DEBUG: Drivers after location filter
  SELECT count(*) INTO v_location_filtered FROM temp_driver_dists;
  INSERT INTO automation_logs (dhalao_name, assignment_id, status) 
  VALUES (v_dhalao.dhalao_name, v_assign_id, 'Drivers after location filter: ' || v_location_filtered);

  -- DEBUG: Drivers after distance calculation (same as location since distance works if lat/long are not null)
  INSERT INTO automation_logs (dhalao_name, assignment_id, status) 
  VALUES (v_dhalao.dhalao_name, v_assign_id, 'Drivers after distance calculation: ' || v_location_filtered);

  -- Build fresh queue
  INSERT INTO assignment_queues (assignment_id, driver_id, distance_km, queue_order)
  SELECT 
    v_assign_id, 
    driver_id, 
    dist,
    ROW_NUMBER() OVER (ORDER BY dist ASC) AS q_order
  FROM temp_driver_dists;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  
  INSERT INTO automation_logs (dhalao_name, assignment_id, status)
  VALUES (v_dhalao.dhalao_name, v_assign_id, 'Queue Built: ' || v_count || ' drivers');

  PERFORM assignNextNearestDriver(v_assign_id);
END;
$function$;
