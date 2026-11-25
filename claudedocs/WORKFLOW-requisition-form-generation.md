# Implementation Workflow: Requisition Form Generation Enhancement

## Problem Statement

When a user creates a job requisition but doesn't save the generated form, the form is lost. Currently:
- Requisitions stay in `pending` status with no way to regenerate forms
- Job description (`jd_text`) is stored but not visible in the dashboard
- Users must create a new requisition to generate a form

## Objectives

1. **Generate Form from Existing Requisition** - Add action button for pending requisitions
2. **Display Job Description** - Show `jd_text` in dashboard requisition cards

---

## Architecture Overview

```
Current Flow:
┌──────────────────┐     ┌───────────────┐     ┌──────────────┐
│ Create Requisition│ --> │ Generate Form │ --> │ Save Form    │
│ (with jd_text)   │     │ (AI pipeline) │     │ (links to req)│
└──────────────────┘     └───────────────┘     └──────────────┘
        │                        │                     │
        ▼                        ▼                     ▼
   status: pending         generatedSchema        status: form_generated
        │                  (in React state)              │
        ▼                        │                       ▼
   [LOST if user              [If user doesn't      status: published
    navigates away]            save, LOST]              │
                                                        ▼
                                                   Public URL

Enhanced Flow:
┌──────────────────┐     ┌───────────────────────┐
│ Pending Requisition │ --> │ "Generate Form" Button │
│ (jd_text stored)   │     │ (uses existing jd_text)│
└──────────────────┘     └───────────────────────┘
        │                           │
        ▼                           ▼
   [View JD Text]            [Same AI pipeline]
   (expandable)                     │
                                    ▼
                            [Edit & Save Form]
```

---

## Phase 1: Data Layer (TypeScript Interface)

**File**: `src/app/dashboard/page.tsx`

### Task 1.1: Update Requisition Interface

**Current** (line 34-46):
```typescript
interface Requisition {
  id: string
  created_at: string
  title: string
  department: string
  hiring_manager: string
  status: string
  form_schemas?: {
    id: string
    slug: string
    is_published: boolean
  }[]
}
```

**Updated**:
```typescript
interface Requisition {
  id: string
  created_at: string
  title: string
  department: string
  hiring_manager: string
  jd_text: string | null  // ADD THIS
  status: string
  form_schemas?: {
    id: string
    slug: string
    is_published: boolean
  }[]
}
```

**Rationale**: The API already returns `jd_text` via `select('*')`. We just need the frontend to recognize it.

---

## Phase 2: UI - Job Description Display

**File**: `src/app/dashboard/page.tsx`

### Task 2.1: Add Expandable JD Section

**Location**: Inside requisition card (around line 672-754)

**Implementation Approach**:
- Add collapsible section after the title/department info
- Use truncation for preview (first 150 chars)
- Add "Show JD" / "Hide JD" toggle button
- Handle empty `jd_text` gracefully

**UI Design**:
```
┌─────────────────────────────────────────────────┐
│ Senior Software Engineer                    📋  │
│ Engineering • John Smith                        │
│ Dec 15, 2024                                   │
│                                                 │
│ [▼ Show Job Description]                        │
│ ┌─────────────────────────────────────────────┐│
│ │ We are looking for a senior engineer to...  ││
│ │ ... (full JD text, scrollable)              ││
│ └─────────────────────────────────────────────┘│
│                                                 │
│ [Generate Form]  or  [Edit Form] [Publish]      │
└─────────────────────────────────────────────────┘
```

### Task 2.2: State Management

Add to component state:
```typescript
const [expandedJdId, setExpandedJdId] = useState<string | null>(null)
```

Toggle function:
```typescript
const toggleJdExpand = (id: string) => {
  setExpandedJdId(prev => prev === id ? null : id)
}
```

---

## Phase 3: Generate Form Action

**File**: `src/app/dashboard/page.tsx`

### Task 3.1: Add State for Generation

```typescript
const [generatingForRequisitionId, setGeneratingForRequisitionId] = useState<string | null>(null)
```

### Task 3.2: Implement Generation Handler

```typescript
const handleGenerateFormForRequisition = async (requisition: Requisition) => {
  if (!requisition.jd_text) {
    alert('No job description found for this requisition. Please create a new requisition with a job description.')
    return
  }

  setGeneratingForRequisitionId(requisition.id)
  setCurrentRequisitionId(requisition.id)

  try {
    // Call existing generate-form API
    const genRes = await fetch('/api/generate-form', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jdText: requisition.jd_text,
        jobTitle: requisition.title
      })
    })

    const genData = await genRes.json()
    if (genData.error) throw new Error(genData.error)

    // Set the generated schema to show the editor
    setGeneratedSchema(genData.schema)

    // Scroll to the form editor (optional UX enhancement)
    window.scrollTo({ top: 0, behavior: 'smooth' })

  } catch (error) {
    console.error('Error generating form:', error)
    alert('Failed to generate form. Please try again.')
    setCurrentRequisitionId(null)
  } finally {
    setGeneratingForRequisitionId(null)
  }
}
```

### Task 3.3: Replace Message with Button

**Current** (lines 746-752):
```tsx
{req.status === 'pending' && (
  <div className="mt-3 pt-3 border-t">
    <p className="text-sm text-amber-600 flex items-center gap-2">
      <Sparkles className="w-4 h-4" />
      Form not generated yet. Create a new requisition with the same job description to generate a form.
    </p>
  </div>
)}
```

**Updated**:
```tsx
{req.status === 'pending' && (
  <div className="mt-3 pt-3 border-t flex items-center gap-2">
    <Button
      size="sm"
      onClick={() => handleGenerateFormForRequisition(req)}
      disabled={generatingForRequisitionId === req.id || !req.jd_text}
    >
      {generatingForRequisitionId === req.id ? (
        <>
          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
          Generating...
        </>
      ) : (
        <>
          <Sparkles className="w-4 h-4 mr-2" />
          Generate Form
        </>
      )}
    </Button>
    {!req.jd_text && (
      <span className="text-xs text-gray-500">
        No job description available
      </span>
    )}
  </div>
)}
```

---

## Phase 4: Edge Cases & Error Handling

### 4.1: Empty JD Text
- If `jd_text` is null/empty, disable the Generate Form button
- Show informative message

### 4.2: Generation Already in Progress
- Disable button during generation
- Show loading spinner
- Prevent multiple simultaneous generations

### 4.3: Form Editor Visibility
- When generating from existing requisition, form editor appears
- User can edit and save using existing flow
- Form links to the correct requisition via `currentRequisitionId`

### 4.4: Scroll Behavior
- After generating, scroll to the form editor for better UX

---

## Testing Checklist

### Functional Tests
- [ ] Generate form from pending requisition with JD text
- [ ] Attempt generation with no JD text (should be disabled)
- [ ] View JD text in expanded section
- [ ] Toggle JD visibility on/off
- [ ] Save generated form correctly links to requisition
- [ ] Requisition status updates to `form_generated` after save

### Edge Cases
- [ ] Very long JD text (scrollable, doesn't break layout)
- [ ] Empty JD text handling
- [ ] Network errors during generation
- [ ] Multiple rapid clicks on generate button
- [ ] Navigation during generation (state cleanup)

### UI/UX Tests
- [ ] Loading states are visible
- [ ] Button disabled states work correctly
- [ ] Scroll to editor after generation
- [ ] Mobile responsive layout

---

## Files Modified

| File | Changes |
|------|---------|
| `src/app/dashboard/page.tsx` | Interface update, state additions, new handler, UI changes |

**No API changes required** - existing endpoints support all needed functionality.

---

## Dependencies

- No new npm packages required
- Uses existing shadcn/ui components
- Uses existing Lucide icons

---

## Estimated Effort

| Phase | Complexity | Estimate |
|-------|------------|----------|
| Phase 1: TypeScript Interface | Low | 5 min |
| Phase 2: JD Display | Medium | 30 min |
| Phase 3: Generate Action | Medium | 45 min |
| Phase 4: Testing | Low | 20 min |

**Total**: ~1.5-2 hours

---

## Future Enhancements (Out of Scope)

1. **Regenerate Form** - For requisitions that already have forms
2. **JD Edit** - Allow editing JD text after creation
3. **Bulk Form Generation** - Generate forms for multiple pending requisitions
4. **Version History** - Track form schema changes over time
