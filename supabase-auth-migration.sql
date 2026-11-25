-- HireDesk Auth Migration
-- Run this in your Supabase SQL Editor AFTER the initial schema

-- ============================================
-- 1. Create profiles table (extends auth.users)
-- ============================================
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  role TEXT NOT NULL DEFAULT 'hiring_manager' CHECK (role IN ('hiring_manager', 'people_ops_admin')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index for role-based queries
CREATE INDEX IF NOT EXISTS idx_profiles_role ON profiles(role);

-- ============================================
-- 2. Add user_id to job_requisitions
-- ============================================
ALTER TABLE job_requisitions
ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id);

-- Index for user's requisitions
CREATE INDEX IF NOT EXISTS idx_job_requisitions_user ON job_requisitions(user_id);

-- ============================================
-- 3. Enable RLS on profiles
-- ============================================
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

-- Users can read their own profile
CREATE POLICY "Users can read own profile" ON profiles
  FOR SELECT USING (auth.uid() = id);

-- Users can update their own profile
CREATE POLICY "Users can update own profile" ON profiles
  FOR UPDATE USING (auth.uid() = id);

-- ============================================
-- 4. Update RLS policies for job_requisitions
-- ============================================
-- Drop old permissive policies if they exist
DROP POLICY IF EXISTS "Allow all for MVP" ON job_requisitions;

-- Hiring Managers can see their own requisitions
CREATE POLICY "HM can view own requisitions" ON job_requisitions
  FOR SELECT USING (
    user_id = auth.uid()
    OR
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'people_ops_admin')
  );

-- Hiring Managers can create requisitions (assigned to them)
CREATE POLICY "Users can create requisitions" ON job_requisitions
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- Only owner or admin can update
CREATE POLICY "Owner or admin can update requisitions" ON job_requisitions
  FOR UPDATE USING (
    user_id = auth.uid()
    OR
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'people_ops_admin')
  );

-- Only owner or admin can delete
CREATE POLICY "Owner or admin can delete requisitions" ON job_requisitions
  FOR DELETE USING (
    user_id = auth.uid()
    OR
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'people_ops_admin')
  );

-- Enable RLS
ALTER TABLE job_requisitions ENABLE ROW LEVEL SECURITY;

-- ============================================
-- 5. Update RLS policies for form_schemas
-- ============================================
-- Drop old policies
DROP POLICY IF EXISTS "Public can read published forms" ON form_schemas;

-- Public can still read published forms (for applicants)
CREATE POLICY "Public can read published forms" ON form_schemas
  FOR SELECT USING (is_published = true);

-- Owner or admin can read all their forms (including unpublished)
CREATE POLICY "Owner or admin can read own forms" ON form_schemas
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM job_requisitions jr
      WHERE jr.id = form_schemas.requisition_id
      AND (jr.user_id = auth.uid() OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'people_ops_admin'))
    )
  );

-- Owner or admin can update forms
CREATE POLICY "Owner or admin can update forms" ON form_schemas
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM job_requisitions jr
      WHERE jr.id = form_schemas.requisition_id
      AND (jr.user_id = auth.uid() OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'people_ops_admin'))
    )
  );

-- Owner or admin can insert forms
CREATE POLICY "Owner or admin can insert forms" ON form_schemas
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM job_requisitions jr
      WHERE jr.id = requisition_id
      AND (jr.user_id = auth.uid() OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'people_ops_admin'))
    )
  );

-- ============================================
-- 6. Update RLS policies for applications
-- ============================================
-- Public can still insert applications
DROP POLICY IF EXISTS "Public can insert applications" ON applications;
CREATE POLICY "Public can insert applications" ON applications
  FOR INSERT WITH CHECK (true);

-- Owner or admin can view applications for their forms
CREATE POLICY "Owner or admin can view applications" ON applications
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM form_schemas fs
      JOIN job_requisitions jr ON jr.id = fs.requisition_id
      WHERE fs.id = applications.form_schema_id
      AND (jr.user_id = auth.uid() OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'people_ops_admin'))
    )
  );

-- ============================================
-- 7. Function to auto-create profile on signup
-- ============================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', ''),
    COALESCE(NEW.raw_user_meta_data->>'role', 'hiring_manager')
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger to call function on user creation
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================
-- 8. Helper function to get user role
-- ============================================
CREATE OR REPLACE FUNCTION public.get_user_role(user_id UUID)
RETURNS TEXT AS $$
  SELECT role FROM profiles WHERE id = user_id;
$$ LANGUAGE SQL SECURITY DEFINER;
