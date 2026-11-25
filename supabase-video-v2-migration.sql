-- Video Collection V2 Migration
-- Run this in Supabase SQL Editor

-- ============================================
-- 1. Add video & pipeline columns to applications
-- ============================================
ALTER TABLE applications
  ADD COLUMN IF NOT EXISTS video_token TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS video_request_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS video_url TEXT,
  ADD COLUMN IF NOT EXISTS video_analysis JSONB,
  ADD COLUMN IF NOT EXISTS video_score INTEGER CHECK (video_score >= 0 AND video_score <= 100),
  ADD COLUMN IF NOT EXISTS sheets_sync_status TEXT DEFAULT 'pending' CHECK (sheets_sync_status IN ('pending', 'synced', 'failed')),
  ADD COLUMN IF NOT EXISTS sheets_row_id INTEGER,
  ADD COLUMN IF NOT EXISTS application_status TEXT DEFAULT 'pending_review' CHECK (application_status IN ('pending_review', 'video_requested', 'video_submitted', 'rejected', 'interview_scheduled', 'hired'));

-- Index for token lookups
CREATE INDEX IF NOT EXISTS idx_applications_video_token ON applications (video_token) WHERE video_token IS NOT NULL;

-- ============================================
-- 2. Add sheets_spreadsheet_id to form_schemas
-- ============================================
ALTER TABLE form_schemas
  ADD COLUMN IF NOT EXISTS sheets_spreadsheet_id TEXT;

-- ============================================
-- 3. Create scheduled_jobs table
-- ============================================
CREATE TABLE IF NOT EXISTS scheduled_jobs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  job_type TEXT NOT NULL,
  application_id UUID NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  scheduled_at TIMESTAMPTZ NOT NULL,
  executed_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'failed')),
  error_message TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Partial index for efficient pending job queries
CREATE INDEX IF NOT EXISTS idx_scheduled_jobs_pending
  ON scheduled_jobs (scheduled_at)
  WHERE status = 'pending';

-- Index for application lookups
CREATE INDEX IF NOT EXISTS idx_scheduled_jobs_application
  ON scheduled_jobs (application_id);

-- ============================================
-- 4. Create application-videos storage bucket
-- ============================================
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('application-videos', 'application-videos', false, 52428800) -- 50MB limit
ON CONFLICT (id) DO NOTHING;

-- Storage policy: allow uploads via service role only (handled by API)
CREATE POLICY "Service role can manage videos"
  ON storage.objects FOR ALL
  USING (bucket_id = 'application-videos')
  WITH CHECK (bucket_id = 'application-videos');
