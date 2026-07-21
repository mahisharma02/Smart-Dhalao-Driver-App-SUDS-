BEGIN;
ALTER TABLE assignments DISABLE TRIGGER USER;
ALTER TABLE notifications DISABLE TRIGGER USER;

-- 1. Mark stuck assignments as completed
UPDATE assignments 
SET status = 'completed'
WHERE status NOT IN ('completed', 'expired', 'rejected');

-- 2. Clear assignment queues
UPDATE assignment_queues 
SET status = 'expired' 
WHERE status IN ('pending', 'notified');

-- 3. Clear active notifications
UPDATE notifications 
SET status = 'expired' 
WHERE status = 'pending';

-- 4. Reset Drivers
UPDATE drivers 
SET status = 'available';

-- 5. Reset Dhalaos
UPDATE dhalaos 
SET fill_level = 0, status = 'available', last_emptied = NOW();

ALTER TABLE assignments ENABLE TRIGGER USER;
ALTER TABLE notifications ENABLE TRIGGER USER;
COMMIT;
