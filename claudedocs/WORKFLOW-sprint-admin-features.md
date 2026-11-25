# Implementation Workflow — Admin Features Sprint

**Date**: 2026-02-24
**Scope**: 6 features + branding update
**Primary files touched**: ~8 files total

---

## Pre-confirmed facts

- **CASCADE confirmed**: Deleting a `job_requisition` auto-cascades → `form_schemas` → `applications` → `scheduled_jobs`. No manual sequential deletes needed.
- **CHRO booking link**: Already wired via `process.env.CHRO_BOOKING_LINK`. No code change needed — just set the env var in Vercel.
- **Business Case trigger**: No trigger exists in code today. This item is a no-op — confirmed and documented.

---

## Environment Variable (do first, no deploy needed)

**Vercel → Settings → Environment Variables**

```
CHRO_BOOKING_LINK=https://calendly.com/vforero-ontop/interview
```

Redeploy after adding. This unlocks CHRO interview emails immediately with no code change.

---

## Phase 1 — Backend (all independent, implement in parallel)

### 1.1 — Auto-reject only "Low Fit"

**File**: `src/app/api/cron/process-scheduled-jobs/route.ts`
**Lines**: 119–147

**Change**: One line. Extend the `if` condition to include `'Average'` in the video request branch:

```typescript
// BEFORE
if (tier === 'Top Match' || tier === 'Good Fit') {
  // send video request
} else {
  // reject — catches Average + Low Fit ← wrong
}

// AFTER
if (tier === 'Top Match' || tier === 'Good Fit' || tier === 'Average') {
  // send video request
} else {
  // only 'Low Fit' reaches here
}
```

**Side effect**: Average candidates will now enter the video screening pipeline instead of being auto-rejected.

---

### 1.2 — DELETE endpoint for requisitions

**File**: `src/app/api/requisitions/[id]/route.ts`
**Action**: Add `DELETE` export after the existing `PATCH`

```typescript
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  if (profile?.role !== 'people_ops_admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { id } = await params
  const adminClient = createAdminClient()

  const { error } = await adminClient
    .from('job_requisitions')
    .delete()
    .eq('id', id)

  if (error) {
    return NextResponse.json({ error: 'Failed to delete requisition' }, { status: 500 })
  }

  return NextResponse.json({ success: true })
}
```

**Cascade chain** (automatic, no code needed):
`job_requisitions` → `form_schemas` → `applications` → `scheduled_jobs`

---

### 1.3 — Bulk status update endpoint

**New file**: `src/app/api/applications/bulk-status/route.ts`

```typescript
import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { sendInterviewSchedulingEmail, sendChroInterviewEmail } from '@/lib/email/service'
import type { ApplicationStatus } from '@/types/database'

const VALID_STATUSES: ApplicationStatus[] = [
  'application_received', 'video_requested', 'video_submitted',
  'hm_interview', 'business_case', 'chro_interview', 'rejected', 'hired',
]

export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  const role = profile?.role
  if (role !== 'people_ops_admin' && role !== 'hiring_manager') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { ids, status } = await request.json() as { ids: string[], status: string }

  if (!ids?.length) {
    return NextResponse.json({ error: 'No application IDs provided' }, { status: 400 })
  }
  if (!VALID_STATUSES.includes(status as ApplicationStatus)) {
    return NextResponse.json({ error: 'Invalid status' }, { status: 400 })
  }

  const adminClient = createAdminClient()

  // If hiring_manager, verify all apps belong to their requisitions
  if (role === 'hiring_manager') {
    const { data: apps } = await adminClient
      .from('applications')
      .select('id, form_schemas!inner(job_requisitions!inner(user_id))')
      .in('id', ids)

    const unauthorized = (apps || []).some((app: any) =>
      app.form_schemas?.job_requisitions?.user_id !== user.id
    )
    if (unauthorized) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
  }

  const { error: updateError } = await adminClient
    .from('applications')
    .update({ application_status: status })
    .in('id', ids)

  if (updateError) {
    return NextResponse.json({ error: 'Failed to update statuses' }, { status: 500 })
  }

  // Fire email triggers for interview statuses (best-effort, don't fail the batch)
  if (status === 'hm_interview' || status === 'chro_interview') {
    const { data: apps } = await adminClient
      .from('applications')
      .select(`
        applicant_name, applicant_email,
        form_schemas!inner(job_title, job_requisitions!inner(hiring_manager, booking_link))
      `)
      .in('id', ids)

    const emailPromises = (apps || []).map(async (app: any) => {
      const formSchema = app.form_schemas
      if (status === 'hm_interview' && formSchema?.job_requisitions?.booking_link) {
        return sendInterviewSchedulingEmail(
          { applicant_name: app.applicant_name, applicant_email: app.applicant_email },
          formSchema.job_title,
          formSchema.job_requisitions.hiring_manager,
          formSchema.job_requisitions.booking_link
        )
      }
      if (status === 'chro_interview' && process.env.CHRO_BOOKING_LINK) {
        return sendChroInterviewEmail(
          { applicant_name: app.applicant_name, applicant_email: app.applicant_email },
          formSchema.job_title,
          process.env.CHRO_BOOKING_LINK
        )
      }
    })

    await Promise.allSettled(emailPromises)
  }

  return NextResponse.json({ updated: ids.length })
}
```

---

### 1.4 — Backend: booking link mandatory

**File**: `src/app/api/requisitions/route.ts`
**After existing salary validation (~line 109)**

```typescript
// Add after salary validation block
if (!booking_link || !booking_link.trim()) {
  return NextResponse.json(
    { error: 'Interview booking link (Calendly) is required' },
    { status: 400 }
  )
}
try {
  new URL(booking_link)
} catch {
  return NextResponse.json(
    { error: 'Booking link must be a valid URL' },
    { status: 400 }
  )
}
```

---

## Phase 2 — Frontend (depends on Phase 1 being complete)

### 2.1 — Frontend: booking link mandatory

**File**: `src/app/dashboard/requisitions/new/page.tsx`

**3 changes:**

**a) `isFormValid` (line 68-76)** — add `booking_link` to the condition:
```typescript
const isFormValid =
  formData.title.trim() !== '' &&
  formData.department.trim() !== '' &&
  formData.hiring_manager.trim() !== '' &&
  formData.responsibilities.trim() !== '' &&
  formData.qualifications.trim() !== '' &&
  formData.salary_min.trim() !== '' &&
  formData.salary_max.trim() !== '' &&
  formData.booking_link.trim() !== '' &&          // ADD THIS
  parseInt(formData.salary_min) <= parseInt(formData.salary_max)
```

**b) `getFieldError` labels map (line 48)** — add booking_link:
```typescript
const labels: Record<string, string> = {
  title: 'Job Title',
  department: 'Department',
  hiring_manager: 'Hiring Manager',
  responsibilities: "What you'll do",
  qualifications: 'What you need',
  salary_min: 'Minimum Salary',
  salary_max: 'Maximum Salary',
  booking_link: 'Interview Booking Link',    // ADD THIS
}
```

**c) The booking link field UI (lines 258-276)** — make it required:
```tsx
<Label htmlFor="booking-link">
  Interview Booking Link <span className="text-red-500">*</span>
</Label>
<div className="mt-1 relative">
  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
    <LinkIcon className="w-4 h-4 text-gray-400" />
  </div>
  <Input
    id="booking-link"
    type="url"
    value={formData.booking_link}
    onChange={e => setFormData(prev => ({ ...prev, booking_link: e.target.value }))}
    onBlur={() => handleBlur('booking_link')}         // ADD onBlur
    placeholder="https://calendly.com/hiring-manager/interview"
    className={`pl-10 ${getFieldError('booking_link') ? 'border-red-500' : ''}`}
  />
</div>
{getFieldError('booking_link') && (
  <p className="text-red-500 text-xs mt-1">{getFieldError('booking_link')}</p>
)}
// Remove the "Optional" hint text
```

---

### 2.2 — Admin delete UI (Dashboard)

**File**: `src/app/dashboard/page.tsx`

**New state:**
```typescript
const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
const [deleting, setDeleting] = useState(false)
```

**Delete handler:**
```typescript
async function handleDeleteSelected() {
  if (!confirm(`Delete ${selectedIds.size} requisition(s)? This cannot be undone.`)) return
  setDeleting(true)
  await Promise.all(
    [...selectedIds].map(id =>
      fetch(`/api/requisitions/${id}`, { method: 'DELETE' })
    )
  )
  setSelectedIds(new Set())
  fetchRequisitions()
  setDeleting(false)
}
```

**Select-all logic:**
```typescript
const allPageSelected = paginatedReqs.length > 0 &&
  paginatedReqs.every(r => selectedIds.has(r.id))
const somePageSelected = paginatedReqs.some(r => selectedIds.has(r.id))

function toggleSelectAll() {
  const newSet = new Set(selectedIds)
  if (allPageSelected) {
    paginatedReqs.forEach(r => newSet.delete(r.id))
  } else {
    paginatedReqs.forEach(r => newSet.add(r.id))
  }
  setSelectedIds(newSet)
}
```

**Table header changes** (add checkbox column, only for admins):
```tsx
<thead className="bg-gray-50">
  <tr>
    {isAdmin && (
      <th className="px-4 py-3 w-10">
        <input
          type="checkbox"
          checked={allPageSelected}
          ref={el => { if (el) el.indeterminate = somePageSelected && !allPageSelected }}
          onChange={toggleSelectAll}
          className="rounded border-gray-300"
        />
      </th>
    )}
    <th ...>Role</th>
    {/* rest of headers unchanged */}
  </tr>
</thead>
```

**Table row changes** (checkbox per row):
```tsx
{isAdmin && (
  <td className="px-4 py-3">
    <input
      type="checkbox"
      checked={selectedIds.has(req.id)}
      onChange={() => {
        const newSet = new Set(selectedIds)
        newSet.has(req.id) ? newSet.delete(req.id) : newSet.add(req.id)
        setSelectedIds(newSet)
      }}
      className="rounded border-gray-300"
    />
  </td>
)}
```

**Bulk action toolbar** (render above the table, conditional):
```tsx
{isAdmin && selectedIds.size > 0 && (
  <div className="px-6 py-3 bg-red-50 border-b border-red-100 flex items-center justify-between">
    <span className="text-sm text-red-700 font-medium">
      {selectedIds.size} requisition{selectedIds.size !== 1 ? 's' : ''} selected
    </span>
    <div className="flex gap-2">
      <Button
        variant="outline"
        size="sm"
        onClick={() => setSelectedIds(new Set())}
      >
        Clear
      </Button>
      <Button
        size="sm"
        className="bg-red-600 hover:bg-red-700 text-white"
        onClick={handleDeleteSelected}
        disabled={deleting}
      >
        {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Delete Selected'}
      </Button>
    </div>
  </div>
)}
```

---

### 2.3 — Bulk candidate status change

**File**: `src/app/dashboard/applications/page.tsx`

**New state:**
```typescript
const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
const [bulkStatus, setBulkStatus] = useState<ApplicationStatus | ''>('')
const [bulkUpdating, setBulkUpdating] = useState(false)
```

**Select all scoped to current filters (`filtered` array, not just current page):**
```typescript
const allFilteredSelected = filtered.length > 0 && filtered.every(a => selectedIds.has(a.id))
const someFilteredSelected = filtered.some(a => selectedIds.has(a.id))

function toggleSelectAll() {
  const newSet = new Set(selectedIds)
  if (allFilteredSelected) {
    filtered.forEach(a => newSet.delete(a.id))
  } else {
    filtered.forEach(a => newSet.add(a.id))
  }
  setSelectedIds(newSet)
}
```

**Bulk apply handler:**
```typescript
async function handleBulkStatusChange() {
  if (!bulkStatus) return
  setBulkUpdating(true)
  const res = await fetch('/api/applications/bulk-status', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids: [...selectedIds], status: bulkStatus }),
  })
  if (res.ok) {
    const newStatus = bulkStatus as ApplicationStatus
    setApplications(prev =>
      prev.map(a => selectedIds.has(a.id) ? { ...a, application_status: newStatus } : a)
    )
  }
  setSelectedIds(new Set())
  setBulkStatus('')
  setBulkUpdating(false)
}
```

**Table header** (add checkbox column):
```tsx
<th className="px-4 py-3 w-10">
  <input
    type="checkbox"
    checked={allFilteredSelected}
    ref={el => { if (el) el.indeterminate = someFilteredSelected && !allFilteredSelected }}
    onChange={toggleSelectAll}
    className="rounded border-gray-300"
  />
</th>
```

**Table row** (checkbox per row):
```tsx
<td className="px-4 py-3">
  <input
    type="checkbox"
    checked={selectedIds.has(app.id)}
    onChange={() => {
      const newSet = new Set(selectedIds)
      newSet.has(app.id) ? newSet.delete(app.id) : newSet.add(app.id)
      setSelectedIds(newSet)
    }}
    className="rounded border-gray-300"
  />
</td>
```

**Bulk action toolbar** (render above the table, conditional):
```tsx
{selectedIds.size > 0 && (
  <div className="px-4 py-3 bg-indigo-50 border-b border-indigo-100 flex flex-wrap items-center gap-3">
    <span className="text-sm font-medium text-gray-700">
      {selectedIds.size} selected
    </span>
    <select
      value={bulkStatus}
      onChange={e => setBulkStatus(e.target.value as ApplicationStatus)}
      className="text-sm border border-gray-200 rounded-lg px-3 py-1.5 bg-white"
    >
      <option value="">Change status to...</option>
      {ALL_STATUSES.map(s => (
        <option key={s} value={s}>{STATUS_STYLES[s].label}</option>
      ))}
    </select>
    <Button
      size="sm"
      onClick={handleBulkStatusChange}
      disabled={!bulkStatus || bulkUpdating}
      className="bg-[#291960] hover:bg-[#1a1040] text-white"
    >
      {bulkUpdating ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Apply'}
    </Button>
    <Button
      size="sm"
      variant="outline"
      onClick={() => setSelectedIds(new Set())}
    >
      Clear
    </Button>
  </div>
)}
```

> **UX note**: "Select All" selects all candidates matching current filters (including across all pages), so ops can filter by status = `application_received` and bulk-reject the entire set in one action.

---

## Phase 3 — Branding + Visual (independent, do any time)

### 3.1 — Primary brand color

**Global find-and-replace** across the entire `src/` directory:

| Find | Replace | Meaning |
|---|---|---|
| `#4F46E5` | `#291960` | Primary brand color |
| `#4338CA` | `#1a1040` | Hover/dark variant |
| `text-indigo-600` (in brand contexts) | leave as-is | Only replace hex values |

**Files with confirmed occurrences:**
- `src/app/dashboard/page.tsx`
- `src/app/dashboard/applications/page.tsx`
- `src/app/dashboard/requisitions/new/page.tsx`
- Any form edit or published pages

---

### 3.2 — Status badge colors

**File**: `src/app/dashboard/applications/page.tsx`
**Replace the `STATUS_STYLES` constant (lines 75-84)**

```typescript
const STATUS_STYLES: Record<ApplicationStatus, { bg: string; text: string; label: string }> = {
  application_received: { bg: 'bg-gray-100',    text: 'text-gray-600',   label: 'Application Received' },
  video_requested:      { bg: 'bg-gray-100',    text: 'text-gray-600',   label: 'Video Requested' },      // Gray (was indigo)
  video_submitted:      { bg: 'bg-purple-50',   text: 'text-purple-700', label: 'Video Submitted' },      // Purple ✓
  hm_interview:         { bg: 'bg-yellow-50',   text: 'text-yellow-700', label: 'HM Interview' },         // Yellow (was sky)
  business_case:        { bg: 'bg-blue-50',     text: 'text-blue-700',   label: 'Business Case' },        // Blue (was amber)
  chro_interview:       { bg: 'bg-emerald-50',  text: 'text-emerald-700',label: 'CHRO Interview' },       // Green ✓
  rejected:             { bg: 'bg-red-50',      text: 'text-red-600',    label: 'Rejected' },             // Red ✓
  hired:                { bg: 'bg-green-100',   text: 'text-green-800',  label: 'Hired' },                // Green ✓
}
```

---

## Execution Order

```
Parallel (no dependencies between these):
  ├── 1.1  Auto-reject Low Fit only         (cron route — 1 line)
  ├── 1.2  DELETE requisition endpoint      (requisitions/[id]/route.ts)
  ├── 1.3  Bulk status endpoint             (new file)
  ├── 1.4  Backend booking link validation  (requisitions/route.ts)
  ├── 3.1  Brand color replace              (global)
  └── 3.2  Status badge colors             (applications/page.tsx)

After Phase 1 is done:
  ├── 2.1  Frontend booking link mandatory  (new/page.tsx)
  ├── 2.2  Admin delete UI                 (dashboard/page.tsx — needs 1.2)
  └── 2.3  Bulk status UI                  (applications/page.tsx — needs 1.3)

Before deploy:
  └── ENV  CHRO_BOOKING_LINK in Vercel     (no code change)
```

---

## Files Changed — Summary

| File | Change |
|---|---|
| `src/app/api/cron/process-scheduled-jobs/route.ts` | Include Average in video request branch |
| `src/app/api/requisitions/[id]/route.ts` | Add DELETE handler |
| `src/app/api/applications/bulk-status/route.ts` | **New file** |
| `src/app/api/requisitions/route.ts` | Add booking_link required validation |
| `src/app/dashboard/page.tsx` | Checkbox multi-select + delete toolbar |
| `src/app/dashboard/applications/page.tsx` | Checkbox multi-select + bulk status toolbar + STATUS_STYLES |
| `src/app/dashboard/requisitions/new/page.tsx` | booking_link required in form |
| All `src/` files | `#4F46E5` → `#291960` brand color |

**Vercel env var** (no deploy): `CHRO_BOOKING_LINK=https://calendly.com/vforero-ontop/interview`
