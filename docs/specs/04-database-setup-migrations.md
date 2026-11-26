# 04 – Database setup: ordered idempotent migrations, auth settings, seed

**Priority:** P1, but **execute right after 01 and before 02/05/08** (they add migrations to the folder created here).
**Depends on:** none.

## Goal
Replace the 7 loose root SQL files with a Supabase CLI `supabase/migrations/` baseline that builds the current schema on an empty project in one command and is safe to re-run, document the Supabase auth settings the app needs, and add a repeatable seed (admin account + demo data).

## Context
Root files and their problems (verified):
| File | Problem |
|---|---|
| `supabase-schema.sql` | `CREATE TABLE` x3 and `CREATE INDEX` x4 without `IF NOT EXISTS`; `CREATE POLICY` without drop (L56, L60); commented RLS lines (L50-52). |
| `supabase-auth-migration.sql` | Tables/indexes idempotent, but 12 `CREATE POLICY` calls are not (only 3 have `DROP POLICY IF EXISTS`); contains the role-escalation bugs fixed in spec 02. |
| `supabase-ranking-migration.sql` | Fine. `COMMENT ON COLUMN ai_match_tier` says thresholds 85/70/50, code uses 70/60/45 (`SCORING_CONFIG_V2.tiers`). |
| `supabase-salary-migration.sql` | `ADD COLUMN` (L8-9), `ADD CONSTRAINT salary_range_valid` (L17), `CREATE INDEX` (L20) not idempotent. |
| `supabase-booking-link-migration.sql` | Fine. |
| `supabase-video-v2-migration.sql` | Creates status check with old values (`pending_review`, `interview_scheduled`), bucket insert is idempotent, storage policy not (and insecure, spec 02). |
| `supabase-status-rename-migration.sql` | Must run after video-v2; drops constraint by default name `applications_application_status_check`. |
Dependency order: schema → auth → (ranking | salary | booking-link) → video-v2 → status-rename. No `pg_net`/webhooks are used in SQL; the old n8n/DB-webhook trigger was dashboard-only and is not reproduced.

## Requirements
1. **Baseline migration** `supabase/migrations/<ts>_baseline.sql`: the **end state** of the 7 files, written idempotently (`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `DROP POLICY IF EXISTS` + `CREATE POLICY`, `DROP CONSTRAINT IF EXISTS` + `ADD CONSTRAINT`, `CREATE INDEX IF NOT EXISTS`, `CREATE OR REPLACE FUNCTION`, `ON CONFLICT DO NOTHING` for the bucket). Use the final 8-value `application_status` check and default `'application_received'` directly (no rename dance). Salary columns: `INTEGER NOT NULL` with `salary_range_valid` check; **no default** on new tables (existing-row backfill is irrelevant on a fresh project).
   - Reproduce current behaviour exactly, including the insecure bits, **except**: do not create the "Service role can manage videos" storage policy and do not create the public INSERT policy on `applications` (spec 02 also drops them; omitting avoids create-then-drop). Fix the `COMMENT ON COLUMN ai_match_tier` text to 70/60/45.
   - Use `gen_random_uuid()` consistently (works without `uuid-ossp`, which `supabase-schema.sql:5` enables); keep the extension line harmlessly or drop it.
   - Keep `jd_file_url`, `sheets_*` columns and the `scheduled_jobs` table (specs 07/05 stop using some of them; dropping columns is a separate, later decision).
2. Spec 02/05/08 add their own timestamped files after the baseline (`..._security_hardening.sql`, `..._email_outbox.sql`, `..._job_image.sql`).
3. Move the 7 root `.sql` files out of the root (delete; history keeps them). Update every doc that references them (`CLAUDE.md`, `MVP_SPEC.md`, `scripts/README.md`, README).
4. Add `supabase/config.toml` (via `supabase init`) with `[auth] enable_signup = true`, `[auth.email] enable_confirmations = false`, `minimum_password_length = 8`, `site_url` placeholder. Add `npm` scripts `db:push` (`supabase db push`) and `db:reset` (local only).
5. **Supabase dashboard settings checklist** (`docs/SUPABASE_SETUP.md`, manual for the hosted project; the deploy step will execute it):
   - Authentication > Providers > Email: **Confirm email OFF** (the signup UI assumes an immediate session, `signup/page.tsx:~141-152`; with it on, `data.session` is null and users land in a dead end).
   - Authentication > URL Configuration: Site URL = production URL; add `http://localhost:3000` and the Vercel preview pattern to redirect URLs.
   - Authentication > Rate limits: leave defaults; built-in mailer is not used when confirmation is off. Password reset is not implemented (out of scope).
   - Storage: bucket `application-videos` private, 50 MB (created by baseline).
   - Free-tier note: Josh's org already has 2 paused projects ("growth", "companion"); the free plan limits active projects, so one may need deleting or restoring before creating the HireDesk project.
6. **Refactor for seed/testability** (no behaviour change): in `src/lib/ai/ranking-v2.ts`, split `rankCandidateV2` (L354-~395) into `analyzeCandidate(...)` (LLM, spec 03 edits this) and an exported pure `scoreAnalysis({ analysis, responses, formFields, budgetContext })` that returns `CandidateRankingResultV2` (all the deterministic scoring + salary screening). `rankCandidateV2` = prepare → analyze → `scoreAnalysis`.
7. **Seed script** `scripts/seed-demo.ts` + `npm run seed`:
   - Uses `SUPABASE_SERVICE_ROLE_KEY`; reads `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` from env (no default password in repo). Refuses to run if either is missing.
   - Creates the admin via `auth.admin.createUser({ email_confirm: true })` if absent, then sets `profiles.role = 'people_ops_admin'` with the service role.
   - Inserts 3 generic requisitions (e.g. Automation Engineer, People Operations Specialist, Customer Success Manager; use `salary_min/max`, a fake booking link `https://cal.com/demo/interview`), each with a published form (fixed slugs, e.g. `demo-automation-engineer`) and a generated-style schema (copy shape from `FormSchemaDataSchema`).
   - Inserts ~15 applications across the 3 forms with hand-written `CandidateAnalysisV2` fixtures in `scripts/seed/fixtures.ts`, scored through `scoreAnalysis` so `ai_score`, `ai_match_tier`, `ai_reasoning` are consistent **without any AI call**. Cover all four tiers, one salary over budget by >10% (exercises spec 06), several statuses (`application_received`, `video_requested`, `video_submitted`, `hm_interview`, `rejected`, `hired`), varied `created_at` over the last 30 days so analytics charts look populated.
   - Idempotent: deterministic UUIDs or `(form_schema_id, applicant_email)` upsert; second run changes nothing. `--reset` deletes only seed rows (tagged by a `seed-` email domain `@seed.example` and slugs prefixed `demo-`).
   - Guard: refuse if `NEXT_PUBLIC_SUPABASE_URL` host is not in an allowlist passed with `--yes` for hosted projects.
8. *Optional, needs Josh's OK:* "Load sample data" button on an empty dashboard that clones the seed fixtures into the caller's own workspace (`POST /api/demo/sample`, once per user, rate limited). Lets every interviewer see a populated pipeline without the admin account. Needs the analytics decision in spec 02 A.5.

## `.env.example` additions
```
# Seed script only (spec 04). Never set on Vercel.
SEED_ADMIN_EMAIL=
SEED_ADMIN_PASSWORD=
```

## Acceptance criteria
1. On an empty local Supabase (`supabase db reset`) the baseline applies with no errors; applying it a second time (`psql -f`) also succeeds.
2. `pg_dump --schema-only` of (baseline) equals `pg_dump --schema-only` of (the 7 legacy files applied in documented order), apart from the intentionally omitted policies and comment text. Record the diff in the PR.
3. `supabase db push` to a fresh hosted project succeeds; tables `job_requisitions, form_schemas, applications, profiles, scheduled_jobs`, bucket `application-videos`, trigger `on_auth_user_created` exist.
4. `npm run seed` creates the admin, 3 published forms, ~15 applications; re-running reports "0 created"; logging in as the admin shows the populated dashboard and analytics; a newly signed-up user sees an empty dashboard.
5. `/apply/demo-automation-engineer` loads logged out.
6. `scoreAnalysis` is exported and covered by at least one script/test that checks tier boundaries (score 70 → Top Match, 60 → Good Fit, 45 → Average, 44 → Low Fit) and salary auto-reject flag at >10% over `salary_max`.
7. No root-level `supabase-*.sql` remains; no doc references them.

## Out of scope
Dropping unused columns (`jd_file_url`, `sheets_*`, `video_analysis`, `video_score`), Supabase branching/CI, generated DB types (`src/types/database.ts` stays hand-written; optionally regenerate with `supabase gen types` later), password reset.

## Risks
- Free Supabase projects pause after ~1 week idle: the first visit after a pause fails until restored. Mention in README; consider a weekly cron ping (Vercel cron already exists) or Pro.
- Seed uses the service role: keep it out of client bundles and out of Vercel env.
