-- phase11_preserve_rejected_history.sql
-- Fixes the issue where rejected assignments disappear from driver history because the backend reassigns the same row to the next driver.

CREATE OR REPLACE FUNCTION assignNextNearestDriver(p_assignment_id UUID)
RETURNS VOID 
SECURITY DEFINER
AS $$
DECLARE
  v_assignment  assignments%ROWTYPE;
  v_dhalao      dhalaos%ROWTYPE;
  v_next_queue  assignment_queues%ROWTYPE;
  v_new_assignment_id UUID;
BEGIN
  INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, 'assignNextNearestDriver() called');

  -- Fetch assignment
  SELECT * INTO v_assignment FROM assignments WHERE id = p_assignment_id;
  IF NOT FOUND THEN
    INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, 'Error: Assignment not found');
    RETURN;
  END IF;

  -- Stop if assignment is already finalized (only pending, rejected, expired should proceed)
  IF v_assignment.status IN ('completed', 'accepted', 'arrived') THEN
    INSERT INTO automation_logs (assignment_id, status) VALUES (p_assignment_id, 'STOP: Assignment is ' || v_assignment.status || ', no reassignment needed');
    RETURN;
  END IF;

  SELECT * INTO v_dhalao FROM dhalaos WHERE id = v_assignment.dhalao_id;

  -- Mark the currently-notified driver as rejected/expired in the queue 
  UPDATE assignment_queues 
  SET status = CASE 
      WHEN v_assignment.status = 'expired' THEN 'expired'
      ELSE 'rejected' 
    END
  WHERE assignment_id = p_assignment_id AND status = 'notified';

  -- Fetch next available driver from queue
  SELECT * INTO v_next_queue 
  FROM assignment_queues 
  WHERE assignment_id = p_assignment_id AND status = 'pending'
  ORDER BY queue_order ASC 
  LIMIT 1;

  -- No more drivers in queue
  IF v_next_queue.id IS NULL THEN
    UPDATE assignments SET status = 'expired' WHERE id = p_assignment_id;
    UPDATE dhalaos SET status = 'waiting_for_driver' WHERE id = v_assignment.dhalao_id;
    INSERT INTO automation_logs (dhalao_name, fill_level, status)
    VALUES (v_dhalao.dhalao_name, v_dhalao.fill_level, 'All drivers exhausted. No driver available.');
    RETURN;
  END IF;
  
  UPDATE assignment_queues SET status = 'notified' WHERE id = v_next_queue.id;

  -- If this is the very first assignment (no driver assigned yet), update it directly.
  IF v_assignment.driver_id IS NULL THEN
    UPDATE assignments 
    SET driver_id = v_next_queue.driver_id, 
        status = 'pending', 
        assigned_at = NOW(), 
        distance_km = v_next_queue.distance_km
    WHERE id = p_assignment_id;

    v_new_assignment_id := p_assignment_id;
  ELSE
    -- If a driver already had it (and rejected/expired it), create a NEW assignment row.
    -- This preserves the history of the rejected assignment for the previous driver.
    INSERT INTO assignments (dhalao_id, driver_id, status, assigned_at, distance_km)
    VALUES (v_assignment.dhalao_id, v_next_queue.driver_id, 'pending', NOW(), v_next_queue.distance_km)
    RETURNING id INTO v_new_assignment_id;

    -- Move the remaining queue (including the currently 'notified' one) to the new assignment
    UPDATE assignment_queues 
    SET assignment_id = v_new_assignment_id
    WHERE assignment_id = p_assignment_id AND status IN ('pending', 'notified');
    
    INSERT INTO automation_logs (assignment_id, status) 
    VALUES (p_assignment_id, 'Chain advanced: moved remaining queue to new assignment ' || v_new_assignment_id);
  END IF;

  -- Create new notification for next driver
  INSERT INTO notifications (driver_id, assignment_id, dhalao_id, title, message)
  VALUES (
    v_next_queue.driver_id,
    v_new_assignment_id,
    v_assignment.dhalao_id,
    'New Dhalao Collection Assignment',
    'Dhalao ' || v_dhalao.dhalao_name || ' requires collection. Distance: ' || v_next_queue.distance_km || 'km'
  );

END;
$$ LANGUAGE plpgsql;
