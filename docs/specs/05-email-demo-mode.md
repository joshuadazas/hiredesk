# 05 – Email demo mode (in-app Outbox)

**Priority:** P1
**Depends on:** 01 (brand config), 02 (guards), 04 (migrations folder).

## Goal
Candidate emails never reach real inboxes by default. Every email the pipeline would send is captured in the database and shown in a dashboard "Outbox", with the video-link visible so the demo can continue as the candidate. Real delivery stays available behind an explicit switch (SendGrid today, Resend later).

## Context
- `src/lib/email/service.ts` (139 lines) has 4 senders (`sendVideoRequestEmail`, `sendInterviewSchedulingEmail`, `sendChroInterviewEmail`, `sendRejectionEmail`) that call SendGrid directly; HTML is built by string interpolation with **unescaped** `applicant_name` and `jobTitle` (candidate-controlled: HTML injection in real emails).
- `initSendGrid()` throws if `SENDGRID_API_KEY` is unset; callers differ in handling: `reset-video/route.ts:51` is **not** try/caught, so a missing key makes the request 500 after the DB update.
- Call sites (9): `cron/process-scheduled-jobs/route.ts:132,143`, `applications/send-rejection-emails/route.ts:59`, `applications/bulk-status/route.ts:104,111,117`, `applications/[id]/status/route.ts:132,145,157`, `applications/[id]/reset-video/route.ts:51`, `requisitions/[id]/close/route.ts:117`. Also `scripts/test-triggers.ts:149` imports the service.
- Auth emails: with Supabase "Confirm email" OFF (spec 04), no auth email is sent, so the Supabase built-in mailer limits do not matter. SendGrid only handles the 4 candidate emails.
- B2: video request fires on a daily cron +24h (up to ~48h); not demo-able. Addressed in Requirement 7.

## Requirements
1. **Split the service**:
   - `src/lib/email/templates.ts`: pure functions returning `{ subject, html }` for the 4 templates, using `brand` (spec 01) and an `escapeHtml()` applied to every interpolated value (names, job title, hiring manager name). Validate `bookingLink` with `new URL()` and `http(s)` only before putting it in an `href`.
   - `src/lib/email/providers/{outbox,sendgrid}.ts` implementing `interface EmailProvider { send(msg): Promise<{ provider: string; id?: string }> }`. `sendgrid.ts` = today's logic (keeps `SENDGRID_SANDBOX_MODE`). A `resend.ts` provider is **optional/later**: plain `fetch('https://api.resend.com/emails')` with `RESEND_API_KEY`, no new dependency; leave the interface ready and a TODO, do not implement unless asked.
   - `src/lib/email/service.ts`: keep the 4 exported function names; the first argument gains `id: string` (application id) so the service can resolve the owner (`applications → form_schemas → job_requisitions.user_id`, via admin client) and write the outbox row. Selected by `EMAIL_MODE`: `outbox` (**default when unset**, never sends), `sendgrid`, (`resend`).
2. **Table + RLS** (migration `..._email_outbox.sql`): `email_outbox(id uuid pk default gen_random_uuid(), created_at timestamptz default now(), user_id uuid references auth.users, application_id uuid references applications on delete cascade, template text check in ('video_request','interview_invite','chro_interview','rejection'), to_email text, to_name text, subject text, html text, action_url text, status text check in ('captured','sent','failed') , provider text, error text)`. RLS on; SELECT policy: `user_id = auth.uid()` or caller is `people_ops_admin`; no client INSERT/UPDATE/DELETE. Always write a row (also in `sendgrid` mode, with `status` `sent`/`failed`) so the Outbox doubles as a delivery log. `action_url` = the primary CTA link (video URL / booking link).
3. **Never let email break the main action**: wrap sends in try/catch inside the service (log + store `failed`), so `reset-video` and the others cannot 500 on email errors.
4. **Outbox UI**: `src/app/dashboard/outbox/page.tsx` + `GET /api/outbox` (auth; own rows, admin all; newest first; limit 100). Table: time, template badge, to, subject, status. Row opens a preview: render `html` in `<iframe sandbox srcDoc>` (no scripts, no top navigation), plus an "Open link as candidate" button (`action_url`, opens in a new tab) for video requests. Link "Outbox" in the navbar (`DashboardLayoutClient.tsx`, next to the Analytics link ~L95; visible to all roles).
5. **Demo banner**: when `EMAIL_MODE` is `outbox`, show a thin banner in the dashboard layout: "Demo mode: candidate emails are not delivered; see Outbox." (Pass the mode from the server layout `src/app/dashboard/layout.tsx` as a prop; do not expose secrets.)
6. **Config hygiene**: remove the fallback sender `noreply@hiredesk.com` (service.ts:3). In `sendgrid` mode require `EMAIL_FROM` (verified sender) else fail with a clear log; `outbox` mode needs nothing. Rename `SENDGRID_FROM_EMAIL` to `EMAIL_FROM` (provider-neutral); keep reading the old name as a fallback for one release. Keep `CHRO_BOOKING_LINK` handling as is (`status/route.ts:143`, `bulk-status/route.ts:110`: email skipped when unset); document that with outbox mode it can be any URL.
7. **Demo-friendly timing (B2), recommended, confirm with Josh:** add `VIDEO_REQUEST_DELAY_MINUTES` (default `1440`). In `applications/route.ts` `postRankingActions` (L115-141), when it is `0` call a shared `processVideoRequest(applicationId)` inline instead of scheduling a +24h job. Move `processVideoRequest` from `cron/process-scheduled-jobs/route.ts:93-149` to `src/lib/pipeline/video-request.ts` and use it from both places (it is already idempotent: skips unless status is `application_received`). Vercel Hobby cron is daily only, so the demo env should set `0`.
8. **Retention**: the cron route deletes `email_outbox` rows older than 14 days (cheap, same request).
9. Update `scripts/test-triggers.ts` to run in `EMAIL_MODE=outbox` and assert rows were written, instead of SendGrid sandbox.

## `.env.example` changes
```
# Email (spec 05). outbox = capture only (default), sendgrid = deliver
EMAIL_MODE=outbox
EMAIL_FROM=                    # required only for sendgrid/resend
SENDGRID_API_KEY=
SENDGRID_SANDBOX_MODE=
RESEND_API_KEY=                # optional, later
CHRO_BOOKING_LINK=
VIDEO_REQUEST_DELAY_MINUTES=1440   # set 0 for live demos
```
Remove `SENDGRID_FROM_EMAIL` (renamed).

## Acceptance criteria
1. With no email env vars, moving an application to `hm_interview` (requisition has a booking link) creates one `email_outbox` row (`status='captured'`, provider `outbox`), visible only to the owner and the admin; nothing is sent (no network call to SendGrid, verify with a thrown-on-use mock or by absence of `SENDGRID_API_KEY`).
2. The 9 call sites above produce rows with the correct template: video request (cron/reset), interview invite, CHRO (only when `CHRO_BOOKING_LINK` set), rejection (status, bulk, send-rejection-emails, close, cron Low Fit).
3. `reset-video` returns 200 even when the email provider throws; the failure is stored as `failed`.
4. A candidate named `<script>alert(1)</script>` or `"><img src=x onerror=alert(1)>` is escaped in the stored HTML; the Outbox preview runs no script.
5. In Outbox, "Open link as candidate" opens `/video/<token>` and the recording flow works (video step still works, spec 07).
6. `EMAIL_MODE=sendgrid` with a valid key and `EMAIL_FROM` delivers and stores `sent`; missing `EMAIL_FROM` stores `failed` with a clear message.
7. With `VIDEO_REQUEST_DELAY_MINUTES=0`, submitting an application ranked Top/Good/Average ends with `application_status='video_requested'` and an outbox row within seconds; Low Fit ends `rejected` with a rejection row. With default 1440, behaviour is unchanged (job scheduled).
8. `npm run build` and `npm run lint` pass.

## Out of scope
Implementing Resend/other providers, inbound email, bounce/webhook handling, email-open tracking, i18n of templates, password-reset mail.

## Risks
- Interviewers may type real addresses: safe by default because mode is `outbox`; a deploy checklist item must confirm `EMAIL_MODE` is not set to `sendgrid` on the public project.
- `html` stored per row contains candidate names (PII): covered by RLS and the 14-day retention; mention in the privacy page (spec 01).
