# HireDesk architecture walkthrough

Speaking notes for interview demos. Written in first person, grounded in the code at `joshuadazas/hiredesk` commit `e8bb20e`. Where I inferred a rationale that is not written down in the repo, I marked it **likely reason** — please confirm or correct those before you treat them as your story.

This describes the **current** system. The agreed demo work (Anthropic, in-app email outbox, drop Sheets/PDF, hide video scoring, Gemini image on publish, security hardening) is specified in `docs/specs/` and is **not implemented yet**. I call that out as the target demo state.

---

## 1. What it is

HireDesk is an AI-assisted applicant tracking system I designed and built. A hiring manager (or a people-ops admin) pastes a job description, the app generates a structured application form, and that form is published at a public `/apply/[slug]` URL. Candidates apply without uploading a résumé — they fill the form. An in-app ranking agent scores each application against the JD: the model extracts evidence and quotes, and TypeScript computes a 70/20/10 weighted score the recruiter can audit. From there, a delayed job can request a short video intro, and the hiring team moves people through a pipeline (HM interview, business case, CHRO interview, hired or rejected), with emails on the key transitions. Admins also get an analytics view. I built this as an internal hiring tool and I am now preparing a public demo of it.

---

## 2. System diagram (current state)

```mermaid
flowchart LR
  subgraph Clients
    HM["Hiring manager / People ops admin"]
    C["Candidate"]
  end

  subgraph Vercel["Vercel — Next.js 16 App Router"]
    UI["Pages: dashboard, /apply, /video"]
    API["Route handlers under app/api"]
    After["after() background ranking"]
    Cron["Cron: 08:00 UTC daily"]
  end

  subgraph Supabase["Supabase"]
    PG[("Postgres + RLS")]
    Auth["Auth: email/password"]
    Stor["Storage: application-videos"]
  end

  OpenAI["OpenAI GPT-4o via Vercel AI SDK"]
  SG["SendGrid"]
  Llama["LlamaCloud PDF parse"]
  Sheets["Google Sheets / Drive"]
  VA["External video analyzer"]

  HM --> UI
  C --> UI
  UI --> API
  API --> Auth
  API --> PG
  API --> Stor
  API --> OpenAI
  After --> OpenAI
  After --> PG
  API --> SG
  API --> Llama
  API --> Sheets
  API --> VA
  Cron --> PG
  Cron --> SG
  Cron --> Sheets
```

**Current stack, as shipped:** Next.js 16 App Router and React 19 on Vercel, Tailwind + shadcn/ui, Supabase for Postgres, Auth, and Storage, Vercel AI SDK (`ai` v6) with `@ai-sdk/openai` calling `gpt-4o`, SendGrid for candidate email, LlamaCloud for optional PDF JD extraction, `googleapis` for a per-job Sheet created on publish, a Vercel cron in `vercel.json` hitting `/api/cron/process-scheduled-jobs`, and an optional external video analyzer behind `VIDEO_ANALYSIS_API_URL`.

**Target demo state (specs, not yet in this commit):** swap OpenAI for Anthropic; capture candidate emails in an in-app outbox instead of sending them; remove Sheets and the PDF upload; keep video recording but hide/disable external scoring; optionally generate a LinkedIn job image with Gemini on publish.

---

## 3. Data model

Five product tables, plus `auth.users`. There is no organizations table. Tenancy is "a requisition belongs to one user": `job_requisitions.user_id` references `auth.users`. A people-ops admin can see everything; a hiring manager sees only their own requisitions and the applications on those forms.

```mermaid
erDiagram
  auth_users ||--|| profiles : "id"
  auth_users ||--o{ job_requisitions : "user_id"
  job_requisitions ||--o{ form_schemas : "requisition_id"
  form_schemas ||--o{ applications : "form_schema_id"
  applications ||--o{ scheduled_jobs : "application_id"

  profiles {
    uuid id PK
    text email
    text full_name
    text role
  }
  job_requisitions {
    uuid id PK
    text title
    text department
    text hiring_manager
    text jd_text
    text status
    int salary_min
    int salary_max
    text booking_link
    uuid user_id FK
  }
  form_schemas {
    uuid id PK
    uuid requisition_id FK
    text slug UK
    jsonb schema
    bool is_published
    text sheets_spreadsheet_id
  }
  applications {
    uuid id PK
    uuid form_schema_id FK
    text applicant_email
    text applicant_name
    jsonb responses
    int ai_score
    jsonb ai_reasoning
    text ai_match_tier
    text ranking_status
    text application_status
    text video_token
    text video_url
    jsonb video_analysis
    int video_score
  }
  scheduled_jobs {
    uuid id PK
    text job_type
    uuid application_id FK
    timestamptz scheduled_at
    text status
  }
```

**Requisition status:** `pending` → `form_generated` (when the form is saved) → `published` → `closed`.

**Ranking status** (separate from the pipeline): `pending` → `processing` → `completed` or `failed`.

**Scheduled job status:** `pending` → `running` → `completed` or `failed`. Types in use: `video_request`, `sheets_sync`.

Videos live in a private Supabase Storage bucket, `application-videos`, with a 50 MB limit. The candidate records in the browser for up to 180 seconds.

### Application pipeline

These eight values are the check constraint and the `VALID_STATUSES` list in `src/app/api/applications/[id]/status/route.ts`. The happy path below is what the cron and the UI are built around. The PATCH handler does **not** enforce legal transitions — a signed-in owner or admin can set any of these statuses from any other.

```mermaid
stateDiagram-v2
  [*] --> application_received: candidate submits
  application_received --> video_requested: cron, Top / Good / Average
  application_received --> rejected: cron, Low Fit\nor close requisition\nor manual
  video_requested --> video_submitted: candidate uploads video
  video_submitted --> hm_interview: manual + booking email
  hm_interview --> business_case: manual
  business_case --> chro_interview: manual + CHRO booking email
  chro_interview --> hired: manual
  video_requested --> rejected: manual or close
  video_submitted --> rejected: manual or close
  hm_interview --> rejected: manual or close
  business_case --> rejected: manual or close
  chro_interview --> rejected: manual or close
  hired --> [*]
  rejected --> [*]
```

Salary auto-reject is computed during ranking (`> 10%` over `salary_max`) and shown on the candidate page, but the application route does **not** flip `application_status` to `rejected`. That is a known bug (spec 06). Closing a requisition rejects everyone who is not already hired, but it does not unpublish the form — another known bug.

---

## 4. Key flows

### 4.1 Requisition → AI form generation → publish

```mermaid
sequenceDiagram
  actor HM as Hiring manager
  participant UI as Dashboard wizard
  participant Req as POST /api/requisitions
  participant Gen as POST /api/generate-form
  participant LLM as GPT-4o generateObject
  participant Forms as POST /api/forms
  participant Pub as POST /api/forms/id/publish
  participant DB as Supabase
  participant Sheets as Google Sheets

  HM->>UI: title, dept, split JD, salary, booking link
  UI->>Req: create requisition (status pending)
  Req->>DB: insert job_requisitions (user_id = me)
  UI->>Gen: jdText + jobTitle
  Gen->>LLM: Zod FormSchemaDataSchema
  LLM-->>Gen: fields
  Note over Gen: Post-process: LinkedIn required, salary field, textarea maxLength 1000
  Gen-->>UI: schema
  HM->>UI: review / edit fields
  UI->>Forms: save schema
  Forms->>DB: insert form_schemas (slug, JSON schema)
  Forms->>DB: requisition status = form_generated
  HM->>Pub: Approve and publish
  Pub->>DB: is_published = true, status = published
  Pub->>Sheets: create pipeline spreadsheet (best-effort)
  Pub-->>HM: public /apply/slug URL
```

The JD is split in the UI into "What you'll do" and "What you need", then concatenated into one `jd_text` column before save (`dashboard/requisitions/new/page.tsx`). **Likely reason:** so the ranker can tell responsibilities from qualifications; confirm that was the intent. `/api/generate-form` has no auth check today.

### 4.2 Candidate applies → async ranking in `after()`

```mermaid
sequenceDiagram
  actor C as Candidate
  participant Apply as /apply/slug
  participant Pub as GET /api/public/forms/slug
  participant API as POST /api/applications
  participant DB as Supabase
  participant After as after() triggerRanking
  participant Rank as rankCandidateV2Safe
  participant LLM as GPT-4o generateObject

  C->>Apply: open public form
  Apply->>Pub: load published schema
  Pub->>DB: form_schemas where slug and is_published
  C->>API: name, email, responses, privacy acceptance
  API->>DB: reject if same email already applied to this form
  API->>DB: insert application (ranking_status pending)
  API-->>C: success immediately
  API->>After: keep function alive after the response
  After->>DB: ranking_status = processing
  After->>Rank: JD + responses + fields + budget
  Rank->>LLM: evidence, quotes, polish (no scores)
  LLM-->>Rank: CandidateAnalysisV2
  Rank-->>After: TypeScript computes 70/20/10 score + salary screen
  After->>DB: ai_score, ai_match_tier, ai_reasoning, completed
  After->>DB: Sheets sync if Top Match or Good Fit
  After->>DB: insert scheduled_jobs video_request at now+24h
```

Ranking is one `generateObject` call. If it throws, status becomes `failed` and is only retried if someone calls `/api/ai/rank-candidate` or a re-rank script — there is no automatic retry and no `maxDuration` on this route.

### 4.3 Salary screening (deterministic, after the model returns)

```mermaid
sequenceDiagram
  participant Rank as rankCandidateV2
  participant Screen as screenSalaryExpectation
  participant DB as applications row
  participant UI as Candidate detail page

  Rank->>Screen: responses, form fields, salary_min/max
  Screen->>Screen: find salary field, parse expectation
  alt no field, no value, or no salary_max
    Screen-->>Rank: performed false or "no budget"
  else expectation <= salary_max
    Screen-->>Rank: withinBudget true, autoRejected false
  else over budget by more than 10%
    Screen-->>Rank: autoRejected true
  end
  Rank->>DB: store salaryScreening inside ai_reasoning JSON
  Note over DB: application_status is NOT updated
  UI->>DB: show "Auto-rejected" banner if the flag is set
```

The 10% rule lives in `ranking-v2.ts` (not in `SCORING_CONFIG_V2`). Budget context is only passed when both `salary_min && salary_max` are truthy, so a valid `salary_min = 0` silently skips screening. Both are called out in spec 06.

### 4.4 Video request via `scheduled_jobs` + daily cron

```mermaid
sequenceDiagram
  participant Cron as Vercel cron 08:00 UTC
  participant API as GET /api/cron/process-scheduled-jobs
  participant DB as scheduled_jobs + applications
  participant Mail as SendGrid
  actor C as Candidate

  Cron->>API: Authorization Bearer CRON_SECRET
  API->>DB: pending jobs, scheduled_at <= now, limit 50
  loop each job
    API->>DB: status = running
    alt job_type = video_request and still application_received
      alt tier is Top, Good, or Average
        API->>DB: video_token, status = video_requested
        API->>Mail: video link /video/token (48h expiry)
      else Low Fit
        API->>DB: status = rejected
        API->>Mail: rejection email
      end
      API->>DB: job completed
    else already left application_received
      API->>DB: skip (idempotent), job completed
    end
  end
  C->>API: verify token, signed upload URL, submit
  Note over C,API: video is stored; analyzer is optional
```

The 24-hour delay is real (`Date.now() + 24h`), but the cron is daily, so the email can land well after 24 hours — up to almost 48, if the job becomes due just after 08:00 UTC (03:00 America/Bogota). A design doc in `claudedocs/` planned `*/15 * * * *`; the shipped `vercel.json` is `0 8 * * *`. Failed jobs stay `failed` with no retry. The route sets `maxDuration = 60`.

---

## 5. Critical design decisions

### 5.1 Auditor vs judge (the scoring architecture)

**Decision.** The LLM does not return a score. It extracts JD requirements, classifies evidence (`Strong` / `Moderate` / `Weak` / `None`), and must quote the application. TypeScript then computes the score: text evidence 70%, tool composite 20%, writing polish 10%. Tiers and the Move Forward / Maybe / Pass recommendation are derived from that number. Live path: `src/lib/ai/ranking-v2.ts`, weights in `SCORING_CONFIG_V2` in `src/lib/ai/schemas.ts`.

**Why (in the repo).** `specs/RANKING_AGENT_IMPLEMENTATION.md` calls this "the checklist, not the score." A holistic "78" is unstable and unexplainable. A checklist is auditable, and I can change a weight in code without rewriting a prompt. The V2 plan (`specs/RANKING_AGENT_V2_PLAN.md`) tightened this further after V1 proved gullible (see 5.10). The system prompt literally says "DO NOT assign scores (the system calculates those)."

**Alternatives.** Ask the model for a 0–100 score and a paragraph of reasoning; or a single "hire / no hire" classification; or a learned ranker.

**Trade-offs.** I give up some of the model's "overall feel," and I inherit any mistakes in the classifications. I gain consistency, a recruiter-facing audit trail, and knobs I can change without a prompt rewrite. One honest gap: polish penalties are numbers the model is allowed to choose (`PolishDeductionSchema.penalty`). The config lists suggested deduction amounts, but the calculator just sums whatever the model returns, then floors at 50. So polish is not as deterministic as text evidence.

**At scale.** I would export the scoring functions (today `scripts/test-scoring.ts` reimplements them because they are not exported), put the weights in config, and add an eval set so a weight change is a measured change, not a gut feel.

### 5.2 Structured output with Zod and `generateObject`

**Decision.** Both form generation (`src/app/api/generate-form/route.ts`) and ranking call Vercel AI SDK `generateObject` with a Zod schema, not `JSON.parse` on free-form model text.

**Why (in the repo).** `specs/STRUCTURED_OUTPUTS_IMPLEMENTATION.md` describes the previous pattern: raw OpenAI SDK, markdown fences, `JSON.parse`, silent failures. Structured outputs give a typed object or a typed error (`AI_NoObjectGeneratedError`). I still post-process the form: LinkedIn must be required, a salary field must exist, textareas get `maxLength: 1000`. Product rules live in code, not only in the prompt.

**Alternatives.** Stay on raw JSON mode; use tool calling; write a JSON Schema by hand.

**Trade-offs.** Schema-constrained decoding is more reliable and easier to type, but a too-strict schema (for example V2's `oneSentenceSummary` max 250 characters) can cause `AI_NoObjectGeneratedError`. Temperature is 0.7 for form generation (more variety) and 0.3 for ranking (more consistency).

**At scale.** Keep this. Add retries with a slightly relaxed schema, and log token usage from the SDK response (not done today).

### 5.3 Dynamic form schemas stored as JSON

**Decision.** Each job gets its own form. The schema — field id, type, label, required, options, min/max — is a JSONB column on `form_schemas`. The public apply page renders whatever is in that document. Applications store answers as JSONB `responses` keyed by field id. Candidates do not upload a résumé. This is the "No Resume" thesis in `MVP_CONTEXT.md`.

**Why (in the repo).** Structured answers let the ranker compare like with like, and the form can follow the JD (behavioral questions, skill checkboxes, 1–5 tool scales, required salary). A static form would be a lowest common denominator.

**Alternatives.** One hardcoded form; generate a React tree at build time; store fields as rows in a `form_fields` table; accept PDFs and parse them.

**Trade-offs.** Flexible and fast to ship. Harder to query across jobs ("average salary expectation for engineering roles") without expanding JSON. Field ids are opaque (`field_1`, …), so analytics has to join back to the schema. There is no schema versioning — editing a published form would change the meaning of old responses.

**At scale.** I'd add a `schema_version`, freeze the schema on publish, and extract a few first-class columns (salary expectation, LinkedIn) for reporting. I would not go back to résumés as the primary signal.

### 5.4 Supabase RLS vs service-role route handlers

**Decision.** RLS is enabled on `profiles`, `job_requisitions`, `form_schemas`, and `applications`. Policies say: public can read published forms and insert applications; owners and people-ops admins can read their (or all) rows. In practice, most mutating API routes authenticate with the user client, then do the write with `createAdminClient()` (service role, bypasses RLS) after a hand-rolled ownership check. Public apply, cron, and video token routes use the admin client from the start. Middleware only refreshes the session on `/dashboard`, `/signin`, and `/signup`, so `/apply` and `/video` stay off the auth path (`src/middleware.ts`).

**Why (in the repo).** `src/lib/supabase/server.ts` documents that the service role exists to bypass RLS for admin operations. Requisition GET still uses the user client and relies on RLS; applications GET uses the admin client and filters in the query. `applications` has no UPDATE policy at all, so any status or ranking write through the user client would be blocked — which is why `/api/ai/rank-candidate` (user client) is a risky leftover, and why the live apply path uses the admin client.

**Alternatives.** Pure RLS and never use the service role in request paths; a custom backend with its own authorization layer.

**Trade-offs.** Service-role-after-check is flexible (nested writes, no UPDATE policy to maintain) and easy to get wrong. A missed ownership check is a data leak, and we have some: `send-rejection-emails` with `all_rejected: true` can email every rejected candidate in the database; `reset-video` checks auth but not ownership. The public INSERT policy (`WITH CHECK (true)`) lets anyone insert applications with the anon key and skip the API's duplicate and privacy checks.

**At scale.** Invert the default: service role only for cron, storage signing, and a narrow admin SDK. Put UPDATE/DELETE policies on applications, drop the public insert policy, and share one `assertOwnsApplication` helper (this is spec 02).

### 5.5 Async ranking via `after()` vs a queue

**Decision.** `POST /api/applications` inserts the row and returns success immediately. Ranking runs in Next.js `after()` so the serverless function stays alive after the response (`applications/route.ts`, comment on the `after()` call).

**Why (in the repo).** The comment is explicit: don't make the candidate wait on the model. For an MVP on Vercel, `after()` is a platform primitive — no extra broker.

**Alternatives.** Block the request until ranking finishes; enqueue to Vercel Queues / Workflow, Inngest, or a `scheduled_jobs` row processed by cron; fire-and-forget without `after()` (the function may freeze before the work finishes).

**Trade-offs.** The candidate gets a fast success page, and I didn't operate a queue. But `after()` has no retry, no visibility, no backoff, and this route does not set `maxDuration`. A slow or killed call can leave `ranking_status = 'processing'` forever (spec 06). Errors are only `console.error`.

**At scale.** Move ranking onto a real queue with retries, idempotency keys, and a dead-letter path. Keep `after()` only for genuinely best-effort work. A stale-processing sweep on the daily cron is the short-term fix.

### 5.6 `scheduled_jobs` + daily cron vs a queue or workflow engine

**Decision.** Delayed work is a row in `scheduled_jobs` (`job_type`, `application_id`, `scheduled_at`, status). Vercel Cron calls `/api/cron/process-scheduled-jobs` every day at 08:00 UTC (`vercel.json`). The handler claims up to 50 due jobs, runs them sequentially, and marks them completed or failed. Video-request processing is idempotent: it no-ops if the application has already left `application_received`.

**Why (in the repo).** I needed a 24-hour pause before a video request or a Low Fit rejection, and I wanted to stay a Next.js monolith (loom script; `claudedocs/IMPLEMENTATION-vercel-cron.md`). The table plus a cron is a workflow engine I can see in SQL. The design doc planned every 15 minutes; what shipped is daily.

**Alternatives.** Inngest, Trigger.dev, Vercel Queues / Workflow, a always-on worker, or SendGrid's delayed send (loses the "check tier and status at send time" step).

**Trade-offs.** Simple, inspectable, cheap. Daily granularity makes "24 hours" a 24–48 hour window. The loop is not concurrent, failed jobs are not retried, there is no lease/heartbeat (a timeout mid-job can leave `running`), and if `CRON_SECRET` is unset, `Authorization: Bearer undefined` passes the check.

**At scale.** First, run the cron more often (every 5–15 minutes on a plan that allows it) and add retries with a max-attempts column. Then move this to a real queue or workflow so "email in 24h, then if still waiting, remind" is a durable graph, not a single row type.

### 5.7 A Next.js full-stack monolith vs a separate backend

**Decision.** UI, API routes, cron, and AI agents all live in one Next.js 16 app. This was a deliberate pivot. `MVP_CONTEXT.md`: "Moving from a distributed workflow (Next.js + n8n) to a Next.js Monolith. All AI logic (ranking, filtering, generation) will live inside the application's API routes." Residual n8n mentions in `scripts/` are leftover from the previous Sheets-sync path.

**Why (in the repo).** One deploy, one repo, AI logic next to the product, no orchestration tool to operate for an internal MVP.

**Alternatives.** Keep n8n for ranking and email; a separate Node/Go API; serverless functions in another repo.

**Trade-offs.** Very fast iteration, and the ranking code is reviewable in PRs instead of a workflow canvas. The cost is mixed concerns (public apply, cron, and dashboard in one process), Vercel execution limits, and the `after()` / cron constraints above. Picture generation still lived in n8n and was never brought in-app (spec 08).

**At scale.** Keep the monolith until a workload forces a split — likely the ranking/video workers first, not the CRUD API. I would not go back to n8n as the system of record for hiring decisions.

### 5.8 Supabase as the backend-as-a-service

**Decision.** Postgres, email/password Auth, Storage, and RLS all come from Supabase. Profiles are a table triggered off `auth.users`. Dashboard auth is cookie-based (`@supabase/ssr`).

**Why.** Not written down as a comparison. **Likely reason:** one vendor for database, auth, and file storage, a hosted Postgres I didn't have to run, RLS for a first cut of tenancy, and a short path from a create-next-app scaffold to a working internal tool. Please confirm.

**Alternatives.** Auth.js + a self-hosted Postgres + S3; Clerk or a custom auth service; Firebase.

**Trade-offs.** Excellent for an MVP: I got auth, a private video bucket, and SQL in days. The free tier pauses, migrations are hand-run SQL files in the repo root (not a `supabase/migrations/` history), and the service-role key is powerful — if it ever leaked into the client, RLS would not save us. Signup copies `raw_user_meta_data.role` into `profiles`, so anyone can self-promote to admin with the public anon key.

**At scale.** Move to proper migration tooling, a seeded-only admin role (spec 02/04), and a real org/tenant model. Supabase can still be the database; I would just stop treating it as the authorization layer for every write.

### 5.9 Human in the loop: AI ranks, humans decide

**Decision.** The agent produces a score, a tier, a recommendation, and a checklist. Moving someone to HM interview, business case, CHRO, hired — or rejecting them from the dashboard — is a human action. Emails for interviews and manual rejections fire from that status change (`status/route.ts`). The exception: 24 hours later, the cron auto-requests a video for Top / Good / Average and auto-rejects Low Fit, without a human click.

**Why.** Not a single design doc sentence, but the V2 plan says the point of ranking is to "surface top candidates for video interviews" and "identify who is worth the company's time." **Likely reason:** I wanted AI to save screening time, not to make the hire/no-hire call, and a one-day delay is a cooling-off window so a recruiter can override before a rejection email goes out. Confirm.

**Alternatives.** Fully manual screening; fully automatic pipeline movement; a "require confirmation before any outbound email" flag.

**Trade-offs.** Recruiters stay accountable, and the checklist makes disagreement possible. The Low Fit auto-reject and the (intended) salary auto-reject are the sharp edges — once email is live, those are real candidate messages. Today salary auto-reject is displayed but not applied, which is inconsistent with the UI.

**At scale.** Keep humans on hire/reject. Make auto-reject a queued action with an "undo for N hours" window, and log who (or what) changed every status.

### 5.10 Ranking versioning: V1 → V2

**Decision.** V1 (`src/lib/ai/ranking.ts`) asked the model to mark each JD requirement Fully / Partially / Not Met / Not Mentioned, then scored those labels. V2 (`ranking-v2.ts`) is what production calls (`rankCandidateV2Safe` from the apply route and the rank-candidate endpoint). V1 is still in the repo and is not imported by any runtime path.

**Why (in the repo).** `specs/RANKING_AGENT_V2_PLAN.md`: V1 was "gullible." Checkboxes and self-ratings counted as evidence. A candidate with vague answers and typos could still land in the 80s as a "Good Fit." V2 treats text as the primary signal (70%), combines a tool rating with text quality (20%; rating-only is multiplied by 0.25), and keeps polish as a light deduction (10%, floor 50). Checkboxes are passed to the model labeled "claims only, NOT evidence." Tier cutoffs were lowered (V1 Top Match was 85; V2 is 70) and documented as calibrated toward a mean of 50.

**Alternatives.** Patch V1's prompt ("ignore checkboxes"); add a second "skeptic" model to review V1; start over with a different rubric.

**Trade-offs.** V2 is stricter and closer to "show me receipts," which is what I wanted. It can under-score strong people who write briefly. The two files side by side are useful in a demo — they show I iterated on a failure, not just on a prompt. I did not keep a `ranking_version` column, so I can't tell which rubric produced an old `ai_reasoning` blob.

**At scale.** Add `ranking_version` and the config hash on every result, and never overwrite a historical score without a re-rank record.

### 5.11 PII stripping before the model (bias reduction)

**Decision.** Before the prompt is built, fields whose labels match name / email / phone / LinkedIn / address are dropped (V2 in `ranking-v2.ts`; V1 also dropped photo, gender, age, birth).

**Why (in the repo).** The V1 file heading says "PII FIELD IDENTIFIERS (for bias reduction)." The model should judge evidence, not identity.

**Alternatives.** Send the full application; use a formal anonymization step; two-stage screening with a separate fairness model.

**Trade-offs.** Cheap and the right default. It is regex-on-labels, so a custom field named "About you" can still leak a name, and V2's list is narrower than V1's. Polish scoring can still correlate with non-native English. There is no measured fairness eval.

**At scale.** Expand the strip list, redact inside answer text, and run a periodic bias audit on scores vs. withheld demographic data, if we ever have a lawful reason to hold that data.

### 5.12 Salary screening is a rule, not an LLM judgment

**Decision.** After the model returns, `screenSalaryExpectation` compares the salary field to `salary_max` in TypeScript. Over budget by more than 10% sets `autoRejected: true` on the result. This does not affect the 70/20/10 score.

**Why.** Not written as a decision record. **Likely reason:** budget fit is a fact, not a writing-quality question, so it shouldn't be left to the model and shouldn't be mixed into the match score. Confirm.

**Alternatives.** Fold budget into the score; let the model "consider compensation"; ignore salary until a human reads it.

**Trade-offs.** Clear and testable (there is `scripts/test-salary-screening.ts`). The application path never applies the flag, and `salary_min = 0` skips the screen, so the product doesn't fully match the UI yet.

**At scale.** Put the threshold in `SCORING_CONFIG_V2`, apply the status change, and skip the video-request job when auto-rejected (spec 06).

---

## 6. Honest weaknesses, and how I'd talk about fixing them

These are better as interview answers than as apologies. I found them in the code; several are already in the specs.

**Security holes I would fix before a public URL.** Signup and the `handle_new_user` trigger let anyone become `people_ops_admin` (the trigger reads the role from user metadata; the profiles UPDATE policy has no column restriction). `/api/generate-form` and `/api/extract-pdf` are unauthenticated, so anyone can spend my model budget. The public INSERT policy and the storage policy on `application-videos` are broader than the API intends. Video upload/submit trust a client-supplied `application_id` / `storage_path` instead of the secret `video_token`. `send-rejection-emails` can fan out across tenants. Cron auth accepts `Bearer undefined` if `CRON_SECRET` is unset. **What I'd say:** I would not ship the public demo on this commit. Spec 02 is the hardening plan: lock signups to hiring manager, drop the dangerous policies, auth and rate-limit the AI routes, and bind the video flow to the token.

**No queue, no retries, weak failure modes.** Ranking is `after()` without `maxDuration` or retry. Failed cron jobs stay failed. A job can get stuck in `running`. **What I'd say:** that was the right MVP trade for an internal tool with low volume. The next step is a stale-processing sweep, then a durable queue for ranking and email.

**Cron granularity.** I advertised a 24-hour delay; the clock is a daily cron, so the actual window is 24–48 hours, and a missed cron run is a 24-hour outage. **What I'd say:** I'd tighten the schedule first (the original design was every 15 minutes) before I introduce a new platform.

**Cost controls.** There is no token logging, no per-user or global AI cap, no spend circuit breaker in the app. Form generation and ranking both call `gpt-4o`. **What I'd say:** I'd add usage logging from the AI SDK, a daily call cap, and a hard provider-side budget (Anthropic Console, once we switch). I would not guess a dollar figure I can't measure.

**Observability.** Failures go to `console.error`. There are no traces, no metrics, no alerting if ranking fails or the cron returns 401. **What I'd say:** I'd start with structured logs (application id, job id, token counts, latency) and a cron heartbeat, then traces.

**Evals for ranking quality and bias.** I have scripts that unit-test the math (`scripts/test-scoring.ts`, `test-salary-screening.ts`) and a manual ranking script, but the scoring functions are not exported, and there is no golden set of applications with expected evidence levels, no CI eval, and no bias study. **What I'd say:** the auditor/judge split exists specifically so I *can* eval the two halves separately — classification accuracy vs. the rubric, and score stability given a fixed checklist. Building that harness is the highest-leverage quality work left.

**Other product bugs I'd mention unprompted.** Salary auto-reject is cosmetic. Closing a requisition leaves the public form live. `POST /api/applications` does not check that the form is still published or that the requisition is open.

---

## 7. Scaling: what breaks, and the path

**At roughly 10×** (tens of requisitions, hundreds of applications). The daily cron's `limit 50` and 60-second cap start to matter; a burst of applications can leave rankings stuck; GPT-4o cost becomes visible because every apply is a full `generateObject` with the JD and all answers; analytics and application lists are unfiltered table scans with JSON blobs. Fixes: more frequent cron, `maxDuration` + a retry sweep, cheaper default model (the demo plan is Haiku), list endpoints that select columns and paginate, and a daily AI cap.

**At roughly 100×** (many teams, thousands of applications). `after()` is the wrong primitive. Service-role-after-check authorization will miss a case. JSONB responses get painful to report on. One shared Supabase project with `user_id` on requisitions is not a company account with seats, audit logs, and SSO. The lack of an eval harness means I can't change the rubric safely. Path: a queue or workflow engine (Vercel Queues / Workflow, or equivalent) for ranking and email; rate limits and caching of form generation (same JD shouldn't always re-call the model); an eval harness and `ranking_version`; a real org/tenant model (orgs, memberships, RLS that keys off org, not only user); maybe a read model for reporting. I would still keep the monolith for the product UI and CRUD until a worker or a compliance boundary forces a split.

---

## 8. Likely interviewer questions

**Why didn't you just let the model return a score?**
Because a bare "87" is unstable and I can't defend it to a hiring manager. I had the model extract evidence and quotes, and I compute the 70/20/10 score in TypeScript so the recruiter sees a checklist I can audit and I can change a weight without a prompt rewrite. V1 taught me that if I also let the model treat checkboxes as proof, the number lies.

**How do you think about bias and fairness?**
I strip obvious PII labels before the prompt so the model isn't looking at a name or email. The rubric scores evidence, not "culture fit." That's necessary and not sufficient: V2's strip list is narrower than V1's, polish can punish non-native English, and I don't have a fairness eval yet. If I took this to production I'd measure score distributions on a labeled set and treat polish as a flag, not a gate.

**Why not fine-tune?**
**Likely reason, confirm:** I don't have a large, stable, labeled dataset; I need the weights to stay editable in code; and I need every score to be explainable. Fine-tuning would hide the rubric in weights I can't show a recruiter, and I'd have to re-train every time we change what "good" means. Prompt-plus-deterministic-judge is the better fit until we have eval data that proves a fine-tune wins on a metric we care about.

**What about prompt injection in applications or CVs?**
We don't take CVs, but we do interpolate free-text answers and the JD straight into the prompt. The output is schema-constrained, and I ask for verbatim quotes, but I do not treat that text as untrusted — a candidate could try to talk the auditor into "Strong" evidence. I'd wrap untrusted text in clear delimiters, refuse to follow instructions found inside answers, and verify that every quote actually appears in the response. The schema reduces the blast radius; it doesn't eliminate the risk.

**What's the cost per candidate?**
I cannot give a number from this codebase — we don't log token usage. Each application is currently one `gpt-4o` `generateObject` call (JD + answers + the analysis schema). Form generation is a separate `gpt-4o` call once per requisition. To measure it I'd capture `usage` from the AI SDK on every call, multiply by the model's token prices, and add any retry. That's also how I'd compare Haiku vs Sonnet after the Anthropic switch.

**How do you test LLM outputs?**
The math is testable, and I have a `tsx` script that reimplements the scoring functions and checks them. The model's classifications are not in CI. The way I'd test them is a frozen fixture of applications with expected evidence levels and quotes, then measure agreement and score drift when I change the prompt or the model. Because the judge is code, a classification fixture is enough — I don't have to assert on the final integer separately except as a sanity check.

**Why a Next.js monolith instead of a separate API?**
I started with Next.js plus n8n and deliberately pulled the AI into the app so ranking lived in reviewed TypeScript, not a workflow canvas. For an internal MVP that was the right call: one repo, one deploy, one place to read the scoring rules. I'd extract workers when `after()` and a daily cron stop being honest about delivery guarantees, not before.

**Why `after()` rather than a queue?**
So the candidate isn't staring at a spinner while GPT-4o runs, without me operating a broker. I'll say plainly that it has no retries and can leave a row stuck in `processing`. That's acceptable at demo volume and the first thing I'd replace at 10×.

**What happens if ranking fails or the cron doesn't run?**
The application is already saved; `ranking_status` becomes `failed` or can stay `processing`. There is no automatic retry. If the cron misses a day, video requests and Low Fit rejections wait until the next 08:00 UTC run. I'd add a sweep, alerts on cron health, and a manual "retry ranking" / "send now" path (the dashboard already has a way to resend a video link).

**How is data isolated between users?**
Hiring managers are scoped by `job_requisitions.user_id`; admins see all. Some routes enforce that in the query or with an ownership check; others use the service-role client and a few of those checks are missing. There is no org or workspace table. For a multi-company product I'd add orgs and memberships and make RLS the default for every read and write.

**Why store forms as JSON instead of a fixed schema?**
Because every role needs different questions, and the ranker needs structured answers, not a résumé. JSONB got me a dynamic public form and a dynamic prompt without a migration per field. The cost is weaker cross-job reporting and no schema versioning, which I'd add when we start analyzing fields across requisitions.

**You auto-reject Low Fit after a day. Is that still human-in-the-loop?**
It's a delayed automatic action, not a human click. The delay is the human's chance to intervene, and the checklist is what they'd use. I would not auto-send a rejection in a public demo (the plan is an in-app outbox), and in production I'd want an undo window and a clear audit that the system, not a person, sent it.

---

## 9. A 3-minute talk track

"HireDesk is a small hiring operating system, not just a form generator. A hiring manager pastes a job description — I split it into 'what you'll do' and 'what you need' — and the app turns that into a structured application form. Candidates apply on a public link, no résumé. A ranking agent scores them, and then a delayed job can ask for a video intro and move people through a pipeline.

The whole product is one Next.js app on Vercel. Postgres, auth, and video storage are Supabase. The model is called through the Vercel AI SDK with a Zod schema, so I get a typed object back, not a string I have to parse. Email is SendGrid, and delayed work is a `scheduled_jobs` table plus a daily cron. I used to lean on n8n; I deliberately pulled the AI into the app so the scoring rules live in this repo.

The decision I care most about is how ranking works. I do not ask the model for a score. The model is an auditor: it pulls requirements from the JD, classifies the evidence in the answers, and has to quote the candidate. TypeScript is the judge: 70% text evidence, 20% tool proficiency only when the text backs the self-rating, 10% writing polish. The recruiter sees that checklist, not a black box. I shipped a V1 that treated checkboxes as proof and it over-scored weak applications; V2 is the fix, and both files are still in the repo.

Two other calls I'll flag. I rank in a Next.js `after()` hook so the candidate isn't waiting on the model — the right MVP move, but it has no retries, and at scale I'd put it on a queue. And I keep a human in the loop: the AI ranks, people decide, except for a 24-hour delayed video request or Low Fit rejection. Budget screening is a plain TypeScript rule, not a model judgment — though today the auto-reject flag is shown and not yet applied, which I'd call out as a bug I know about.

If I were taking this from an internal MVP to a public product, I'd harden auth — some routes still trust a service-role client after a manual check, and signup can self-promote to admin — switch the model provider, replace live email with an outbox for the demo, and add an eval harness so the next ranking change is measured. Happy to go deeper on the rubric, the data model, or how I'd evolve the cron into a real workflow."

---

## Appendix: file map

| Area | Where to look |
|---|---|
| Form generation | `src/app/api/generate-form/route.ts`, `src/lib/ai/schemas.ts` (`FormSchemaDataSchema`) |
| Ranking V2 | `src/lib/ai/ranking-v2.ts`, `SCORING_CONFIG_V2` in `src/lib/ai/schemas.ts` |
| Ranking V1 (unused at runtime) | `src/lib/ai/ranking.ts` |
| Apply + `after()` | `src/app/api/applications/route.ts` |
| Status / emails | `src/app/api/applications/[id]/status/route.ts`, `src/lib/email/service.ts` |
| Cron | `vercel.json`, `src/app/api/cron/process-scheduled-jobs/route.ts` |
| Publish + Sheets | `src/app/api/forms/[id]/publish/route.ts`, `src/lib/sheets/sync.ts` |
| Video | `src/app/api/video/*`, `src/components/VideoRecorder.tsx` |
| Auth / RLS | `src/middleware.ts`, `src/lib/supabase/server.ts`, `supabase/migrations/20241126000000_baseline.sql` |
| Schema | `supabase/migrations/` (baseline + follow-on migrations) |
| Types | `src/types/database.ts` |
| Decision write-ups in-repo | `MVP_CONTEXT.md`, `specs/RANKING_AGENT_IMPLEMENTATION.md`, `specs/RANKING_AGENT_V2_PLAN.md`, `specs/STRUCTURED_OUTPUTS_IMPLEMENTATION.md` |
