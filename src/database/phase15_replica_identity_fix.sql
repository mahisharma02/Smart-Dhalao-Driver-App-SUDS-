-- phase15_replica_identity_fix.sql
-- Fixes Supabase Realtime UPDATE payloads being empty for the assignments table.
-- Without this, when an assignment is UPDATED (e.g., initial driver assignment),
-- the realtime payload only contains { id: '...' } without the status column,
-- causing the frontend popup to instantly dismiss itself.

ALTER TABLE assignments REPLICA IDENTITY FULL;
