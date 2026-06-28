-- ============================================================
-- Smart Dhalao Driver App — Phase 2.5 Database Migration
-- Run this ENTIRE script in Supabase SQL Editor (once)
-- ============================================================

-- ──────────────────────────────────────────────────────────────
-- 1. STORAGE BUCKET CREATION
-- ──────────────────────────────────────────────────────────────
-- Note: 'storage.buckets' and 'storage.objects' are Supabase schemas.
-- This attempts to insert the bucket. If it fails due to permissions,
-- you may need to create the 'collection-proofs' bucket manually in the UI.

INSERT INTO storage.buckets (id, name, public)
VALUES ('collection-proofs', 'collection-proofs', true)
ON CONFLICT (id) DO UPDATE SET public = true;

-- ──────────────────────────────────────────────────────────────
-- 2. CREATE collection_proofs TABLE
-- ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS collection_proofs (
  id                    UUID         DEFAULT gen_random_uuid() PRIMARY KEY,
  assignment_id         UUID         REFERENCES assignments(id) ON DELETE CASCADE,
  driver_id             UUID         REFERENCES drivers(id)     ON DELETE CASCADE,
  dhalao_id             UUID         REFERENCES dhalaos(id)     ON DELETE CASCADE,
  photo_url             TEXT         NOT NULL,
  latitude              DOUBLE PRECISION,
  longitude             DOUBLE PRECISION,
  distance_from_dhalao  DOUBLE PRECISION,
  verification_status   TEXT         DEFAULT 'uploaded', -- 'uploaded', 'verified', 'rejected'
  remarks               TEXT,
  uploaded_at           TIMESTAMPTZ  DEFAULT NOW(),
  created_at            TIMESTAMPTZ  DEFAULT NOW()
);

-- Enable RLS and Realtime
ALTER TABLE collection_proofs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "auth_all" ON collection_proofs;
CREATE POLICY "auth_all" ON collection_proofs FOR ALL TO authenticated USING (true) WITH CHECK (true);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'collection_proofs'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE collection_proofs;
  END IF;
END;
$$ LANGUAGE plpgsql;

-- ──────────────────────────────────────────────────────────────
-- 3. STORAGE POLICIES
-- ──────────────────────────────────────────────────────────────
-- Allow authenticated drivers to upload files
DROP POLICY IF EXISTS "Allow authenticated uploads" ON storage.objects;
CREATE POLICY "Allow authenticated uploads"
ON storage.objects FOR INSERT TO authenticated WITH CHECK ( bucket_id = 'collection-proofs' );

-- Allow anyone to read the images
DROP POLICY IF EXISTS "Allow public reads" ON storage.objects;
CREATE POLICY "Allow public reads"
ON storage.objects FOR SELECT USING ( bucket_id = 'collection-proofs' );

-- ──────────────────────────────────────────────────────────────
-- 4. MODIFY AUTO-COMPLETE TRIGGER TO REQUIRE PROOF
-- ──────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION trg_fn_auto_complete()
RETURNS TRIGGER AS $$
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
$$ LANGUAGE plpgsql;
