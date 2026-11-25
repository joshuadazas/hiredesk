-- ============================================
-- SALARY FIELDS MIGRATION
-- Add salary budget fields to job_requisitions (monthly USD)
-- ============================================

-- Add salary budget fields to job_requisitions
ALTER TABLE job_requisitions
ADD COLUMN salary_min INTEGER NOT NULL DEFAULT 0,
ADD COLUMN salary_max INTEGER NOT NULL DEFAULT 0;

-- Remove defaults after migration (for new rows to require values)
ALTER TABLE job_requisitions ALTER COLUMN salary_min DROP DEFAULT;
ALTER TABLE job_requisitions ALTER COLUMN salary_max DROP DEFAULT;

-- Add constraint: min <= max
ALTER TABLE job_requisitions
ADD CONSTRAINT salary_range_valid CHECK (salary_min <= salary_max);

-- Create index for budget filtering
CREATE INDEX idx_job_requisitions_salary ON job_requisitions(salary_min, salary_max);

-- Note: All values represent monthly USD amounts.
-- Existing rows will have 0/0 values which should be updated manually if needed.
