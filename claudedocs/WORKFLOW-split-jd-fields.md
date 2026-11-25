# Implementation Workflow: Split Job Description Fields

**Source**: [Notion Specification](https://www.notion.so/ontopai/Split-the-job-description-field-into-what-you-ll-do-and-what-we-re-looking-for-2e74648927368083868dc1264f715706)
**Priority**: High
**Status**: ✅ Completed
**Created**: 2026-01-14
**Completed**: 2026-01-14

---

## Executive Summary

Replace the single "Job Description" field with two structured text fields:
1. **What you'll do** — Day-to-day responsibilities and functional behaviors
2. **What we're looking for** — Required credentials, experience, and qualifications

**Key Decision**: Backend unchanged. Both fields concatenate into `jd_text` before submission.

---

## Scope

### In Scope
- [x] US-01: Split Job Description into Two Fields
- [ ] Remove PDF upload functionality
- [ ] Update form validation (both fields required)
- [ ] Concatenate fields on submission

### Excluded (per specification)
- ❌ US-02: AI-Powered Content Expansion ("Expand with AI")
- ❌ US-03: PDF parsing and auto-extraction
- ❌ US-04: Public job posting display (no public page exists)

---

## Technical Implementation Plan

### Phase 1: Update Form State Structure

**File**: `src/app/dashboard/page.tsx`

**Current State** (line 83-89):
```typescript
const [formData, setFormData] = useState({
  title: '',
  department: '',
  hiring_manager: '',
  jd_text: '',  // ← Remove this
  salary_min: '',
  salary_max: '',
})
```

**New State**:
```typescript
const [formData, setFormData] = useState({
  title: '',
  department: '',
  hiring_manager: '',
  what_youll_do: '',      // ← New field
  what_were_looking_for: '', // ← New field
  salary_min: '',
  salary_max: '',
})
```

**Update Touched State** (line 92-99):
```typescript
const [touched, setTouched] = useState({
  title: false,
  department: false,
  hiring_manager: false,
  what_youll_do: false,      // ← New
  what_were_looking_for: false, // ← New
  salary_min: false,
  salary_max: false,
})
```

---

### Phase 2: Update Validation Logic

**Update `getFieldError`** (line 101-116):

Add labels:
```typescript
const labels: Record<keyof typeof formData, string> = {
  title: 'Job Title',
  department: 'Department',
  hiring_manager: 'Hiring Manager',
  what_youll_do: "What you'll do",           // ← New
  what_were_looking_for: "What we're looking for", // ← New
  salary_min: 'Minimum Salary',
  salary_max: 'Maximum Salary',
}
```

**Update `isFormValid`** (line 118-125):
```typescript
const isFormValid =
  formData.title.trim() !== '' &&
  formData.department.trim() !== '' &&
  formData.hiring_manager.trim() !== '' &&
  formData.what_youll_do.trim() !== '' &&      // ← Replace jd_text
  formData.what_were_looking_for.trim() !== '' && // ← New
  formData.salary_min.trim() !== '' &&
  formData.salary_max.trim() !== '' &&
  parseInt(formData.salary_min) <= parseInt(formData.salary_max)
```

---

### Phase 3: Remove PDF Upload

**Remove** (lines 147-172 approximately):
- `handleFileUpload` function
- PDF upload input field and extracting state display (lines 472-489)
- `extracting` state variable (line 69)

---

### Phase 4: Update Form UI

**Replace single textarea** (lines 491-505) with two textareas:

```tsx
{/* What you'll do */}
<div>
  <Label htmlFor="what_youll_do">
    What you'll do <span className="text-red-500">*</span>
  </Label>
  <p className="text-xs text-gray-500 mb-1">
    Describe day-to-day responsibilities, tasks, and expected behaviors
  </p>
  <Textarea
    id="what_youll_do"
    value={formData.what_youll_do}
    onChange={e => setFormData(prev => ({ ...prev, what_youll_do: e.target.value }))}
    onBlur={() => handleBlur('what_youll_do')}
    placeholder="• Lead technical discussions and code reviews\n• Design and implement scalable solutions\n• Mentor junior developers"
    rows={6}
    className={getFieldError('what_youll_do') ? 'border-red-500' : ''}
  />
  {getFieldError('what_youll_do') && (
    <p className="text-red-500 text-xs mt-1">{getFieldError('what_youll_do')}</p>
  )}
</div>

{/* What we're looking for */}
<div>
  <Label htmlFor="what_were_looking_for">
    What we're looking for <span className="text-red-500">*</span>
  </Label>
  <p className="text-xs text-gray-500 mb-1">
    List required credentials, experience, skills, and qualifications
  </p>
  <Textarea
    id="what_were_looking_for"
    value={formData.what_were_looking_for}
    onChange={e => setFormData(prev => ({ ...prev, what_were_looking_for: e.target.value }))}
    onBlur={() => handleBlur('what_were_looking_for')}
    placeholder="• 5+ years of software engineering experience\n• Strong proficiency in TypeScript and React\n• Experience with cloud platforms (AWS/GCP)"
    rows={6}
    className={getFieldError('what_were_looking_for') ? 'border-red-500' : ''}
  />
  {getFieldError('what_were_looking_for') && (
    <p className="text-red-500 text-xs mt-1">{getFieldError('what_were_looking_for')}</p>
  )}
</div>
```

---

### Phase 5: Update Form Submission

**Modify `handleSubmit`** (lines 179-208):

Before sending to API, concatenate fields:
```typescript
const handleSubmit = async (e: React.FormEvent) => {
  e.preventDefault()
  setLoading(true)

  try {
    // Concatenate fields for backend
    const jd_text = `## What you'll do\n${formData.what_youll_do}\n\n## What we're looking for\n${formData.what_were_looking_for}`

    // Create requisition with concatenated jd_text
    const reqRes = await fetch('/api/requisitions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: formData.title,
        department: formData.department,
        hiring_manager: formData.hiring_manager,
        jd_text: jd_text,  // ← Concatenated value
        salary_min: formData.salary_min,
        salary_max: formData.salary_max,
      })
    })
    // ... rest unchanged
```

**Update reset after save** (line 237):
```typescript
setFormData({
  title: '',
  department: '',
  hiring_manager: '',
  what_youll_do: '',
  what_were_looking_for: '',
  salary_min: '',
  salary_max: ''
})
setTouched({
  title: false,
  department: false,
  hiring_manager: false,
  what_youll_do: false,
  what_were_looking_for: false,
  salary_min: false,
  salary_max: false
})
```

---

### Phase 6: Update Quick Start Guide

**Modify helper text** (lines 348-369):

Update step 1:
```tsx
<span>
  <strong>Fill in the form</strong> on the left with job details,
  responsibilities, and requirements
</span>
```

---

## Files Changed

| File | Changes |
|------|---------|
| `src/app/dashboard/page.tsx` | Form state, validation, UI, submission logic |

---

## No Changes Required

| Component | Reason |
|-----------|--------|
| Database schema | `jd_text` column unchanged |
| `/api/requisitions` | Receives same `jd_text` payload |
| `/api/generate-form` | Receives same `jdText` payload |
| Form generation AI prompt | Works with concatenated text |

---

## Testing Checklist

- [x] Both fields display with proper labels and helper text
- [x] Both fields show required indicator (*)
- [x] Validation errors appear when fields are empty and touched
- [x] Form cannot submit without both fields filled
- [x] Concatenation produces correct markdown format
- [x] Generated form uses content from both fields
- [x] PDF upload UI is completely removed
- [x] Form resets correctly after successful submission
- [x] Build passes with no TypeScript errors

---

## Success Metrics

- [ ] Hiring managers can complete requisitions without friction
- [ ] Generated forms correctly capture role expectations AND qualifications
- [ ] No regressions in existing form generation pipeline

---

## Implementation Order

```
1. Update formData and touched state structures
2. Update validation (getFieldError, isFormValid, labels)
3. Remove PDF upload (extracting state, handleFileUpload, UI)
4. Add two new textarea fields with helper text
5. Update handleSubmit with concatenation logic
6. Update form reset in handleSaveAndPreview
7. Update Quick Start Guide text
8. Manual testing
```
