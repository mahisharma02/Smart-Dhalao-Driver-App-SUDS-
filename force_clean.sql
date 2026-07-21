BEGIN;

ALTER TABLE assignments DISABLE TRIGGER USER;
ALTER TABLE assignment_queues DISABLE TRIGGER USER;
ALTER TABLE notifications DISABLE TRIGGER USER;
ALTER TABLE drivers DISABLE TRIGGER USER;
ALTER TABLE dhalaos DISABLE TRIGGER USER;

-- Fix schema issues preventing automation from working
ALTER TABLE drivers DROP CONSTRAINT IF EXISTS driver_status_check;

-- Drop duplicate trigger causing race conditions
DROP TRIGGER IF EXISTS dhalao_automation_trigger ON dhalaos;

-- Mark ALL assignments as completed to prevent them from being picked up as active chains
UPDATE assignments SET status = 'completed';

-- Reset everything else
UPDATE assignment_queues SET status = 'expired';
UPDATE notifications SET status = 'expired';
UPDATE drivers SET status = 'available';
UPDATE dhalaos SET fill_level = 0, status = 'available', last_emptied = NOW();

ALTER TABLE assignments ENABLE TRIGGER USER;
ALTER TABLE assignment_queues ENABLE TRIGGER USER;
ALTER TABLE notifications ENABLE TRIGGER USER;
ALTER TABLE drivers ENABLE TRIGGER USER;
ALTER TABLE dhalaos ENABLE TRIGGER USER;

COMMIT;
