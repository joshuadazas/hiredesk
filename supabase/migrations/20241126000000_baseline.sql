-- HireDesk baseline schema (idempotent end state of legacy root SQL migrations)
-- Intentionally omits: public INSERT on applications, broad storage policy on application-videos

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================
-- Tables
-- ============================================

CREATE TABLE IF NOT EXISTS job_requisitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  title TEXT NOT NULL,
  department TEXT NOT NULL,
  hiring_manager TEXT NOT NULL,
  jd_text TEXT,
  jd_file_url TEXT,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'form_generated', 'published', 'closed')),
  user_id UUID REFERENCES auth.users(id),
  salary_min INTEGER NOT NULL,
  salary_max INTEGER NOT NULL,
  booking_link TEXT,
  CONSTRAINT salary_range_valid CHECK (salary_min <= salary_max)
);

CREATE TABLE IF NOT EXISTS form_schemas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  requisition_id UUID REFERENCES job_requisitions(id) ON DELETE CASCADE,
  job_title TEXT NOT NULL,
  department TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  schema JSONB NOT NULL,
  is_published BOOLEAN DEFAULT FALSE,
  sheets_spreadsheet_id TEXT
);

CREATE TABLE IF NOT EXISTS applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  form_schema_id UUID REFERENCES form_schemas(id) ON DELETE CASCADE,
  applicant_email TEXT NOT NULL,
  applicant_name TEXT NOT NULL,
  responses JSONB NOT NULL,
  ai_score INTEGER CHECK (ai_score >= 0 AND ai_score <= 100),
  ai_reasoning JSONB,
  ai_match_tier TEXT CHECK (ai_match_tier IN ('Top Match', 'Good Fit', 'Average', 'Low Fit')),
  ranking_status TEXT DEFAULT 'pending'
    CHECK (ranking_status IN ('pending', 'processing', 'completed', 'failed')),
  video_token TEXT UNIQUE,
  video_request_sent_at TIMESTAMPTZ,
  video_url TEXT,
  video_analysis JSONB,
  video_score INTEGER CHECK (video_score >= 0 AND video_score <= 100),
  sheets_sync_status TEXT DEFAULT 'pending'
    CHECK (sheets_sync_status IN ('pending', 'synced', 'failed')),
  sheets_row_id INTEGER,
  application_status TEXT DEFAULT 'application_received'
    CHECK (application_status IN (
      'application_received',
      'video_requested',
      'video_submitted',
      'hm_interview',
      'business_case',
      'chro_interview',
      'rejected',
      'hired'
    ))
);

CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  role TEXT NOT NULL DEFAULT 'hiring_manager'
    CHECK (role IN ('hiring_manager', 'people_ops_admin')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS scheduled_jobs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  job_type TEXT NOT NULL,
  application_id UUID NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  scheduled_at TIMESTAMPTZ NOT NULL,
  executed_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'running', 'completed', 'failed')),
  error_message TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================
-- Indexes
-- ============================================

CREATE INDEX IF NOT EXISTS idx_form_schemas_slug ON form_schemas(slug);
CREATE INDEX IF NOT EXISTS idx_form_schemas_requisition ON form_schemas(requisition_id);
CREATE INDEX IF NOT EXISTS idx_applications_form ON applications(form_schema_id);
CREATE INDEX IF NOT EXISTS idx_applications_email ON applications(applicant_email);
CREATE INDEX IF NOT EXISTS idx_profiles_role ON profiles(role);
CREATE INDEX IF NOT EXISTS idx_job_requisitions_user ON job_requisitions(user_id);
CREATE INDEX IF NOT EXISTS idx_job_requisitions_salary ON job_requisitions(salary_min, salary_max);
CREATE INDEX IF NOT EXISTS idx_applications_ai_score
  ON applications(ai_score DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_applications_ranking_status
  ON applications(ranking_status);
CREATE INDEX IF NOT EXISTS idx_applications_status_score
  ON applications(ranking_status, ai_score DESC NULLS LAST)
  WHERE ranking_status = 'completed';
CREATE INDEX IF NOT EXISTS idx_applications_video_token
  ON applications(video_token) WHERE video_token IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_scheduled_jobs_pending
  ON scheduled_jobs(scheduled_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_scheduled_jobs_application
  ON scheduled_jobs(application_id);

-- ============================================
-- Comments (tier thresholds match SCORING_CONFIG_V2)
-- ============================================

COMMENT ON COLUMN applications.ai_score IS
  'AI-calculated match score (0-100), deterministically computed from requirement assessments';
COMMENT ON COLUMN applications.ai_reasoning IS
  'Full checklist of requirement assessments with evidence (CandidateRankingResult)';
COMMENT ON COLUMN applications.ai_match_tier IS
  'Human-readable tier derived from score: Top Match (≥70), Good Fit (≥60), Average (≥45), Low Fit (<45)';
COMMENT ON COLUMN applications.ranking_status IS
  'Status of AI ranking process: pending, processing, completed, failed';

-- ============================================
-- Row level security
-- ============================================

ALTER TABLE form_schemas ENABLE ROW LEVEL SECURITY;
ALTER TABLE applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_requisitions ENABLE ROW LEVEL SECURITY;

-- form_schemas
DROP POLICY IF EXISTS "Public can read published forms" ON form_schemas;
CREATE POLICY "Public can read published forms" ON form_schemas
  FOR SELECT USING (is_published = true);

DROP POLICY IF EXISTS "Owner or admin can read own forms" ON form_schemas;
CREATE POLICY "Owner or admin can read own forms" ON form_schemas
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM job_requisitions jr
      WHERE jr.id = form_schemas.requisition_id
      AND (
        jr.user_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'people_ops_admin'
        )
      )
    )
  );

DROP POLICY IF EXISTS "Owner or admin can update forms" ON form_schemas;
CREATE POLICY "Owner or admin can update forms" ON form_schemas
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM job_requisitions jr
      WHERE jr.id = form_schemas.requisition_id
      AND (
        jr.user_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'people_ops_admin'
        )
      )
    )
  );

DROP POLICY IF EXISTS "Owner or admin can insert forms" ON form_schemas;
CREATE POLICY "Owner or admin can insert forms" ON form_schemas
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM job_requisitions jr
      WHERE jr.id = requisition_id
      AND (
        jr.user_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'people_ops_admin'
        )
      )
    )
  );

-- applications (no public INSERT — added in security hardening migration)
DROP POLICY IF EXISTS "Public can insert applications" ON applications;

DROP POLICY IF EXISTS "Owner or admin can view applications" ON applications;
CREATE POLICY "Owner or admin can view applications" ON applications
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM form_schemas fs
      JOIN job_requisitions jr ON jr.id = fs.requisition_id
      WHERE fs.id = applications.form_schema_id
      AND (
        jr.user_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'people_ops_admin'
        )
      )
    )
  );

-- profiles
DROP POLICY IF EXISTS "Users can read own profile" ON profiles;
CREATE POLICY "Users can read own profile" ON profiles
  FOR SELECT USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update own profile" ON profiles;
CREATE POLICY "Users can update own profile" ON profiles
  FOR UPDATE USING (auth.uid() = id);

-- job_requisitions
DROP POLICY IF EXISTS "Allow all for MVP" ON job_requisitions;
DROP POLICY IF EXISTS "HM can view own requisitions" ON job_requisitions;
CREATE POLICY "HM can view own requisitions" ON job_requisitions
  FOR SELECT USING (
    user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'people_ops_admin')
  );

DROP POLICY IF EXISTS "Users can create requisitions" ON job_requisitions;
CREATE POLICY "Users can create requisitions" ON job_requisitions
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Owner or admin can update requisitions" ON job_requisitions;
CREATE POLICY "Owner or admin can update requisitions" ON job_requisitions
  FOR UPDATE USING (
    user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'people_ops_admin')
  );

DROP POLICY IF EXISTS "Owner or admin can delete requisitions" ON job_requisitions;
CREATE POLICY "Owner or admin can delete requisitions" ON job_requisitions
  FOR DELETE USING (
    user_id = auth.uid()
    OR EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'people_ops_admin')
  );

-- ============================================
-- Auth trigger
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

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE OR REPLACE FUNCTION public.get_user_role(user_id UUID)
RETURNS TEXT AS $$
  SELECT role FROM profiles WHERE id = user_id;
$$ LANGUAGE SQL SECURITY DEFINER;

-- ============================================
-- Storage bucket (no broad manage policy)
-- ============================================

INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('application-videos', 'application-videos', false, 52428800)
ON CONFLICT (id) DO NOTHING;