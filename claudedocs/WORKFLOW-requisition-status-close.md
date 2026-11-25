# Workflow: Requisition Status — Close Logic & UI Controls

Generated: 2026-02-26

## Current State (baseline)

| Status | Set by |
|---|---|
| `pending` | `POST /api/requisitions` on creation |
| `form_generated` | `POST /api/forms` when form is saved ✅ already works |
| `published` | `POST /api/forms/[id]/publish` ✅ already works |
| `closed` | **nothing — missing** |

`form_generated` IS already set correctly in `src/app/api/forms/route.ts:90`. No fix needed there.

---

## What to build

### 1. New API route — `POST /api/requisitions/[id]/close`

Handles the close logic. Accepts optional body `{ force: boolean }`.

**Logic:**
1. Auth check (people_ops_admin or owner hiring_manager)
2. Fetch the requisition — must not already be `closed`
3. Fetch all applications for that requisition (via `form_schemas.requisition_id`)
4. Check if any application has `application_status = 'hired'`
5. If **no hired applicant** and `force !== true`:
   - Count non-rejected, non-hired applications (`pendingCount`)
   - Return `{ requiresConfirmation: true, pendingCount: N }` with HTTP 200
   - Do NOT close yet
6. If **hired applicant exists** OR `force === true`:
   - Update requisition: `status = 'closed'`
   - Update all applications where `application_status NOT IN ('hired', 'rejected')` → `application_status = 'rejected'`
   - Send rejection emails (use existing `sendRejectionEmail`) for each newly rejected applicant (best-effort, `Promise.allSettled`)
   - Return `{ closed: true, rejected: N }`

---

### 2. Requisition status dropdown on detail page

**File:** `src/app/dashboard/requisitions/[id]/page.tsx`

Replace the static status badge with a dropdown (admin only). Valid status values:
`pending | form_generated | published | closed`

- Non-admins still see a static badge
- On change → `PATCH /api/requisitions/[id]` (extend existing PATCH to accept `status` field)
- Selecting `closed` from the dropdown routes through the same close logic as the button (see item 3 below) — the dropdown simply triggers `handleClose()` instead of calling PATCH directly

---

### 3. "Close Requisition" button on requisition detail page

**File:** `src/app/dashboard/requisitions/[id]/page.tsx`

Add a "Close Requisition" button on the requisition detail page, visible to admins and the owning hiring manager. Place it in the header area alongside existing actions (e.g., next to the Manage/Publish links). Use orange/amber destructive styling to signal finality.

**Button is hidden when:** requisition is already `closed`.

Clicking "Close Requisition":
1. Call `POST /api/requisitions/${id}/close` with `force: false`
2. If response is `{ requiresConfirmation: true, pendingCount: N }`:
   - Show an inline floating popup/modal:
     > "You are about to close this position without having hired someone. This will automatically reject all N pending applicants."
   - Two actions: **Cancel** and **Close Anyway**
3. On **Close Anyway** → re-call with `force: true`
4. If response is `{ closed: true }` (either path):
   - Update local requisition state to show `closed` status badge
   - Hide the Close button
   - Optionally show a brief success toast

**Warning modal** is a simple inline component (no separate file) — a fixed/absolute overlay with the message and two buttons.

---

### 4. "Close Selected" in Dashboard bulk toolbar

**File:** `src/app/dashboard/page.tsx`

When requisition checkboxes are selected (admin only), show two buttons in the bulk toolbar:
- **Delete Selected** (existing)
- **Close Selected** (new, orange/amber styling)

Clicking "Close Selected":
1. Call `POST /api/requisitions/[id]/close` (with `force: false`) for each selected id in parallel
2. Aggregate results — if any return `requiresConfirmation: true`, collect the total `pendingCount` across all
3. If confirmation needed, show popup:
   > "You are about to close [N] requisition(s) without a hired candidate. This will automatically reject [X] pending applicants. Continue?"
4. On confirm → re-call all with `force: true`
5. On success → re-fetch requisitions, clear selection

---

## File change map

| File | Change |
|---|---|
| `src/app/api/requisitions/[id]/close/route.ts` | **New file** — close logic |
| `src/app/api/requisitions/[id]/route.ts` | Extend PATCH to accept optional `status` field (for non-close transitions) |
| `src/app/dashboard/requisitions/[id]/page.tsx` | Static badge → dropdown (admin) + "Close Requisition" button + warning modal |
| `src/app/dashboard/page.tsx` | Add "Close Selected" to bulk toolbar + aggregated confirm modal |

`src/app/dashboard/applications/page.tsx` — **no changes needed**.

---

## Status display updates needed

`closed` is not yet in the label maps. Add to:

1. `src/app/dashboard/requisitions/[id]/page.tsx` — `statusLabel` map:
   `closed: { bg: 'bg-orange-100', text: 'text-orange-700', label: 'Closed' }`
2. `src/app/dashboard/page.tsx` — status badge inline ternary: add `closed` → `bg-orange-100 text-orange-700`

---

## Implementation order

1. `POST /api/requisitions/[id]/close` — backend, testable with curl
2. Extend `PATCH /api/requisitions/[id]` to accept `status` (non-close transitions)
3. Add `closed` to status display maps
4. Requisition detail page: dropdown + Close button + warning modal
5. Dashboard bulk toolbar: Close Selected + aggregated modal

---

## Edge cases

- **Already closed**: API returns 400 "Requisition is already closed"
- **No applications at all**: `force` not needed — just close (0 rejections, 0 emails)
- **Email failures during mass reject**: never fail the close — `Promise.allSettled`
- **Dashboard table after close**: closed requisitions still appear (closed ≠ deleted); "Active Requisitions" header can be addressed separately
