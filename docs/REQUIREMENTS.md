# HireDesk: Requirements Map

> Status: **DRAFT** for review. Target location: `docs/REQUIREMENTS.md`.
> Source: `joshuadazas/hiredesk` @ `e8bb20e` ("Initial import of HireDesk MVP").
> Purpose: list everything HireDesk depends on, what still works without legacy employer, and what to keep, replace, rebuild, or drop before a public demo deploy on personal Vercel and Supabase accounts.
> Plan: **requirements map (this doc)** → agree demo scope → specs (SuperClaude) → deploy.

---

## 1. Overview

HireDesk is an AI-assisted applicant tracking system (ATS). A hiring manager pastes a job description, GPT-4o turns it into a structured application form, and the form is published at a public `/apply/[slug]` URL. Each application is scored against the JD by an evidence-based ranking agent: the LLM pulls out evidence and plain TypeScript computes the score. Candidates then move through a pipeline (video intro → HM interview → business case → CHRO interview → hired/rejected), with an automated email at each step.

**Stack:** Next.js 16 (App Router) · React 19 · Tailwind 4 + shadcn/ui · Supabase (Postgres, Auth, Storage) · Vercel AI SDK v6 + `@ai-sdk/openai` (GPT-4o) · SendGrid · LlamaCloud (PDF) · `googleapis` (Sheets/Drive) · recharts · Vercel Cron.

### Core flows (as implemented)

| # | Flow | Entry points |
|---|------|--------------|
| F1 | Sign up / sign in (email + password, user picks a role) | `src/app/(auth)/signup`, `signin`, `src/app/api/auth/*` |
| F2 | Create requisition: title, dept, HM, split JD fields, salary range, booking link (required) | `dashboard/requisitions/new/page.tsx` → `POST /api/requisitions` |
| F3 | AI form generation from the JD, then save | `POST /api/generate-form` → `POST /api/forms` |
| F4 | Review and edit the form, then publish (also creates a Google Sheet) | `dashboard/forms/[id]/edit` → `POST /api/forms/[id]/publish` |
| F5 | Candidate applies (public, privacy consent required) | `apply/[slug]/page.tsx` → `GET /api/public/forms/[slug]`, `POST /api/applications` |
| F6 | Background AI ranking (V2) + salary screening, using `after()` | `src/app/api/applications/route.ts` → `src/lib/ai/ranking-v2.ts` |
| F7 | Post-ranking: Sheets sync (Top Match/Good Fit) and a `video_request` job scheduled +24h | `postRankingActions()` in `applications/route.ts` |
| F8 | Daily cron: send the video request (Top/Good/Average) or a rejection (Low Fit) | `vercel.json` → `GET /api/cron/process-scheduled-jobs` |
| F9 | Candidate records/uploads a video, which goes to the external analyzer for a score | `video/[token]/page.tsx`, `/api/video/*`, `VideoRecorder.tsx` |
| F10 | Pipeline management: status changes, bulk status, emails, reset video | `dashboard/applications/*`, `/api/applications/[id]/status`, `bulk-status`, `reset-video` |
| F11 | Close requisition (auto-rejects everyone not hired, sends emails) | `POST /api/requisitions/[id]/close` |
| F12 | Analytics dashboard (admin only) | `dashboard/analytics/page.tsx` → `GET /api/analytics` |

---

## 2. Dependency inventory

| Service / feature | Used for (files) | Env vars | Works without legacy employer? | Cost / free tier | Rec. | Notes |
|---|---|---|---|---|---|---|
| **Supabase Postgres** | All data; `src/lib/supabase/{server,client,middleware}.ts` | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Yes, with a new project + the 7 SQL files (§8) | Free: 500 MB DB, project pauses after ~1 week idle | **Keep** | No migration tooling; root SQL files are run by hand. Consider moving to `supabase/migrations/`. |
| **Supabase Auth** | Email/password; `handle_new_user` trigger creates `profiles` | same | Yes | Free tier; built-in email has low rate limits | **Keep** | Email confirmation must be **off** (or handled), see §5. |
| **Supabase Storage** | Bucket `application-videos` (private, 50 MB), signed URLs; `api/video/upload`, `api/video/submit` | same | Yes (bucket created in `supabase-video-v2-migration.sql`) | Free: 1 GB storage | **Keep** | Storage policy is too broad, see §5. |
| **OpenAI (GPT-4o)** | Form generation `api/generate-form/route.ts`; ranking `lib/ai/ranking-v2.ts` (also `ranking.ts` V1, unused) | `OPENAI_API_KEY` (read implicitly by `@ai-sdk/openai`) | Yes, with a personal key | Pay-as-you-go; no free tier | **Keep** + cost guard | Consider `gpt-4o-mini` for the demo; add spend caps and rate limits (§5). |
| **SendGrid** | 4 emails in `src/lib/email/service.ts` (video request, HM interview, CHRO interview, rejection) | `SENDGRID_API_KEY`, `SENDGRID_FROM_EMAIL`, `SENDGRID_SANDBOX_MODE` | Needs a personal account + verified sender | Free trial only (60-day); paid after | **Replace or Defer** (open Q) | Email copy is legacy employer-branded. If unset, sends throw but are caught (status changes still work). Resend is an easy swap. |
| **LlamaCloud** | PDF → text for JD upload: `api/extract-pdf/route.ts` | `LLAMA_CLOUD_API_KEY` | Needs a personal key | Free credits tier | **Drop or Defer** | File header says `DEPRECATED … excluded from v1`, but `requisitions/new/page.tsx:96,352` still renders the upload and calls it. Route has no auth. |
| **Google Sheets / Drive** | Per-requisition "Hiring Pipeline" sheet on publish + row sync; `src/lib/sheets/sync.ts` | `GOOGLE_SERVICE_ACCOUNT_KEY` (JSON) | **No**: hardcoded legacy employer Drive folder `GOOGLE_DRIVE_FOLDER_ID` (`sync.ts:3`) | Free (needs GCP service account) | **Defer / Drop** for demo | All calls are try/caught, so publish and ranking keep working. `sheets_sync` cron jobs will be marked `failed`. If kept, make the folder ID an env var. |
| **Video analyzer** | Scores candidate videos: `api/video/submit/route.ts:79`, `api/admin/reanalyze-videos` | `VIDEO_ANALYSIS_API_URL` | **No**: legacy employer Cloud Run service (`external video analyzer`, in `claudedocs/` only) | n/a | **Defer** (open Q) | Code skips analysis if unset. Upload/storage still works; `video_score` stays null. |
| **Vercel hosting** | Next.js app | `NEXT_PUBLIC_APP_URL` | Yes, on a personal account | Hobby is free (non-commercial) | **Keep** | `NEXT_PUBLIC_APP_URL` builds email and public form links. |
| **Vercel Cron** | `vercel.json`: `0 8 * * *` → `/api/cron/process-scheduled-jobs` | `CRON_SECRET` | Yes | Hobby: daily crons only | **Keep** (adjust for demo) | Video request fires on the first cron run ≥24h after ranking, so up to ~48h. Too slow for a live demo, see §3/§6. |
| **n8n** | Historical only: former ranking/Sheets sync (`MVP_CONTEXT.md:8,34`; `scripts/README.md:155-160`: "Supabase webhook → n8n → Sheets on `applications` UPDATE") | none | n/a (legacy employer instance) | n/a | **Drop** | No n8n call exists anywhere in `src/`, `scripts/*.ts`, or the SQL files. Sheets sync is now in-app (`sync.ts`). |
| **Picture generation** (job image) | **Not in repo**, see below | none | No (lived in legacy employer's n8n) | Image model cost per publish | **Rebuild in-app** | Details below and in §9. |

### Picture generation: what we know

- **From Josh:** it ran when a job was **published**. It used a **fixed, branded sample reference image** plus the **job description** to generate a job picture.
- **Verified in code (`e8bb20e`):** there is no n8n call, no webhook, and no image generation anywhere. The only outbound `fetch()` calls in `src/` go to LlamaCloud (`extract-pdf`) and the video analyzer (`video/submit`, `admin/reanalyze-videos`). `api/forms/[id]/publish/route.ts` only sets `form_schemas.is_published = true`, sets `job_requisitions.status = 'published'`, and calls `createPipelineSpreadsheet()`. `sync.ts` only talks to Google APIs. No root `.sql` file uses `pg_net`, `http`, `supabase_functions`, or a webhook trigger.
- **So the trigger was external**, most likely one of these:
  1. A **Supabase Database Webhook** configured in the legacy employer dashboard (not in SQL files) on UPDATE of `job_requisitions.status` / `form_schemas.is_published` that called n8n. The same pattern is documented for `applications` in `scripts/README.md:157-160,219`.
  2. n8n **watching the Drive folder** for the "Hiring Pipeline - {title}" sheet created on publish.
- **In-app rebuild direction:** hook into `POST /api/forms/[id]/publish` (after the publish update; run in `after()` so publish stays fast). Store the fixed brand reference image as a repo asset (`/public/brand/job-template.png`) or in a Supabase Storage bucket. Generate with an image model, save the output to Storage, and link it from `job_requisitions`/`form_schemas` (new column, e.g. `job_image_url`). Show it on the published page and/or `/apply/[slug]`.
- **Still open:** see §9 (model, output format, where it is shown or posted, prompt, regeneration).

---

## 3. Feature inventory

Status legend: **Working** = works with core env (Supabase + OpenAI). **Needs config** = needs an extra personal key/service. **Broken w/o legacy employer** = depends on an legacy employer resource. **Missing** = not in repo.

| Feature | Status | Demo-critical | Notes |
|---|---|---|---|
| Sign up / sign in / sign out | Working* | **Yes** | *Needs email confirmation off (signup UI expects an immediate session: `signup/page.tsx:141-152`). |
| Role selection at signup (HM vs People Ops admin) | Working | Yes | Self-selected, see §5. |
| Create requisition (split JD fields, salary, booking link) | Working | **Yes** | Booking link is **required** (`api/requisitions/route.ts`). The demo needs any valid URL. |
| JD PDF upload (LlamaCloud) | Needs config | No | Marked deprecated but visible in UI. Hide or drop it. |
| AI form generation (GPT-4o, Zod structured output) | Working | **Yes** | Post-processing forces LinkedIn + salary fields (`generate-form/route.ts`). |
| Form review / edit / publish + public URL | Working | **Yes** | Publish also tries to create a Sheet (fails silently without Google). |
| Public application form + privacy consent | Working (legacy employer text) | **Yes** | Consent text and links are legacy employer's, see §4. |
| Duplicate-application guard (same email + form) | Working | No | `applications/route.ts` |
| AI ranking V2 (evidence → deterministic weighted score, tiers) | Working | **Yes** | Main technical showcase. Weights in `SCORING_CONFIG_V2` (`ranking-v2.ts:370-376`). |
| Salary screening vs budget | Partially working | Yes | Computed and shown; `autoRejected` never changes status (§6). |
| Applications list (sort/filter, bulk status) | Working | **Yes** | |
| Application detail (AI reasoning, salary, video) | Working | **Yes** | |
| Status pipeline emails (HM / CHRO / rejection) | Needs config | No | SendGrid + legacy employer copy. CHRO needs `CHRO_BOOKING_LINK`. |
| Video request automation (+24h, daily cron) | Needs config | No | Needs `CRON_SECRET` + email. Up to ~48h delay. "Reset video" (`/api/applications/[id]/reset-video`) sends a request immediately, which is useful for demos. |
| Video recording / upload page | Working | Optional | Candidate needs the tokenized link from email (or copied from DB). |
| Video AI scoring | Broken w/o legacy employer | No | External Cloud Run service. |
| Google Sheets pipeline sync | Broken w/o legacy employer | No | Hardcoded Drive folder. |
| Close requisition (+ bulk reject + emails) | Working | Optional | Emails need SendGrid. Does not unpublish the form (§6). |
| Delete requisitions | Working | No | `DELETE /api/requisitions/[id]` |
| Analytics dashboard (recharts) | Working | Optional | Admin-only. Needs data, so seed it (§5). |
| Admin re-analyze videos | Broken w/o legacy employer | No | Bearer `CRON_SECRET`; needs video analyzer. |
| Maintenance scripts (`scripts/*.ts`) | Working | No | Service role, local only. `README.md` still describes n8n. |
| Picture generation on publish | **Missing** | Open Q | Lived in n8n. Rebuild in-app (§2). |

---

## 4. Brand cleanup (spec 01 — done)

Implemented in `docs/specs/01-brand-config.md`: `src/config/brand.ts`, demo consent + `/privacy`, email and layout copy, env-driven Drive folder id, scrubbed mockups, removed internal workflow docs folder, real README, and `--brand` theme token.

Track remaining demo risks in §5 (rate limits, SendGrid, etc.).

---

## 5. Security and public-demo risks

| # | Risk | Where | Severity (public demo) | Mitigation |
|---|---|---|---|---|
| S1 | **Unauthenticated AI endpoint**: anyone can call GPT-4o with arbitrary text | `api/generate-form/route.ts` (no `getUser()`) | **High** (cost) | Require auth + per-user rate limit; cap input length. |
| S2 | **Unauthenticated LlamaCloud endpoint** | `api/extract-pdf/route.ts` | Medium | Auth, or drop the route. |
| S3 | **Public apply triggers GPT-4o ranking**, no rate limit or captcha | `POST /api/applications` (service role, `after()`) | **High** (cost) | Rate limit by IP/form, per-form application cap, optional Turnstile; OpenAI project budget cap. Also, it doesn't check that the form is published or the req is open. |
| S4 | **Role self-selection**: any signup can choose `people_ops_admin`, which sees **all** requisitions and applications across users (RLS + API `isAdmin`) | `api/auth/signup/route.ts:17`, `handle_new_user()` in `supabase-auth-migration.sql` | **High** (cross-user data exposure between demo users) | Demo: default everyone to `hiring_manager` (own data only), or give each user their own workspace; make admin a seeded demo account. |
| S5 | **Profile self-update can escalate role**: RLS "Users can update own profile" has no column restriction, so a user can set `role='people_ops_admin'` with the anon key | `supabase-auth-migration.sql:38-39` | High | Restrict updatable columns (trigger or column privileges), or remove the policy. |
| S6 | **Storage policy applies to all roles**: "Service role can manage videos" is `FOR ALL USING (bucket_id='application-videos')` with no `TO service_role`, so anon/authenticated clients can read/write/delete videos | `supabase-video-v2-migration.sql:57-60` | High | Drop the policy (service role bypasses RLS anyway) or scope it `TO service_role`. |
| S7 | **Service role after manual checks**: most routes do `getUser()` + profile role check, then use `createAdminClient()` (bypasses RLS), so authorization lives only in route code | `src/app/api/**` (≈20 routes) | Medium | Audit each route. Prefer the user-scoped client where RLS already covers it. |
| S8 | **Missing ownership check**: any signed-in user can reset any application's video and trigger an email to the candidate | `api/applications/[id]/reset-video/route.ts` (auth only, no role/owner check) | Medium | Add the owner/admin check like `status/route.ts`. |
| S9 | **Video endpoints keyed by `application_id`**, not the secret token | `api/video/upload`, `api/video/submit` | Low | Validate `video_token` instead of/along with the id. |
| S10 | **Error leakage**: `generate-form` returns raw error names/messages | `api/generate-form/route.ts` | Low | Generic errors in production. |
| S11 | **Real emails from a public demo**: interviewers may enter real candidate emails; rejections/requests go out under your sender | `lib/email/service.ts` | Medium | `SENDGRID_SANDBOX_MODE=true` or a "demo mode" that logs emails / shows them in-app. |
| S12 | **PII / legal**: privacy consent text is legacy employer's legal text | `apply/[slug]/page.tsx` | Medium | Demo-specific consent + `/privacy` page; note "demo, don't submit real data". |
| S13 | **Weak password policy**: min 6 chars | `api/auth/signup/route.ts` | Low | Fine for demo; align with Supabase settings. |

**Cost guard for OpenAI (recommended for a public demo):** a dedicated OpenAI project with a hard monthly budget, `gpt-4o-mini` as the default (configurable model env var), and per-user/IP rate limits on `generate-form` and `applications` (e.g. Upstash Ratelimit or a Supabase table counter).

**Demo data seeding:** add a `seed.sql`/script for a demo admin account, 2-3 requisitions with published forms, and ~10-20 applications pre-ranked across tiers so the applications list, AI reasoning, and analytics look populated on first login. `scripts/batch-rank-applications.ts` can rank seeded applications.

---

## 6. Known bugs and tech debt

| # | Issue | Where |
|---|---|---|
| B1 | `salaryScreening.autoRejected` (>10% over budget) is computed and shown in the UI, but `application_status` is never set to `rejected`; such candidates still enter the video flow if their tier allows it | `lib/ai/ranking-v2.ts:334`; consumers `applications/route.ts`, `dashboard/applications/[id]/page.tsx:541-558` |
| B2 | Cron is daily (`0 8 * * *`) and video jobs are scheduled +24h, so the real delay is 24-48h. The demo can't show this flow live | `vercel.json`, `applications/route.ts` (`postRankingActions`) |
| B3 | Closing a requisition doesn't unpublish its form; `/apply/[slug]` and `POST /api/applications` still accept applications | `api/requisitions/[id]/close/route.ts`, `api/public/forms/[slug]/route.ts` |
| B4 | LlamaCloud route marked DEPRECATED but still wired into the UI | `api/extract-pdf/route.ts:1`, `requisitions/new/page.tsx:87-105,352` |
| B5 | `src/lib/ai/ranking.ts` (V1) is unused; app and scripts import `ranking-v2.ts` only | `src/lib/ai/ranking.ts` |
| B6 | Legacy `src/lib/supabase.ts` is unused (superseded by `src/lib/supabase/*`) | `src/lib/supabase.ts` |
| B7 | `sheets_sync` jobs always fail without a spreadsheet (throws) and pile up as `failed` | `api/cron/process-scheduled-jobs/route.ts` (`processSheetsSync`) |
| B8 | `supabase-schema.sql` isn't idempotent (`CREATE TABLE` without `IF NOT EXISTS`); salary migration `ADD COLUMN` without `IF NOT EXISTS` | root SQL files |
| B9 | No migration tooling or ordering (7 loose root SQL files) | repo root |
| B10 | `jd_file_url` column exists but is unused | `supabase-schema.sql` |
| B11 | `MVP_CONTEXT.md` says Next.js 14; package uses 16.0.10. `README.md` is boilerplate. `scripts/README.md` describes n8n sync | docs |
| B12 | No automated tests (only ad-hoc `scripts/test-*.ts`) | `scripts/` |
| B13 | `package.json` name is `mvp` | `package.json` |

---

## 7. Environment variables

From `process.env` usage in `src/` and `scripts/` (and `.env.example`).

| Variable | Required for demo? | Purpose | Read in |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | **Yes** | Supabase project URL | `lib/supabase/*`, auth routes, scripts |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | **Yes** | Client and SSR auth | `lib/supabase/*`, auth routes |
| `SUPABASE_SERVICE_ROLE_KEY` | **Yes** | Admin client (most API routes, cron, scripts) | `lib/supabase/server.ts`, scripts |
| `OPENAI_API_KEY` | **Yes** | GPT-4o form generation + ranking (read implicitly by `@ai-sdk/openai`) | n/a (SDK); scripts check it |
| `NEXT_PUBLIC_APP_URL` | **Yes** | Public form URL + email links (defaults to `http://localhost:3000`) | `lib/email/service.ts`, `forms/[id]/publish` |
| `CRON_SECRET` | Yes if cron is used | Bearer auth for cron + `admin/reanalyze-videos` (Vercel sends it automatically) | `api/cron/...`, `api/admin/...` |
| `SENDGRID_API_KEY` | Optional | Candidate emails (sends throw if missing; errors are caught) | `lib/email/service.ts` |
| `SENDGRID_FROM_EMAIL` | Optional | Verified sender (fallback `noreply@hiredesk.com`) | `lib/email/service.ts` |
| `SENDGRID_SANDBOX_MODE` | Optional | `true` = SendGrid sandbox (no delivery) | `lib/email/service.ts`, `test-triggers` |
| `CHRO_BOOKING_LINK` | Optional | Link in the CHRO interview email; email is skipped if unset | `applications/[id]/status`, `bulk-status` |
| `LLAMA_CLOUD_API_KEY` | No | PDF extraction (deprecated feature) | `api/extract-pdf` |
| `GOOGLE_SERVICE_ACCOUNT_KEY` | No | Sheets/Drive service account JSON | `lib/sheets/sync.ts` |
| `VIDEO_ANALYSIS_API_URL` | No | External video scoring service; skipped if unset | `api/video/submit`, `api/admin/reanalyze-videos` |
| *Proposed:* `NEXT_PUBLIC_COMPANY_NAME`, `NEXT_PUBLIC_SUPPORT_EMAIL`, `NEXT_PUBLIC_PRIVACY_URL`, `GOOGLE_DRIVE_FOLDER_ID`, `OPENAI_MODEL` | n/a | Brand config / de-hardcoding (§4, §5) | new |

---

## 8. Database

### Tables

| Table | Created in | Key columns / notes |
|---|---|---|
| `job_requisitions` | `supabase-schema.sql` | title, department, hiring_manager, jd_text, jd_file_url, status (`pending/form_generated/published/closed`); + `user_id` (auth), `salary_min/max` (salary), `booking_link` (booking) |
| `form_schemas` | `supabase-schema.sql` | requisition_id → job_requisitions, slug (unique), schema JSONB, is_published; + `sheets_spreadsheet_id` (video-v2) |
| `applications` | `supabase-schema.sql` | form_schema_id → form_schemas, applicant_email/name, responses JSONB; + `ai_score/ai_reasoning/ai_match_tier/ranking_status` (ranking); + video_*, sheets_*, `application_status` (video-v2, renamed by status-rename) |
| `profiles` | `supabase-auth-migration.sql` | id → auth.users, email, full_name, role (`hiring_manager/people_ops_admin`); auto-created by trigger `on_auth_user_created` → `handle_new_user()` |
| `scheduled_jobs` | `supabase-video-v2-migration.sql` | job_type (`video_request`, `sheets_sync`), application_id, scheduled_at, status, error_message |

Functions: `handle_new_user()` (SECURITY DEFINER, reads `role` from signup metadata), `get_user_role(uuid)`. No `pg_net`, `http`, or webhook triggers are defined in SQL. Any database webhooks legacy employer used were configured in the Supabase dashboard and are not reproducible from the repo.

### Migration order (based on dependencies)

1. `supabase-schema.sql`: base tables, indexes, initial RLS (requires `uuid-ossp`)
2. `supabase-auth-migration.sql`: `profiles`, `job_requisitions.user_id`, RLS policies, signup trigger (needs 1)
3. `supabase-ranking-migration.sql`: ranking columns on `applications` (needs 1)
4. `supabase-salary-migration.sql`: `salary_min/max` + check (needs 1; not idempotent)
5. `supabase-booking-link-migration.sql`: `booking_link` (needs 1)
6. `supabase-video-v2-migration.sql`: video/pipeline columns (default `pending_review`), `sheets_spreadsheet_id`, `scheduled_jobs`, bucket + storage policy (needs 1)
7. `supabase-status-rename-migration.sql`: **must run after 6**: renames `pending_review` → `application_received`, adds the full 8-status check (`hm_interview`, `business_case`, `chro_interview`, …)

Steps 3-5 are independent of each other. Recommendation: convert to `supabase/migrations/<timestamp>_*.sql` in this order (Supabase CLI) and fix S5, S6, and B8 in the same pass.

### Storage

- Bucket **`application-videos`**: private, 50 MB limit, path `{application_id}/video.mp4`, 1-year signed download URLs stored in `applications.video_url`. Created by migration 6. Fix the policy (S6).
- Supabase Auth settings (dashboard, not in SQL): **disable email confirmation** for the demo (or add a confirm-email screen + callback), and set the Site URL / redirect URLs to the Vercel domain.

---

## 9. Open questions for Josh

1. **Picture generation:** what did it output (a social/LinkedIn post image, a job banner, a flyer)? Which image model/service (OpenAI `gpt-image-1`, DALL·E, other)? Where did the result go (shown in the app, on the apply page, posted somewhere, saved to Drive)? Do you have the brand reference image and the prompt, or the n8n workflow export? Should it regenerate when the JD is edited?
2. **Email provider:** keep SendGrid (new personal account + verified sender/domain), switch to Resend, or run the demo with emails disabled/sandboxed and shown in-app?
3. **Video analysis:** keep the video step in the demo (upload only, no score), rebuild scoring in-app (e.g. transcription + LLM rubric), or hide it?
4. **Roles in the demo:** let interviewers self-select People Ops admin (and see each other's data), force everyone to Hiring Manager, or isolate each user's workspace with a seeded admin demo account?
5. **Google Sheets sync:** drop it for the demo, or keep it with your own Drive folder?
6. **PDF upload:** drop the LlamaCloud feature, or keep it (personal key)?
7. **Public repo:** OK that `claudedocs/` (internal legacy employer workflows, colleague Calendly, Cloud Run URL) and the mockups stay public? Scrub or remove them, and is showing the code publicly OK with respect to legacy employer?
8. **Video request timing:** for the demo, add a "send now" / shorter delay (or rely on the existing "Reset video" button) instead of the 24-48h cron?
9. **Branding:** demo company name and support email to use (e.g. "HireDesk Demo", your personal address)?
10. **Model and budget:** OK to default to `gpt-4o-mini`, and what monthly OpenAI cap?

---

## 10. Proposed next steps

**Step 3 — Agree demo scope** (short decision doc). Suggested minimum demo path: sign up → create requisition → AI-generated form → publish → apply as a candidate (incognito) → see the AI ranking with evidence → move through statuses → analytics on seeded data. Decide on the §9 answers.

**Step 4 — Specs** (one per item, ready for SuperClaude), in suggested order:
1. `brand-config-and-legacy employer-cleanup`: `brand.ts`, consent rewrite, emails, docs/mockups scrub, README (§4)
2. `public-demo-hardening`: S1-S6, S8 (auth on AI routes, rate limits, role policy, profile/storage RLS fixes)
3. `db-migrations`: move SQL to `supabase/migrations/`, idempotency, seed script (§8, B8-B9)
4. `email-provider-and-demo-mode`: provider choice, sandbox/in-app email log (S11)
5. `salary-auto-reject` (B1) and `close-unpublishes-form` (B3)
6. `cleanup-dead-code`: remove `ranking.ts` V1 and `lib/supabase.ts`; hide/drop PDF upload (B4-B6)
7. `job-picture-generation`: publish-route hook, brand reference asset, storage, display (after §9 Q1)
8. Optional: `sheets-sync-config`, `video-analysis` decision

**Step 5 — Deploy:** new Supabase project (run migrations, disable email confirmation, set redirect URLs) → Vercel project linked to `joshuadazas/hiredesk` → env vars (§7) → OpenAI budget cap → seed demo data → smoke test the full demo path on the production URL.
