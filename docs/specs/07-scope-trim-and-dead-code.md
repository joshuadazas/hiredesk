# 07 – Scope trim and dead code removal

**Priority:** P2
**Depends on:** 02 (shared guards), 03 (V1 ranking removal avoids migrating it), 05 (email service). Deleting Sheets also resolves B7 and part of 01.

## Goal
Remove or hide everything outside the agreed demo scope so there are no broken buttons, failing jobs, secrets to configure, or dead code to explain in the Loom: Google Sheets sync, PDF (LlamaCloud) upload, external video scoring, unused V1 ranking, legacy Supabase client, unused endpoints.

## Scope decisions (agreed)
- **Drop** Google Sheets sync and PDF upload.
- **Keep** video recording/upload; **hide/disable** external scoring (legacy employer's Cloud Run analyzer, unusable).

## A. Google Sheets sync: remove
Files and lines (verified):
- Delete `src/lib/sheets/sync.ts` (193 lines; hard-coded Drive folder at L3).
- `src/app/api/forms/[id]/publish/route.ts`: import L3, block L75-85 (`createPipelineSpreadsheet`).
- `src/app/api/applications/route.ts`: import L4; `syncQualifiedToSheets` L143-187; the Sheets branch of `postRankingActions` L121-128 (keep the video scheduling L130-140).
- `src/app/api/applications/[id]/status/route.ts`: import L3; sync block L86-127 and the `sheets_*` selects (keep the email section, only the `form_schemas` select fields that emails need: `job_title`, `job_requisitions(hiring_manager, booking_link)`).
- `src/app/api/cron/process-scheduled-jobs/route.ts`: import L4; `case 'sheets_sync'` L60-62; `processSheetsSync` L150-191. Unknown/legacy `sheets_sync` rows should be marked `completed` with no-op or ignored (they cannot exist in a fresh DB).
- `src/app/api/video/submit/route.ts`: `scheduleSheetsSyncJob` L129-137 and its 3 calls (L82, L109, L126).
- `package.json`: remove `googleapis` (very large dependency).
- Keep DB columns/types (`sheets_*` in `src/types/database.ts:63-146`, baseline migration). Mark deprecated in comments; dropping columns is a later migration.
- Docs: remove from README/CLAUDE.md/`scripts/README.md`.
- Result: B7 (`sheets_sync` jobs failing forever) disappears; `GOOGLE_SERVICE_ACCOUNT_KEY` / `GOOGLE_DRIVE_FOLDER_ID` are not needed.

## B. PDF upload (LlamaCloud): remove
- Delete `src/app/api/extract-pdf/route.ts` (165 lines; no auth; header says DEPRECATED).
- `src/app/dashboard/requisitions/new/page.tsx`: state `pdfFile` L28, `handlePdfUpload` L87-105 (fetch L96), upload card L328-358, copy "paste text or upload PDF" L198, unused `Upload` import L13.
- `src/app/page.tsx:73-75` ("Upload your JD ... Upload a PDF or paste ..."): reword to "Paste your job description".
- `.env.example`: remove `LLAMA_CLOUD_API_KEY`.

## C. Video: keep capture, disable external scoring
- `src/app/api/video/submit/route.ts`: delete `analyzeVideoAndSync`/`MAX_ANALYSIS_RETRIES` and the `VIDEO_ANALYSIS_API_URL` fetch (L4, L61-62, L74-127). After saving `video_url` and status `video_submitted`, return success.
- Delete `src/app/api/admin/reanalyze-videos/route.ts` (96 lines).
- Add `src/config/features.ts`: `export const features = { videoScoring: false }`. UI behind the flag: `dashboard/applications/page.tsx` "Video Score" column (type L66, sort L412-413, header L689, cell L754) and `dashboard/applications/[id]/page.tsx` score/analysis panels inside `VideoAnalysisSection` (L195-250; keep the video player/`video_url` link visible). Keep DB columns `video_score`, `video_analysis` (a future in-app scoring task can reuse them).
- Remove `VIDEO_ANALYSIS_API_URL` from `.env.example` and docs.
- Keep working (do not touch except spec 02/05): `src/app/video/[token]/page.tsx`, `src/components/VideoRecorder.tsx`, `api/video/{upload,submit,verify-token}`.

## D. Dead code
| Item | Evidence | Action |
|---|---|---|
| `src/lib/ai/ranking.ts` (V1, 219 lines) | `rg "ai/ranking'"` is empty (B5) | Delete. Delete its now-unused V1 schemas in `src/lib/ai/schemas.ts` (`MatchStatusSchema` L42, `CriterionAssessmentSchema` L53, `CandidateAnalysisSchema` L70, `SCORING_CONFIG` L82, V1 types L105-107, `CandidateRankingResult` L112) after `rg` confirms no other import. |
| `src/lib/supabase.ts` (legacy client) | superseded by `src/lib/supabase/*` (B6) | Delete after `rg "from '@/lib/supabase'"` shows no importers (importers of `@/lib/supabase/...` are fine). |
| `src/app/api/ai/rank-candidate/route.ts` (157 lines) | no UI caller; updates through the RLS client where `applications` has no UPDATE policy, so persistence is unreliable | Delete (the live path is `POST /api/applications`). |
| `scripts/README.md`, `scripts/re-rank-applications.ts` header | describe the n8n/Sheets flow (outdated) | Rewrite short and accurate. |
| Root `specs/*.md` | legacy employer-era design docs mentioning GPT-4o | Delete or update (`ranking-v2` design doc is useful for the Loom: keep `RANKING_AGENT_V2_PLAN.md` after scrubbing). |
| `jd_file_url` (B10) | column unused | Leave column; remove from types only in a later migration. |

## E. Optional (needs Josh's OK)
- **Analytics for hiring managers**: today admin-only (`api/analytics/route.ts:25`, `dashboard/analytics/page.tsx:59`, navbar link `DashboardLayoutClient.tsx:~95`). Since signups are hiring managers with private workspaces, either (a) leave analytics admin-only (interviewers never see it unless given the admin login), or (b) open it to all signed-in users, scoped to `job_requisitions.user_id = me` unless admin. Recommend (b); ~20 lines in the analytics route (filter the three queries by owner) plus removing the page guard.
- Demo banner on the landing page and signup ("Demo, don't enter real personal data").

## Acceptance criteria
1. `rg -i "googleapis|sheets/sync|extract-pdf|LLAMA|VIDEO_ANALYSIS|reanalyze|rank-candidate|sheets_sync" src scripts package.json .env.example README.md` returns only the deprecated DB column names in `src/types/database.ts` and the baseline migration.
2. Fresh install `npm ci` no longer installs `googleapis`; `npm run build` and `npm run lint` pass with no unused-import warnings from the removed code.
3. Publishing a form, applying, changing status, and submitting a video never create `scheduled_jobs` of type `sheets_sync`.
4. The new-requisition page has no PDF control; landing page copy has no PDF mention.
5. Applications list has no Video Score column and detail page has no score panel; the submitted video is still playable/downloadable by the owner.
6. Candidate can still open `/video/<token>`, record or upload, submit, and see success (flow unchanged).
7. `ls src/lib/ai` shows `ranking-v2.ts`, `schemas.ts`, `models.ts` (+ `guard.ts`), no `ranking.ts`; `src/lib/supabase.ts` gone; build still passes.

## Out of scope
Dropping DB columns/tables, rebuilding video scoring in-app (possible later: transcription + Claude rubric), an n8n replacement.

## Risks
- Several of these files are edited by specs 02/03/05; do 07 last of the cleanup group, or rebase carefully.
- Confirm with `rg` before each deletion; `sync.ts` and `email/service.ts` are imported from the cron, status, bulk-status, publish and applications routes.
