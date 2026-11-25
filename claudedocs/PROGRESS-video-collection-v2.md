# Video Collection V2 - Implementation Progress

**Date**: 2026-02-06
**Status**: Backend Complete, Frontend Pending
**Deployed**: https://people-ops-ai.vercel.app/

---

## Completed (Backend)

### Files Created (8)
| File | Purpose |
|------|---------|
| `supabase-video-v2-migration.sql` | DB migration (applied) |
| `vercel.json` | Cron config: daily at 8 AM UTC |
| `src/lib/email/service.ts` | SendGrid: video request + rejection emails |
| `src/lib/sheets/sync.ts` | Google Sheets: per-job spreadsheet creation + row sync |
| `src/app/api/cron/process-scheduled-jobs/route.ts` | Cron handler for video_request + sheets_sync jobs |
| `src/app/api/video/verify-token/[token]/route.ts` | Token verification with 48h expiry |
| `src/app/api/video/upload/route.ts` | Signed upload URL generation (client uploads directly to Supabase) |
| `src/app/api/video/submit/route.ts` | Video submission + background analysis + sheets sync scheduling |

### Files Modified (4)
| File | Changes |
|------|---------|
| `src/types/database.ts` | New columns, `ApplicationStatus`, `VideoAnalysisResult`, `ScheduledJob` types |
| `src/app/api/applications/route.ts` | Post-ranking: sheets sync (Top Match/Good Fit) + video request scheduling (24h) |
| `src/app/api/forms/[id]/publish/route.ts` | Creates Google Spreadsheet on publish, stores `sheets_spreadsheet_id` |
| `package.json` | Added `@sendgrid/mail`, `googleapis` |

### Database Changes (Applied)
- `applications`: `video_token`, `video_request_sent_at`, `video_url`, `video_analysis`, `video_score`, `sheets_sync_status`, `sheets_row_id`, `application_status`
- `form_schemas`: `sheets_spreadsheet_id`
- New table: `scheduled_jobs` (id, job_type, application_id, scheduled_at, executed_at, status, error_message)
- New storage bucket: `application-videos` (50MB limit)

### Environment Variables (Set in Vercel)
```
CRON_SECRET
SENDGRID_API_KEY
SENDGRID_FROM_EMAIL
GOOGLE_SERVICE_ACCOUNT_KEY (full JSON, single line)
VIDEO_ANALYSIS_API_URL=https://video-talent-analyzer-576128889024.us-central1.run.app/analyze
```

---

## Testing Results

| Test | Status | Notes |
|------|--------|-------|
| Publish form → Spreadsheet created | ✅ | In Shared Drive folder |
| Application submit → Ranking + Sheets sync + Job scheduled | ✅ | Top Match/Good Fit only sync to Sheets |
| Cron → Video request email | ✅ | Sent to Top Match/Good Fit |
| Cron → Rejection email | ✅ | Sent to Average/Low Fit |
| Video token verification | ✅ | 48h expiry enforced |
| Video upload (signed URL) + submit + analysis | ✅ | `pronunciation_metrics.Overall` → `video_score` |

---

## Issues Encountered & Solutions

| Issue | Root Cause | Solution |
|-------|-----------|----------|
| Invalid JSON parsing | Partial service account JSON pasted | Paste full JSON file contents |
| Sheets API 403 on `spreadsheets.create` | Google removed service account permission for this endpoint | Use Drive API `files.create` with `mimeType: spreadsheet` |
| Shared Drive folder 404 | Drive API can't see Shared Drive by default | Add `supportsAllDrives: true` to API call |
| Vercel 4.5MB payload limit | Video files too large for serverless functions | Signed upload URLs — client uploads directly to Supabase Storage |
| Wrong video_score mapping | API returns `pronunciation_metrics.Overall`, code looked for `score` | Fixed to `analysis.pronunciation_metrics?.Overall` |
| Cron too frequent for Hobby plan | Hobby plan allows 1 cron/day max | Changed from `*/15 * * * *` to `0 8 * * *` |

---

## Not Implemented (Frontend)

These were explicitly scoped out of the backend-only implementation:

1. **Video Submission UI Page** (`/video-submit/[token]/page.tsx`) — public page where candidates record/upload video after clicking email link
2. **VideoRecorder Component** — browser-based video recording widget
3. **Dashboard UI Enhancements** — new columns for AI Score, Segment, Video Status, Sheets Sync

### Critical Blocker
The video request email links to `/video/{token}` which doesn't exist yet. The video submission UI must be built before the email flow works end-to-end for real applicants.

---

## Architecture Summary

```
Form Published
    ↓
Google Spreadsheet created ("Hiring Pipeline - [Job Title]")
    ↓
Application Submitted
    ↓
Background AI Ranking (~1 min)
    ↓
┌────────────────────────────┬──────────────────────────┐
│ Top Match / Good Fit       │ Average / Low Fit        │
├────────────────────────────┼──────────────────────────┤
│ ✅ Sync to Sheets (now)    │ ❌ No Sheets sync        │
│ ⏳ Wait 24h                │ ⏳ Wait 24h              │
│ 📧 Video request email     │ 📧 Rejection email       │
├────────────────────────────┤                          │
│ Video Submitted            │                          │
│   ↓                        │                          │
│ Video AI Analysis          │                          │
│   ↓                        │                          │
│ 🔄 Update Sheets row      │                          │
│   (add Video Score)        │                          │
└────────────────────────────┴──────────────────────────┘
```

### Video Upload Flow (Signed URL)
```
Client → POST /api/video/upload {application_id}     → Get signed URL + storage_path
Client → PUT signed_url (video binary)               → Direct to Supabase Storage
Client → POST /api/video/submit {application_id, storage_path} → Trigger analysis + sheets sync
```
