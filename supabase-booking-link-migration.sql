-- Migration: Add booking_link column to job_requisitions
-- Used for interview scheduling (e.g. Calendly link)

ALTER TABLE job_requisitions ADD COLUMN IF NOT EXISTS booking_link text;
