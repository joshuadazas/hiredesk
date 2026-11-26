# 06 – Bug fixes (salary auto-reject, close unpublishes form, budget check)

**Priority:** P1
**Depends on:** 05 (rejection email goes through the outbox service), 02 (published/closed check in `POST /api/applications`). Can be coded earlier, but merge after those to avoid conflicts in `applications/route.ts`.

## Goal
Fix the pipeline bugs that make the demo behave differently from what the UI promises.

## Bugs

### B1. Salary auto-reject is displayed but never applied
- `screenSalaryExpectation` (`src/lib/ai/ranking-v2.ts:277-352`) sets `autoRejected = !withinBudget && overBudgetPercentage > 10` (L~334).
- `triggerRanking` (`src/app/api/applications/route.ts:11-109`) saves the score and calls `postRankingActions(..., result.data.tier)` (L108); it never reads `result.data.salaryScreening.autoRejected`. The detail page shows "Auto-rejected: exceeds budget by more than 10%" (`dashboard/applications/[id]/page.tsx:~541-558`) while the status stays `application_received`, and the candidate still gets a video request.
- **Fix:** after saving the ranking (L92-105) and before `postRankingActions`: if `autoRejected`, update `application_status='rejected'` (guard `.eq('application_status','application_received')`), send the rejection email via the service (spec 05), **do not** schedule a `video_request` job, and return. Move the 10 into `SCORING_CONFIG_V2.salary.autoRejectOverBudgetPct` (default 10) so it is configurable in one place. UI text: "Auto-rejected" now matches reality; also show it as a status badge via the existing `rejected` style.
- Cron safety net: `processVideoRequest` already skips non-`application_received` apps; keep it.
- Past data: none in a fresh deployment (seed has a case, spec 04).

### B3. Closing a requisition leaves the form open
- `api/requisitions/[id]/close/route.ts:97-103` sets `job_requisitions.status='closed'` and rejects candidates, but `form_schemas.is_published` stays `true`; `api/public/forms/[slug]/route.ts:13-18` only filters on `is_published`; `POST /api/applications` accepts submissions.
- **Fix (three layers):** (1) in the close route, after the status update: `update form_schemas set is_published=false where requisition_id = id`. (2) `GET /api/public/forms/[slug]`: join the requisition and return 404/410 with `{ closed: true }` if `status='closed'`. (3) `POST /api/applications`: same check (spec 02 C.5 adds it; keep one shared helper `getOpenForm(formSchemaId)` in `src/lib/forms/open-form.ts`). Apply page (`apply/[slug]/page.tsx`): render "This position is no longer accepting applications" on 410 instead of the generic not-found.
- `POST /api/forms/[id]/publish` (`publish/route.ts:59-73`) must refuse (409) when the requisition is `closed` (otherwise publishing re-opens the form and then sets status back to `published`). Check `PATCH /api/requisitions/[id]` for a status field that could reopen; if so, forbid `closed → published` there too.

### B14. Budget ignored when `salary_min` is 0 (new)
- `applications/route.ts:76-79`: `budgetContext` is built only when `salary_min && salary_max`; a requisition with `salary_min = 0` (valid per the DB check `salary_min <= salary_max`) silently skips screening. Screening only uses `salary_max` (inside `screenSalaryExpectation`).
- **Fix:** build `budgetContext` when `salary_max > 0`. Same pattern at `scripts/re-rank-applications.ts:179`, `scripts/batch-rank-applications.ts:148` and `api/ai/rank-candidate/route.ts:109` (the last is deleted in 07). Also `requisitions/new/page.tsx:60` only validates the UI range; leave.

### B15. Ranking can be killed mid-flight (new)
- Ranking runs in `after()` (`applications/route.ts:315-321`) with no `maxDuration`, so a slow model call can be cut by the platform and leave `ranking_status='processing'` forever.
- **Fix:** `export const maxDuration = 60` in `applications/route.ts` (spec 02 adds it; keep one). Add a stale-processing sweep to the daily cron: set `ranking_status='failed'` where `processing` for > 15 min. (A "retry ranking" button is out of scope.)

## Files affected
`src/lib/ai/ranking-v2.ts`, `src/lib/ai/schemas.ts` (`SCORING_CONFIG_V2`), `src/app/api/applications/route.ts`, `src/app/api/requisitions/[id]/close/route.ts`, `src/app/api/requisitions/[id]/route.ts` (check only), `src/app/api/forms/[id]/publish/route.ts`, `src/app/api/public/forms/[slug]/route.ts`, `src/app/apply/[slug]/page.tsx`, `src/app/api/cron/process-scheduled-jobs/route.ts` (sweep), `src/app/dashboard/applications/[id]/page.tsx` (copy only).

## Acceptance criteria
1. Apply with a salary expectation > `salary_max` by 11%: after ranking, `application_status='rejected'`, one rejection outbox row, **no** `scheduled_jobs` row of type `video_request`. At exactly 10% over: not rejected, normal flow. Within budget: normal flow.
2. Requisition with `salary_min=0, salary_max=3000` and an expectation of 4000 is flagged over budget (screening performed).
3. Closing a requisition: `form_schemas.is_published` becomes `false`; `GET /api/public/forms/<slug>` returns 404/410; `POST /api/applications` for that form returns 410 and inserts nothing; the apply page shows the closed message.
4. `POST /api/forms/<id>/publish` on a form of a closed requisition returns 409 and does not change the requisition status.
5. A ranking stuck in `processing` for > 15 min is marked `failed` after the next cron run (manual: backdate `created_at`, call the cron route with the secret).
6. Seeded over-budget candidate (spec 04) appears as `rejected` in the dashboard. `npm run build` and `npm run lint` pass.

## Out of scope
Changing tier thresholds, re-ranking existing rows, a "reopen requisition" feature, retry button for failed rankings.

## Risks
- Auto-reject sends a rejection email immediately (in outbox mode just a captured row); in real-delivery mode this is a user-visible behaviour change versus today. Confirm with Josh that this is the intended product behaviour (the UI text implies yes).
