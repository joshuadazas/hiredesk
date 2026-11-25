# WORKFLOW: Rejection Email System + Video Page Cleanup

**Date**: 2026-02-25
**Status**: In Progress

---

## Features

### 1. Auto-send rejection email on status → `rejected`
Wire `sendRejectionEmail` into both status-change routes so the email fires automatically.

**Files**:
- `src/lib/email/service.ts` — update rejection email body with Ontop copy
- `src/app/api/applications/[id]/status/route.ts` — add trigger for `rejected`
- `src/app/api/applications/bulk-status/route.ts` — add trigger for `rejected`

### 2. Manual rejection email trigger (curl)
New endpoint to send (or resend) rejection emails to specific candidates or all rejected ones.

**Files**:
- `src/app/api/applications/send-rejection-emails/route.ts` (NEW)

**Curl usage (after deployment)**:
```bash
# Send to specific candidates
curl -X POST https://<domain>/api/applications/send-rejection-emails \
  -H "Content-Type: application/json" \
  -H "Cookie: <session-cookie>" \
  -d '{"ids": ["<application-id-1>", "<application-id-2>"]}'

# Send to ALL candidates currently with status=rejected
curl -X POST https://<domain>/api/applications/send-rejection-emails \
  -H "Content-Type: application/json" \
  -H "Cookie: <session-cookie>" \
  -d '{"all_rejected": true}'
```

### 3. Fix contact email in all email templates
Replace all "reply to this email" references with:
> "Please do not reply to this email — for any issues, contact us at hr@getontop.com"

**Files**:
- `src/lib/email/service.ts` — 3 occurrences (video request, hm interview, chro interview)

### 4. Video page: upload-only + clearer requirements
- Remove "Record Video" option and the choose screen
- Go directly to upload state on page load (after token verify)
- Clarify requirements: format, size, length, content guidance
- Remove `VideoRecorder` import and `record`/`choose` states

**Files**:
- `src/app/video/[token]/page.tsx`

---

## New Rejection Email Copy

```
Hi [name],

Thank you for taking the time to go through our process and for the energy
you put into your application. We truly appreciate the effort and the
thoughtfulness you showed along the way.

It was great getting to know you, and we're grateful you considered being
part of Ontop.

Wishing you the best in what's ahead.

The Ontop Team
```

---

## Implementation Order

1. `email/service.ts` — update rejection copy + fix contact references
2. `[id]/status/route.ts` — wire auto rejection email
3. `bulk-status/route.ts` — wire auto rejection email
4. `send-rejection-emails/route.ts` — new manual trigger endpoint
5. `video/[token]/page.tsx` — upload-only + requirements cleanup
