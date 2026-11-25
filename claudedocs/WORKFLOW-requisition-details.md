# Workflow: Requisition Details Page

## Context
Currently, clicking a requisition title on the dashboard goes to the applications/pipeline view. There's no way to see the full requisition details (job description, salary range, booking link, etc.). The "Edit Job Details" link on the form edit page just goes back to the dashboard. We need a dedicated requisition details page that shows all `job_requisitions` data, with only the salary range being editable.

## Changes

### 1. New API: `GET /api/requisitions/[id]` + `PATCH /api/requisitions/[id]`
**File**: `src/app/api/requisitions/[id]/route.ts` (new)

- **GET**: Auth + role check (owner or admin). Returns full requisition row with `form_schemas` join.
- **PATCH**: Auth + role check. Only accepts `salary_min` and `salary_max` fields. Same validation as POST route (no negatives, min <= max).

Reuses existing auth pattern from `src/app/api/forms/[id]/route.ts`.

### 2. New Page: `/dashboard/requisitions/[id]`
**File**: `src/app/dashboard/requisitions/[id]/page.tsx` (new)

Read-only detail view showing:
- Title, department, hiring manager, status, created date
- Booking link (if set)
- Salary range — **editable inline** (only these two fields), with Save button
- Job description (`jd_text`) rendered with `whitespace-pre-line`
- Link to pipeline view (`/dashboard/applications?requisition_id={id}`)
- Back to Dashboard link

Follows existing detail page patterns (same card styling, layout as `applications/[id]/page.tsx`).

### 3. Dashboard: Requisition title links to details page
**File**: `src/app/dashboard/page.tsx`

- Line 222-227: Change the `<Link>` href from `/dashboard/applications?requisition_id=${req.id}` to `/dashboard/requisitions/${req.id}`

### 4. Applications page: Add "View Requisition" link
**File**: `src/app/dashboard/applications/page.tsx`

- In the page header area (around line 413-428), when `requisitionId` is present, add a "View Requisition Details" link pointing to `/dashboard/requisitions/${requisitionId}`

### 5. Form edit page: Update "Edit Job Details" link
**File**: `src/app/dashboard/forms/[id]/edit/page.tsx`

- Line 618-624: Change text from "Edit Job Details" to "See or Edit Job Details"
- Change `href` from `/dashboard` to `/dashboard/requisitions/${form.requisition_id}`
- Need to add `requisition_id` to the `FormData` interface (line 56-64) and load it from the API response (the API already returns it via `select('*')`)

## Files Summary
| File | Action |
|------|--------|
| `src/app/api/requisitions/[id]/route.ts` | Create (GET + PATCH) |
| `src/app/dashboard/requisitions/[id]/page.tsx` | Create (details page) |
| `src/app/dashboard/page.tsx` | Edit link href (line 223) |
| `src/app/dashboard/applications/page.tsx` | Add requisition link in header |
| `src/app/dashboard/forms/[id]/edit/page.tsx` | Update link text + href, add `requisition_id` to interface |

## Verification
1. `npm run build` — clean compile
2. Dashboard → click requisition title → lands on details page with all fields
3. Details page → edit salary → save → verify DB updated
4. Details page → "View Pipeline" link → goes to applications filtered view
5. Applications page (with `requisition_id`) → "View Requisition Details" link visible and works
6. Form edit page → "See or Edit Job Details" → goes to requisition details page
