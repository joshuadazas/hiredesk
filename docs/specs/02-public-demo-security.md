# 02 – Public demo security hardening

**Priority:** P0 (must land before any public URL exists)
**Depends on:** 04 (migrations folder, so SQL fixes ship as migrations). Provides `rate-limit` helper used by 03, 05, 08.

## Goal
Make the app safe to expose to strangers: one private workspace per signup, no way to self-promote, no unauthenticated cost endpoints, no cross-user data access, bounded abuse.

## Context (scope item 1 plus risks S1-S12 in REQUIREMENTS.md, re-verified in code)
- Anyone can become admin two ways: (a) `POST /api/auth/signup` accepts `role: 'people_ops_admin'` (route.ts:17); (b) **worse**, `handle_new_user()` copies `raw_user_meta_data->>'role'` into `profiles.role` (supabase-auth-migration.sql L140-155), so a direct `supabase.auth.signUp({options:{data:{role:'people_ops_admin'}}})` with the public anon key bypasses the API entirely. Admin sees every requisition and application (`isAdmin` branches in ~20 routes).
- `profiles` UPDATE policy "Users can update own profile" has no column restriction (auth-migration L38-39): any user can `update profiles set role='people_ops_admin'`.
- Storage policy "Service role can manage videos" is `FOR ALL ... USING (bucket_id='application-videos')` with no `TO service_role` (video-v2 L57-60): anon can read/write/delete every video.
- "Public can insert applications" `WITH CHECK (true)` (schema L60, auth-migration L111) lets anyone insert rows directly with the anon key, bypassing every API check and rate limit.
- Extra findings (not in the first map): `reset-video` and `send-rejection-emails` have no ownership check; `CRON_SECRET` unset makes `Bearer undefined` valid; `video/submit` trusts a client-supplied `storage_path`.

## Requirements

### A. One private workspace per signup; seeded admin
1. **Migration** `supabase/migrations/<ts>_security_hardening.sql` (idempotent: `DROP POLICY IF EXISTS` before `CREATE`):
   - Replace `handle_new_user()` so role is always `'hiring_manager'`; never read metadata for role. Keep `SECURITY DEFINER`, add `SET search_path = public`.
   - `DROP POLICY "Users can update own profile"`. No client-side profile edits exist (`rg "from\('profiles'\)"` shows selects only). Also `REVOKE UPDATE, INSERT, DELETE ON profiles FROM anon, authenticated`.
   - `REVOKE EXECUTE ON FUNCTION get_user_role(uuid) FROM anon, authenticated, public` (unused in `src/`, `rg "get_user_role|rpc\("` is empty).
   - `DROP POLICY "Service role can manage videos" ON storage.objects`. Service role bypasses RLS, no replacement needed. Add no anon/authenticated policy on `application-videos`.
   - `DROP POLICY "Public can insert applications" ON applications`. The apply page only uses `POST /api/applications` (service role).
2. `src/app/api/auth/signup/route.ts`: remove `role` from the body and validation (L7-22); do not pass `role` in `options.data`. Raise the `password.length < 6` check to 8 and match Supabase auth setting (spec 04).
3. `src/app/(auth)/signup/page.tsx`: remove the role step: `Step` type L12, `FormData.role` L18/28, `steps` L35, effect guard L41, `validateStep` case L78, `nextStep` branch L96 (submit after `password`), `selectRole` L163, request body L129, JSX role cards (~L319-460), unused `Briefcase`/`Shield` imports. Password step becomes the last step and shows "Create account"; update the client check `formData.password.length < 6` (~L72) to match the new minimum.
4. Admin = seeded account only (script in spec 04, role set with the service role). Dashboard badge copy: keep "Hiring Manager" / "People Ops Admin".
5. Analytics is admin-only (`api/analytics/route.ts:25`, `dashboard/analytics/page.tsx:59`). Decision pending (see Open questions): optionally scope analytics to the caller's own data for hiring managers.

### B. Shared guards (new `src/lib/auth/guards.ts`)
`requireUser()` (401), `getRole(userId)`, `assertOwnsApplication(adminClient, user, role, applicationId)`, `assertOwnsRequisition(...)`. Copy the check already in `api/applications/[id]/status/route.ts:47-65`. Apply to routes missing it:
- `api/applications/[id]/reset-video/route.ts` (L11-19: auth only): add owner/admin check before the update.
- `api/applications/send-rejection-emails/route.ts` (L15-46): for non-admin, restrict `ids` to own applications (reject with 403 if any id is not owned) and make `all_rejected` mean "all rejected applications on **my** requisitions".
- Re-check `bulk-status`, `[id]/status`, `[id]` GET (already have it) and `forms/*`, `requisitions/*` still pass after refactor.

### C. AI cost endpoints and rate limiting
1. New `src/lib/rate-limit.ts` + migration: table `rate_limits(key text, window_start timestamptz, count int, primary key(key, window_start))` and `check_rate_limit(p_key text, p_limit int, p_window_seconds int) returns boolean` (fixed window, atomic `INSERT ... ON CONFLICT DO UPDATE SET count = count + 1 RETURNING count`; opportunistic delete of rows older than 2 windows). `SECURITY DEFINER`, `REVOKE ALL FROM public, anon, authenticated`, `GRANT EXECUTE TO service_role`. Call from the server with the admin client. In-memory counters do not work on serverless, and this avoids adding Upstash.
2. Helper `rateLimit({ key, limit, windowSeconds })` returning `{ ok, retryAfter }`; on failure respond `429` with `Retry-After`. IP key: first entry of `x-forwarded-for` (Vercel sets it), hashed with SHA-256 before storing.
3. Limits (constants in `src/config/limits.ts`, env override only for the two noted):
   | Route | Auth | Limit |
   |---|---|---|
   | `POST /api/generate-form` | **required (currently none, `generate-form/route.ts` has no `getUser()`)** | 10 / hour / user |
   | `POST /api/applications` (public) | none | 10 / hour / IP **and** `MAX_APPLICATIONS_PER_FORM` (default 50) total per form |
   | AI global backstop (ranking + form gen) | n/a | `AI_DAILY_CALL_CAP` (default 300) calls/day, key `ai:global:<YYYY-MM-DD>`; when exceeded, applications are stored with `ranking_status='failed'` and generate-form returns 503 "demo AI budget reached for today" |
   | `POST /api/auth/signup` | none | 5 / hour / IP |
   | `POST /api/requisitions`, `POST /api/forms` | user | 30 / hour / user |
4. Input caps: `jdText` ≤ 20,000 chars, `jobTitle` ≤ 200 (`generate-form`); in `POST /api/applications` validate `applicant_email` format and ≤ 320, `applicant_name` ≤ 200, `JSON.stringify(responses).length` ≤ 50,000, and each text answer ≤ 5,000.
5. `POST /api/applications` must also verify, before insert: form exists, `is_published = true`, parent requisition `status != 'closed'` (this is also the B3 fix, spec 06). Return 404/410 otherwise. Add `export const maxDuration = 60` (ranking runs in `after()`).
6. `api/ai/rank-candidate` has no UI caller (`rg rank-candidate src --glob '*.tsx'` is empty) and updates via RLS client; spec 07 deletes it. If kept: rate limit 20/hour/user.
7. Errors: `generate-form/route.ts` L56-88 returns `${error.name}: ${error.message}` (L79) and the upstream message (L72). Return generic messages, log details server-side.

### D. Secrets and video endpoints
1. Cron/admin bearer: `api/cron/process-scheduled-jobs/route.ts:11-14` and `api/admin/reanalyze-videos/route.ts:9-13` compare to `` `Bearer ${process.env.CRON_SECRET}` ``. If unset, `Authorization: Bearer undefined` passes. Require `CRON_SECRET` to be set and ≥ 32 chars (else 500 and log), compare with `crypto.timingSafeEqual`. (`reanalyze-videos` is deleted in 07.)
2. `api/video/upload/route.ts` and `api/video/submit/route.ts` take `application_id` (guessable only by UUID). Change both to take `token` (the `video_token` in the URL `/video/[token]`), look up the application by token, enforce the same 48 h expiry as `verify-token/[token]/route.ts:4,41` (`TOKEN_EXPIRY_HOURS = 48`), and require status `video_requested`. In `submit`, **ignore `storage_path` from the client** and use `${application.id}/video.mp4` (today L9 trusts it, so a caller can mint a 1-year signed URL for any object in the bucket). Update `src/app/video/[token]/page.tsx` (L104-142: send `token`, stop sending `storage_path`). Optionally stop storing the 1-year signed URL in `applications.video_url`; store the path and sign on demand in `api/applications/[id]` GET (follow-up, not required).
3. `api/public/forms/[slug]/route.ts:13-18` does `select('*')`: return only `id, slug, job_title, department, schema` (verify the apply page uses nothing else: it reads `form.id` and `form.schema`).

### E. Platform hygiene
- `next.config.ts`: add basic security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(self), microphone=(self)` because the video page records).
- Document in README: Supabase service role key is server-only; never `NEXT_PUBLIC_`.
- Recommend (docs only, user action): Anthropic Console spend limit (spec 03), Vercel project env scoping, Supabase "Confirm email" off (spec 04).

## `.env.example` additions
```
# Abuse limits (spec 02)
CRON_SECRET=               # required, >= 32 random chars (openssl rand -hex 32)
AI_DAILY_CALL_CAP=300
MAX_APPLICATIONS_PER_FORM=50
```

## Acceptance criteria (testable)
1. Direct signup with metadata `role: 'people_ops_admin'` via the anon key (supabase-js `auth.signUp`) yields `profiles.role = 'hiring_manager'`.
2. As a signed-in user: `supabase.from('profiles').update({role:'people_ops_admin'}).eq('id', me)` fails (no rows / permission denied); role unchanged.
3. With the anon key: `storage.from('application-videos').list()/download()/upload()` all fail; `applications.insert(...)` fails (RLS).
4. `curl -X POST /api/generate-form` without a session returns 401; with a session, the 11th call in an hour returns 429 with `Retry-After`.
5. User B cannot call `reset-video` or `send-rejection-emails` for user A's application (403); `all_rejected:true` only touches B's own rows.
6. With `CRON_SECRET` unset, `Authorization: Bearer undefined` on the cron route returns 500/401, never 200. With it set, wrong secret returns 401.
7. `POST /api/applications` to an unpublished form or a form whose requisition is closed returns 404/410 and inserts nothing; 11th submission from one IP within an hour returns 429; the 51st application for one form returns 429/409.
8. `POST /api/video/submit` with a `token` for application A and any `storage_path` only ever signs `A/video.mp4`.
9. `GET /api/public/forms/<slug>` response keys are exactly `id, slug, job_title, department, schema`.
10. A second user's `GET /api/applications` and `/dashboard` show zero rows from user A. `npm run build` and `npm run lint` pass.

## Out of scope
Captcha/Turnstile (optional later), email-verification flow, password reset, MFA, per-route audit refactor beyond the routes above, WAF.

## Risks
- Dropping the `profiles` UPDATE policy and the public INSERT policy are behaviour changes; verify nothing in `src/` relied on them (grep above says no).
- IP rate limiting behind shared NATs (interview panels on one office IP) can block legitimate demos: keep the apply limit generous (10/h) and make constants env-overridable if needed.
- `x-forwarded-for` can be spoofed outside Vercel; fine on Vercel.
