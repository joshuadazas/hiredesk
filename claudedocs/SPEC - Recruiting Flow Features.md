# Specification: Recruiting Flow Features

**Date**: 2026-02-15
**Status**: Draft
**Source**: [Triggers - Recruiting Flow.md](./Triggers%20-%20Recruiting%20Flow.md)

---

## Overview

Three feature requests to align the HireDesk MVP with the recruiting flow triggers document:

| # | Feature | Priority | Complexity |
|---|---------|----------|------------|
| 1 | Rename `pending_review` → `application_received` | High | Low |
| 2 | Full-page AI Reasoning detail view | Medium | Medium |
| 3 | Booking link in requisition wizard + interview scheduling emails | High | Medium |

---

## Feature 1: Rename Application Status `pending_review` → `application_received`

### Problem
The triggers document defines the initial state as **"Application Received"**, but the codebase uses `pending_review`. This misalignment causes confusion between the recruiting flow documentation and the actual system behavior.

### Solution
Rename the `pending_review` enum value to `application_received` across the entire codebase and database.

### Database Migration

```sql
-- File: supabase-status-rename-migration.sql

-- Rename application_status value: pending_review -> application_received
UPDATE applications
SET application_status = 'application_received'
WHERE application_status = 'pending_review';

-- If a CHECK constraint exists on application_status, update it:
-- ALTER TABLE applications DROP CONSTRAINT IF EXISTS applications_application_status_check;
-- ALTER TABLE applications ADD CONSTRAINT applications_application_status_check
--   CHECK (application_status IN (
--     'application_received', 'video_requested', 'video_submitted',
--     'hm_interview', 'business_case', 'chro_interview', 'rejected', 'hired'
--   ));
```

### Code Changes

| File | Line(s) | Change |
|------|---------|--------|
| `src/types/database.ts` | 185 | `'pending_review'` → `'application_received'` in `ApplicationStatus` type |
| `src/app/dashboard/applications/page.tsx` | 81 | `STATUS_STYLES` key: `application_received: { bg: 'bg-gray-100', text: 'text-gray-600', label: 'Application Received' }` |
| `src/app/dashboard/applications/page.tsx` | 176 | `ALL_STATUSES[0]` → `'application_received'` |
| `src/app/dashboard/applications/page.tsx` | 368 | Sort order map key: `application_received: 2` |
| `src/app/dashboard/applications/page.tsx` | 531 | Filter option: `<option value="application_received">Application Received</option>` |
| `src/app/api/applications/[id]/status/route.ts` | 7 | `VALID_STATUSES[0]` → `'application_received'` |
| `src/app/api/cron/process-scheduled-jobs/route.ts` | 112 | Idempotency check: `!== 'application_received'` |

### Updated Type Definition

```typescript
export type ApplicationStatus =
  | 'application_received'  // renamed from 'pending_review'
  | 'video_requested'
  | 'video_submitted'
  | 'hm_interview'
  | 'business_case'
  | 'chro_interview'
  | 'rejected'
  | 'hired'
```

### Risks
- **Migration order matters**: SQL migration must run before deploying code changes
- **Low risk**: Simple find-and-replace with no logic changes

---

## Feature 2: Full-Page AI Reasoning Detail View

### Problem
The current AI reasoning display is an inline expandable row in the applications table. It's cramped and doesn't do justice to the rich assessment data the AI produces (per-criterion evidence, reasoning, scores).

### Solution
Create a dedicated detail page at `/dashboard/applications/[id]` with comprehensive, visually rich presentation of AI reasoning and video analysis.

### New API Endpoint

**`GET /api/applications/[id]`**

| Field | Value |
|-------|-------|
| Auth | Required (hiring_manager or people_ops_admin) |
| Ownership | HM can only view applications for their own requisitions |
| Response | Full application row with joined `form_schemas` and `job_requisitions` data |

**File**: `src/app/api/applications/[id]/route.ts`

**Auth pattern**: Same as the sibling `status/route.ts` — authenticate via `createClient()`, check role via profiles, verify HM ownership through form_schemas → job_requisitions join.

**Query**:
```sql
SELECT *, form_schemas!inner(
  job_title, department, slug, requisition_id,
  job_requisitions!inner(user_id, hiring_manager)
)
FROM applications
WHERE id = :id
```

### New Page: `/dashboard/applications/[id]`

**File**: `src/app/dashboard/applications/[id]/page.tsx`
**Type**: Client component (`'use client'`)

#### Layout Structure

```
+---------------------------------------------------------------+
| ← Back to Applications                                        |
+---------------------------------------------------------------+
| [Avatar]  Candidate Name                    Status: [Badge]   |
|           email@example.com                                    |
|           Applied: Feb 10, 2026 | Position: Senior Engineer   |
+---------------------------------------------------------------+
|                                                                |
| +---------------------------+  +-----------------------------+ |
| |   AI SCORE OVERVIEW       |  |   REQUIREMENTS BREAKDOWN    | |
| |                           |  |                             | |
| |      [Circular Ring]      |  |  Critical: ████████░░ 4/5  | |
| |          85/100           |  |  Nice-to-Have: ██████░░ 3/4 | |
| |       "Top Match"         |  |                             | |
| |                           |  |  Summary:                   | |
| |                           |  |  "Strong candidate with..." | |
| +---------------------------+  +-----------------------------+ |
|                                                                |
| REQUIREMENT ASSESSMENTS                                        |
| +-------------------+ +-------------------+ +-----------------+|
| | ✅ 5+ years exp   | | ⚠️ React skills  | | ❌ AWS cert     ||
| | Critical          | | Critical          | | Nice to Have    ||
| | Evidence: "States | | Evidence: "Ment-  | | Evidence: "No   ||
| | 7 years in..."    | | ions React but..." | | mention of..."  ||
| | Reasoning: "..."  | | Reasoning: "..."  | | Reasoning: "..."|
| +-------------------+ +-------------------+ +-----------------+|
|                                                                |
| VIDEO ANALYSIS (if available)                                  |
| +------------+------------+------------+------------+          |
| |  Overall   | Communic.  | Confidence | Relevance  |          |
| |    78      |    82      |    71      |    80      |          |
| +------------+------------+------------+------------+          |
| Summary: "Candidate demonstrates strong communication..."      |
| Flags: [Short Duration] [Background Noise]                     |
| [Watch Video →]                                                |
+---------------------------------------------------------------+
```

#### Visual Components

**Circular Score Ring** (SVG-based):
- Animated ring that fills proportionally to score
- Color: green >= 75, amber >= 50, red < 50
- Score number centered, tier badge below

**Progress Bars** for requirements:
- Visual bars showing met/total ratio
- Separate bars for Critical and Nice-to-Have

**Assessment Cards**:
- Status icon per card: CheckCircle2 (green/Fully Met), AlertCircle (amber/Partially Met), XCircle (red/Not Met), HelpCircle (gray/Not Mentioned)
- Importance badge: red-tinted for Critical, gray for Nice to Have
- Evidence and Reasoning as text sections within each card

**Video Analysis Section**:
- 4-column score grid matching existing inline design
- Summary, flags as amber badges, Watch Video external link

#### Navigation Change

The Eye button in the applications table (`src/app/dashboard/applications/page.tsx:640`) changes from an inline expand toggle to a `<Link>` navigation:

```tsx
// Before: <button onClick={() => setExpandedRow(...)}>
// After:
<Link href={`/dashboard/applications/${app.id}`}>
  <Eye className="w-4 h-4" />
</Link>
```

The inline expanded row (lines 655-833) and `expandedRow` state (line 265) are removed.

### Design Tokens

| Element | Value |
|---------|-------|
| Primary color | `#4F46E5` (indigo) |
| Score ≥ 75 | `emerald-600` / `emerald-50` |
| Score ≥ 50 | `amber-600` / `amber-50` |
| Score < 50 | `red-600` / `red-50` |
| Tier badges | Reuse `TIER_STYLES` from applications page |
| Card style | `bg-white rounded-xl border border-gray-200 shadow-sm` |

---

## Feature 3: Booking Link + Interview Scheduling Emails

### Problem
The recruiting flow (steps 4 and 6) requires sending interview scheduling emails with Calendly links when candidates transition to "HM Interview" and "CHRO Interview" statuses. Currently, no booking link is captured during requisition creation, and no emails are sent on these transitions.

### Solution

#### 3A. Database: Add `booking_link` column

```sql
-- File: supabase-booking-link-migration.sql

ALTER TABLE job_requisitions
ADD COLUMN IF NOT EXISTS booking_link text;

COMMENT ON COLUMN job_requisitions.booking_link
IS 'Calendly or scheduling link for hiring manager interviews';
```

#### 3B. Type Update

**File**: `src/types/database.ts`

Add to `job_requisitions` types:
- `Row`: `booking_link: string | null`
- `Insert`: `booking_link?: string | null`
- `Update`: `booking_link?: string | null`

#### 3C. Requisition Creation Wizard

**File**: `src/app/dashboard/requisitions/new/page.tsx`

**Form state addition**:
```typescript
const [formData, setFormData] = useState({
  // ... existing fields
  booking_link: '',  // NEW - optional
})
```

**UI placement**: Below Hiring Manager field, above Salary Range.

```
+------------------------------------------+
| Booking Link (optional)                  |
| 🔗 [ https://calendly.com/manager/30min ] |
| Calendly or scheduling link for          |
| candidate interviews                     |
+------------------------------------------+
```

- `type="url"` input with Link icon
- NOT included in `isFormValid` (optional field)
- Sent as `booking_link: formData.booking_link || null` in POST body

**API route** (`src/app/api/requisitions/route.ts`):
- Destructure `booking_link` from request body
- Include in Supabase `.insert()` call

#### 3D. Email Service: Two New Functions

**File**: `src/lib/email/service.ts`

**Function 1: `sendInterviewSchedulingEmail`**

```typescript
export async function sendInterviewSchedulingEmail(
  application: { applicant_name: string; applicant_email: string },
  jobTitle: string,
  hiringManagerName: string,
  bookingLink: string
): Promise<void>
```

| Field | Value |
|-------|-------|
| Subject | "Interview invitation: {jobTitle}" |
| Content | HM name, booking link as CTA button |
| Instruction | "Please schedule within 5 business days" |
| CTA color | `#4F46E5` (matches app primary) |

**Function 2: `sendChroInterviewEmail`**

```typescript
export async function sendChroInterviewEmail(
  application: { applicant_name: string; applicant_email: string },
  jobTitle: string,
  bookingLink: string
): Promise<void>
```

| Field | Value |
|-------|-------|
| Subject | "Final interview: {jobTitle} - CHRO Meeting" |
| Content | Congratulations message, CHRO meeting context, booking link CTA |
| Instruction | "Please schedule within 3 business days" |

Both follow existing SendGrid + inline HTML email pattern from `sendVideoRequestEmail` and `sendRejectionEmail`.

#### 3E. CHRO Booking Link Configuration

The CHRO booking link is a **system-wide setting** (same CHRO for all positions), stored as an environment variable:

```
CHRO_BOOKING_LINK=https://calendly.com/chro/interview
```

#### 3F. Status Change Email Triggers

**File**: `src/app/api/applications/[id]/status/route.ts`

**Extended query** (existing query at line 86-94 needs expanded join):

```sql
SELECT applicant_name, applicant_email, responses, ai_score, ai_match_tier,
       video_score, application_status, sheets_row_id,
       form_schemas!inner(
         sheets_spreadsheet_id, job_title,
         job_requisitions!inner(booking_link, hiring_manager)
       )
FROM applications WHERE id = :id
```

**Trigger logic** (after existing Sheets sync block):

```
IF new status = 'hm_interview' AND booking_link exists:
  → sendInterviewSchedulingEmail(applicant, jobTitle, hiringManager, bookingLink)

IF new status = 'chro_interview' AND CHRO_BOOKING_LINK env exists:
  → sendChroInterviewEmail(applicant, jobTitle, chroBookingLink)
```

Both wrapped in try/catch — email failure must NOT block the status update.

### Trigger Flow Diagram

```
User changes status in UI (StatusSelect component)
  → PATCH /api/applications/[id]/status
    → Update application_status in DB
    → Sync to Google Sheets (existing)
    → NEW: Check if hm_interview → send HM interview email
    → NEW: Check if chro_interview → send CHRO interview email
    → Return { success: true }
```

---

## Files Summary

### New Files (4)

| File | Purpose |
|------|---------|
| `supabase-status-rename-migration.sql` | DB migration for status rename |
| `supabase-booking-link-migration.sql` | DB migration for booking_link column |
| `src/app/api/applications/[id]/route.ts` | GET endpoint for single application |
| `src/app/dashboard/applications/[id]/page.tsx` | Full-page AI reasoning detail view |

### Modified Files (7)

| File | Features |
|------|----------|
| `src/types/database.ts` | F1: rename status, F3: add booking_link type |
| `src/app/dashboard/applications/page.tsx` | F1: rename status refs, F2: Eye→Link navigation, remove inline expansion |
| `src/app/api/applications/[id]/status/route.ts` | F1: rename status, F3: email triggers |
| `src/app/api/cron/process-scheduled-jobs/route.ts` | F1: rename status idempotency check |
| `src/app/dashboard/requisitions/new/page.tsx` | F3: booking_link form field |
| `src/app/api/requisitions/route.ts` | F3: accept and store booking_link |
| `src/lib/email/service.ts` | F3: two new email functions |

### Environment Variables (New)

| Variable | Purpose | Required |
|----------|---------|----------|
| `CHRO_BOOKING_LINK` | Calendly URL for CHRO interviews | Optional (emails silently skip if not set) |

---

## Implementation Order

```
Phase 1 (can be parallel):
├── Feature 1: Status rename (migration + code)
├── Feature 3A: booking_link DB migration
└── Feature 3B: booking_link type update

Phase 2 (depends on Phase 1):
├── Feature 3C: Wizard UI for booking link
├── Feature 3D: Email service functions
└── Feature 2: API endpoint for single application

Phase 3 (depends on Phase 2):
├── Feature 2: Detail page UI
└── Feature 3E: Status change email triggers

Phase 4: Verification
└── Build check + manual testing
```

---

## Verification Checklist

- [ ] `npm run build` passes with no TypeScript errors
- [ ] No remaining references to `pending_review` in codebase
- [ ] SQL migrations run successfully against Supabase
- [ ] Booking link field visible in `/dashboard/requisitions/new`
- [ ] Booking link saved and retrievable from `job_requisitions`
- [ ] Eye icon in applications table navigates to `/dashboard/applications/[id]`
- [ ] Detail page renders AI score ring, assessments, and video analysis
- [ ] Status change to `hm_interview` triggers interview email (with booking link)
- [ ] Status change to `chro_interview` triggers CHRO email (with env var)
- [ ] Email failures do not block status updates
