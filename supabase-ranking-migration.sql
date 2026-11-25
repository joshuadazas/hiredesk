-- ============================================
-- RANKING AGENT: Database Schema Migration
-- ============================================
-- Add ranking columns to applications table for
-- Evidence-Based Scoring pattern implementation.
--
-- Run this migration after the base schema and
-- auth migrations are in place.
-- ============================================

-- Add ranking columns to applications table
ALTER TABLE applications
ADD COLUMN IF NOT EXISTS ai_score integer
  CHECK (ai_score >= 0 AND ai_score <= 100),
ADD COLUMN IF NOT EXISTS ai_reasoning jsonb,
ADD COLUMN IF NOT EXISTS ai_match_tier text
  CHECK (ai_match_tier IN ('Top Match', 'Good Fit', 'Average', 'Low Fit')),
ADD COLUMN IF NOT EXISTS ranking_status text
  DEFAULT 'pending'
  CHECK (ranking_status IN ('pending', 'processing', 'completed', 'failed'));

-- Index for sorting by score (most common query pattern)
CREATE INDEX IF NOT EXISTS idx_applications_ai_score
  ON applications(ai_score DESC NULLS LAST);

-- Index for filtering by ranking status
CREATE INDEX IF NOT EXISTS idx_applications_ranking_status
  ON applications(ranking_status);

-- Composite index for common query: filter by status, sort by score
CREATE INDEX IF NOT EXISTS idx_applications_status_score
  ON applications(ranking_status, ai_score DESC NULLS LAST)
  WHERE ranking_status = 'completed';

-- Comment for documentation
COMMENT ON COLUMN applications.ai_score IS 'AI-calculated match score (0-100), deterministically computed from requirement assessments';
COMMENT ON COLUMN applications.ai_reasoning IS 'Full checklist of requirement assessments with evidence (CandidateRankingResult)';
COMMENT ON COLUMN applications.ai_match_tier IS 'Human-readable tier derived from score: Top Match (≥85), Good Fit (≥70), Average (≥50), Low Fit (<50)';
COMMENT ON COLUMN applications.ranking_status IS 'Status of AI ranking process: pending, processing, completed, failed';
