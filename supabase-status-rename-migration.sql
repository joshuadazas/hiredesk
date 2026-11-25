-- Migration: Rename application status 'pending_review' → 'application_received'
-- This aligns with the "Application Received" initial state in the recruiting flow

-- Step 1: Drop the existing check constraint
ALTER TABLE applications DROP CONSTRAINT IF EXISTS applications_application_status_check;

-- Step 2: Update existing rows
UPDATE applications
SET application_status = 'application_received'
WHERE application_status = 'pending_review';

-- Step 3: Update the column default
ALTER TABLE applications ALTER COLUMN application_status SET DEFAULT 'application_received';

-- Step 4: Re-add the check constraint with the new value
ALTER TABLE applications ADD CONSTRAINT applications_application_status_check
  CHECK (application_status IN (
    'application_received',
    'video_requested',
    'video_submitted',
    'hm_interview',
    'business_case',
    'chro_interview',
    'rejected',
    'hired'
  ));
