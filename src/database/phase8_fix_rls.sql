-- =====================================================================================
-- SMART DHALAO — COMPLETE RLS FIX FOR DRIVER APPLICATIONS (PHASE 8)
-- =====================================================================================
-- IMPORTANT: Run this entire script in the Supabase SQL Editor.
-- This script safely drops old policies and rebuilds them to match the exact requirements.
-- =====================================================================================

-- 1. Ensure table exists and has RLS enabled
ALTER TABLE public.driver_applications ENABLE ROW LEVEL SECURITY;

-- 2. Drop ALL existing policies to prevent conflicts
DO $$ 
DECLARE r RECORD; 
BEGIN 
  FOR r IN (SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'driver_applications') 
  LOOP 
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.driver_applications', r.policyname); 
  END LOOP; 
END $$;

-- 3. CRITICAL: Grant base table permissions
-- Even with policies, roles MUST have grants. This is usually the missing link.
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT ON public.driver_applications TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.driver_applications TO authenticated;

-- 4. Create Policies

-- POLICY: Anyone (anon) can INSERT a new application
CREATE POLICY "Anon can insert application" 
ON public.driver_applications 
FOR INSERT 
TO anon, authenticated
WITH CHECK (true);

-- POLICY: Officers can SELECT all applications
CREATE POLICY "Officers can select all applications" 
ON public.driver_applications 
FOR SELECT 
TO authenticated 
USING (
  -- Check if the JWT role metadata is 'officer'
  (auth.jwt() -> 'user_metadata' ->> 'role') = 'officer'
);

-- POLICY: Officers can UPDATE applications (Approve/Reject)
CREATE POLICY "Officers can update applications" 
ON public.driver_applications 
FOR UPDATE 
TO authenticated 
USING (
  (auth.jwt() -> 'user_metadata' ->> 'role') = 'officer'
)
WITH CHECK (
  (auth.jwt() -> 'user_metadata' ->> 'role') = 'officer'
);

-- POLICY: Officers can DELETE applications
CREATE POLICY "Officers can delete applications" 
ON public.driver_applications 
FOR DELETE 
TO authenticated 
USING (
  (auth.jwt() -> 'user_metadata' ->> 'role') = 'officer'
);

-- 5. Fix Storage Buckets for document uploads
-- Create the bucket if it doesn't exist
INSERT INTO storage.buckets (id, name, public)
VALUES ('driver-documents', 'driver-documents', true)
ON CONFLICT (id) DO UPDATE SET public = true;

-- Drop existing storage policies
DROP POLICY IF EXISTS "Public can upload driver documents" ON storage.objects;
DROP POLICY IF EXISTS "Officers can read driver documents" ON storage.objects;

-- Storage Policy: Anyone can upload
CREATE POLICY "Public can upload driver documents"
ON storage.objects FOR INSERT
TO anon, authenticated
WITH CHECK (bucket_id = 'driver-documents');

-- Storage Policy: Anyone can read (so officers can view them in dashboard)
CREATE POLICY "Officers can read driver documents"
ON storage.objects FOR SELECT
TO anon, authenticated
USING (bucket_id = 'driver-documents');

-- =====================================================================================
-- END OF MIGRATION
-- =====================================================================================
