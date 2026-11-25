# UI Revamp Implementation Plan

## Overview

Revamp the HireDesk dashboard UI from the current functional-but-basic design to a polished, professional interface based on 5 Stitch mockups. The mockups introduce a new design language (Inter font, Indigo/Blue primary colors, Material Icons, refined spacing, dark mode support) and restructure the user flow into a multi-step wizard.

---

## Gap Analysis: Current vs. Mockups

### Current State
- **Single-page dashboard** (`dashboard/page.tsx`) — monolithic ~830-line component that handles: create requisition form, generated form editor, and requisition list — all on one page
- **Flat applications list** (`dashboard/applications/page.tsx`) — basic card layout with master-detail view
- **Standalone form editor** (`dashboard/forms/[id]/edit/page.tsx`) — separate page for editing saved forms
- **Navbar** in `DashboardLayoutClient.tsx` — simple header with shadcn/lucide icons
- **Design tokens** — shadcn defaults (oklch neutral palette), Geist font, lucide-react icons

### Mockup Targets (5 views)
1. **Dashboard Home** — Requisition table with pagination, "New Opening" CTA card, Quick Stats sidebar
2. **Create Requisition** — Step wizard (Create → Review → Publish), clean form layout with PDF upload, "Expand with AI" button
3. **Review & Customize Form** — Step 2 of wizard, drag-and-drop fields with "AI Generated" badges, Job Details sidebar, Publish CTA
4. **Form Published Success** — Step 3 of wizard, success state with shareable link and copy button
5. **Applicant Ranking View** — Breadcrumb nav, AI ranking stats cards, sortable/filterable candidate table with score badges and status pills

---

## Implementation Phases

### Phase 1: Design System Foundation
**Files to modify:**
- `src/app/globals.css` — Add new CSS variables for the mockup color palette
- `src/app/layout.tsx` — Switch from Geist to Inter font
- Add Material Icons via `<link>` or install `@mui/icons-material` (mockups use Material Icons Round)

**Changes:**
1. Add Inter font via `next/font/google`
2. Update CSS variables to match mockup palette:
   - Primary: `#4F46E5` (Indigo-600) for dashboard, `#2563EB` (Blue-600) for wizard/ranking
   - Background: `#F3F4F6` / `#F8FAFC` light grays
   - Surface/Card: `#FFFFFF`
   - Text: `#111827` (Gray-900), Subtext: `#6B7280` (Gray-500)
3. Decide icon strategy: keep lucide-react (closest match) vs. add Material Icons — **recommend keeping lucide-react** to avoid adding another dependency, using the closest equivalents

### Phase 2: Navbar & Layout Revamp
**Files to modify:**
- `src/app/dashboard/DashboardLayoutClient.tsx`

**Changes:**
1. Update navbar to match mockup style:
   - "HireDesk" bold text logo (left)
   - "Viewing: All Items" indicator pill
   - "People Ops Admin" role badge with shield icon
   - User name + email (right-aligned text)
   - Profile avatar circle + logout icon
2. Sticky top positioning with border-bottom and shadow-sm
3. Remove current lucide icon styling, use refined spacing from mockups

### Phase 3: Dashboard Home Page (Mockup 1)
**Files to create/modify:**
- `src/app/dashboard/page.tsx` — Complete rewrite

**Changes:**
1. **Page header**: "Ongoing Processes" title + subtitle + "Create a New Requisition" CTA button (top right)
2. **3-column grid layout** (lg:grid-cols-3):
   - **Left (col-span-2)**: Active Requisitions table
     - Table headers: Role (with dept-colored icon), Department (colored pill), Date Posted, # of Applicants (with trend arrows), Manage link
     - Pagination footer (Showing X to Y of Z results, page numbers)
   - **Right (col-span-1)**:
     - "New Opening?" CTA card with plus icon, description, "Draft Requisition" button
     - "Quick Stats" card with Total Applicants, Interviews This Week, Open Roles
3. Footer with copyright

### Phase 4: Create Requisition Wizard — Step 1 (Mockup 2)
**Files to create/modify:**
- `src/app/dashboard/requisitions/new/page.tsx` — New page for the create wizard

**Changes:**
1. **Step indicator component** (Create → Review → Publish) — shared between steps
2. **Quick Start Guide** info banner (blue background)
3. **Two-column form layout** (lg:grid-cols-12):
   - Left (col-span-5): Job Title, Department dropdown, Hiring Manager search, PDF upload dropzone
   - Right (col-span-7): Job Description Text textarea with "Expand with AI" floating button
4. **Footer bar**: Step dots indicator, "Save Draft" button, "Next: Generate Form →" primary button
5. On submit: creates requisition + generates form → navigates to Step 2

### Phase 5: Review & Customize Form — Step 2 (Mockup 4)
**Files to modify:**
- `src/app/dashboard/forms/[id]/edit/page.tsx` — Rewrite to match mockup

**Changes:**
1. Step indicator showing Create ✓ → Review (active) → Publish
2. Page header: "Review Application Form" + subtitle with role name
3. **Two-column layout** (lg:grid-cols-12):
   - Left (col-span-8): "Generated Form Fields" card
     - Header with sparkle icon, "Reset to Default" button, "+ Add Field" button
     - Field list with drag handles, field previews (input/textarea), "AI GENERATED" badges
     - Each field shows: type pill, Required pill, edit icon, delete icon (on hover)
   - Right (col-span-4):
     - "Job Details" card (Job Title, Department, Hiring Manager with avatar initials, "Edit Job Details" link)
     - "Ready to Publish?" card (sticky) with "Approve & Publish Form" primary button, "Preview Public View" secondary button, "Back to Step 1" text link
4. Step dots at bottom

### Phase 6: Form Published Success — Step 3 (Mockup 3)
**Files to create:**
- `src/app/dashboard/forms/[id]/published/page.tsx` — New page

**Changes:**
1. Step indicator showing all steps complete (Create ✓ → Review ✓ → Publish active)
2. Success card:
   - Green checkmark circle with ping animation
   - "Your form has been published!" heading
   - "Candidates can now apply" subtitle
   - Shareable Link input with link icon prefix and "Copy Link" button
   - "Close" primary button + "View Application Form" external link
3. Dark mode toggle button (bottom-right floating)

### Phase 7: Applicant Ranking View (Mockup 5)
**Files to modify:**
- `src/app/dashboard/applications/page.tsx` — Complete rewrite
- May need: `src/app/dashboard/requisitions/[id]/applications/page.tsx` — Per-requisition applicant view

**Changes:**
1. **Breadcrumb** navigation: Dashboard / Job Requisitions / [Role Name]
2. **Page header**: Role title, metadata (Department • Manager • Date), "Edit Job" and "Invite Candidate" buttons
3. **AI Ranking banner**: Blue info box with "AI Ranking is active" message + "Configure Settings →" link
4. **Stats cards grid** (4 columns): Total Applicants, High Match (AI) in green, Medium Match (AI) in yellow, Interviewing in blue
5. **Candidate table**:
   - Search bar + Sort dropdown + Filter/Download icons
   - Select-all checkbox column
   - Columns: Candidate (avatar + name + email), Application Date (date + relative), AI Ranking (score/100 badge with color: green/yellow/red + tier label), Video Score (score/100 with sub-scores on hover or inline), Status (colored pill from application_status)
   - **Video data columns**:
     - Video Score (0-100) with color badge matching AI score pattern
     - Video Status indicator (not requested / requested / submitted / analyzed)
     - On expanded/detail view: communication_score, confidence_score, content_relevance_score breakdown
     - Video flags displayed as warning pills if present
   - Row hover state, action menu (three dots)
   - Pagination footer
6. **Data sources per row** (from `applications` table):
   - `ai_score`, `ai_match_tier`, `ai_reasoning` (assessments + summary)
   - `video_score`, `video_analysis` (summary, communication_score, confidence_score, content_relevance_score, flags[])
   - `video_url`, `video_request_sent_at` (for video status)
   - `application_status` (pending_review / video_requested / video_submitted / rejected / interview_scheduled / hired)

---

## File Change Summary

| File | Action | Description |
|------|--------|-------------|
| `src/app/globals.css` | Modify | Update color palette CSS variables |
| `src/app/layout.tsx` | Modify | Switch to Inter font |
| `src/app/dashboard/DashboardLayoutClient.tsx` | Modify | Revamp navbar design |
| `src/app/dashboard/page.tsx` | Rewrite | New dashboard home with table + sidebar |
| `src/app/dashboard/requisitions/new/page.tsx` | Create | Wizard step 1 — create requisition |
| `src/app/dashboard/forms/[id]/edit/page.tsx` | Rewrite | Wizard step 2 — review & customize |
| `src/app/dashboard/forms/[id]/published/page.tsx` | Create | Wizard step 3 — published success |
| `src/app/dashboard/applications/page.tsx` | Rewrite | Applicant ranking view |
| `src/components/ui/step-indicator.tsx` | Create | Shared wizard step component |

**No API route changes needed** — the backend is already complete. This is purely a frontend UI revamp.

---

## Execution Order & Dependencies

```
Phase 1 (Foundation) → Phase 2 (Navbar) → Phase 3 (Dashboard Home)
                                         → Phase 4 (Create Wizard) → Phase 5 (Review Form) → Phase 6 (Published)
                                         → Phase 7 (Applicant Ranking)
```

Phases 3, 4, and 7 are independent after Phase 2 completes. Phases 5 and 6 depend on Phase 4 (shared wizard flow).

---

## Considerations

1. **Keep existing functionality intact** — All existing API integrations, auth flows, form editing logic stay the same; only the UI layer changes
2. **No new dependencies** — Use existing shadcn/ui + lucide-react + Tailwind. No Material Icons dependency needed; lucide has equivalent icons
3. **Dark mode** — Nice-to-have, NOT in scope. Skip all `dark:` variants. Light mode only.
4. **Pagination** — Dashboard table needs client-side pagination (or server-side if requisitions grow large)
5. **Drag and drop** — Review form mockup shows drag handles. Can implement with `@dnd-kit/core` or simple up/down buttons (current approach) initially
6. **Font change** — Switching from Geist to Inter is a one-line change in layout.tsx
