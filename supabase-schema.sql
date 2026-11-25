-- HireDesk MVP Database Schema
-- Run this in your Supabase SQL Editor

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Job Requisitions table
CREATE TABLE job_requisitions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  title TEXT NOT NULL,
  department TEXT NOT NULL,
  hiring_manager TEXT NOT NULL,
  jd_text TEXT,
  jd_file_url TEXT,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'form_generated', 'published', 'closed'))
);

-- Form Schemas table
CREATE TABLE form_schemas (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  requisition_id UUID REFERENCES job_requisitions(id) ON DELETE CASCADE,
  job_title TEXT NOT NULL,
  department TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  schema JSONB NOT NULL,
  is_published BOOLEAN DEFAULT FALSE
);

-- Applications table
CREATE TABLE applications (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  form_schema_id UUID REFERENCES form_schemas(id) ON DELETE CASCADE,
  applicant_email TEXT NOT NULL,
  applicant_name TEXT NOT NULL,
  responses JSONB NOT NULL
);

-- Indexes for performance
CREATE INDEX idx_form_schemas_slug ON form_schemas(slug);
CREATE INDEX idx_form_schemas_requisition ON form_schemas(requisition_id);
CREATE INDEX idx_applications_form ON applications(form_schema_id);
CREATE INDEX idx_applications_email ON applications(applicant_email);

-- Row Level Security (disabled for MVP - no auth)
-- Enable these when you add authentication:

-- ALTER TABLE job_requisitions ENABLE ROW LEVEL SECURITY;
-- ALTER TABLE form_schemas ENABLE ROW LEVEL SECURITY;
-- ALTER TABLE applications ENABLE ROW LEVEL SECURITY;

-- For MVP: Allow all operations (no auth)
-- Public can read published forms
CREATE POLICY "Public can read published forms" ON form_schemas
  FOR SELECT USING (is_published = true);

-- Public can insert applications
CREATE POLICY "Public can insert applications" ON applications
  FOR INSERT WITH CHECK (true);

-- Enable RLS but with permissive policies for MVP
ALTER TABLE form_schemas ENABLE ROW LEVEL SECURITY;
ALTER TABLE applications ENABLE ROW LEVEL SECURITY;

-- For internal dashboard (no auth MVP) - allow all via service role key
-- The service role key bypasses RLS, so internal operations work fine
