# Implementation Workflow: Salary Fields Feature (Simplified)

## Overview
Add mandatory salary-related fields to both the job requisition form (hiring manager side) and the applicant form. All salary values are in **monthly USD**.

**Scope**: Input collection + automated screening only. No display UI changes.

---

## Phase 1: Database Schema Updates
**Priority**: 🔴 Critical | **Complexity**: Low

### 1.1 Add Budget Fields to job_requisitions Table
**Location**: New migration file `supabase-salary-migration.sql`

```sql
-- Add salary budget fields to job_requisitions (monthly USD)
ALTER TABLE job_requisitions
ADD COLUMN salary_min INTEGER NOT NULL DEFAULT 0,
ADD COLUMN salary_max INTEGER NOT NULL DEFAULT 0;

-- Remove defaults after migration (for new rows to require values)
ALTER TABLE job_requisitions ALTER COLUMN salary_min DROP DEFAULT;
ALTER TABLE job_requisitions ALTER COLUMN salary_max DROP DEFAULT;

-- Add constraint: min <= max
ALTER TABLE job_requisitions
ADD CONSTRAINT salary_range_valid CHECK (salary_min <= salary_max);

-- Create index for budget filtering
CREATE INDEX idx_job_requisitions_salary ON job_requisitions(salary_min, salary_max);
```

**Note**: All values represent monthly USD amounts.

### 1.2 Update TypeScript Types
**File**: `src/types/database.ts`

Update `job_requisitions` table types:

```typescript
job_requisitions: {
  Row: {
    id: string
    created_at: string
    title: string
    department: string
    hiring_manager: string
    jd_text: string | null
    jd_file_url: string | null
    status: 'pending' | 'form_generated' | 'published' | 'closed'
    salary_min: number      // NEW - monthly USD
    salary_max: number      // NEW - monthly USD
  }
  Insert: {
    // ... existing fields
    salary_min: number      // NEW - required
    salary_max: number      // NEW - required
  }
  Update: {
    // ... existing fields
    salary_min?: number     // NEW
    salary_max?: number     // NEW
  }
}
```

### 1.3 Add Salary Field Type to FormField
**File**: `src/types/database.ts`

```typescript
export interface FormField {
  id: string
  type: 'text' | 'email' | 'tel' | 'textarea' | 'checkbox' | 'scale' | 'salary'  // ADD 'salary'
  label: string
  required?: boolean
  maxLength?: number
  options?: string[]
  min?: number
  max?: number
}
```

**Dependencies**: None
**Acceptance Criteria**:
- [ ] Migration runs without errors
- [ ] TypeScript types compile correctly
- [ ] New requisitions require salary_min and salary_max

---

## Phase 2: Requisition Form Updates (Hiring Manager Side)
**Priority**: 🔴 Critical | **Complexity**: Medium

### 2.1 Update Dashboard Form State
**File**: `src/app/dashboard/page.tsx`

Add salary fields to `formData` state:
```typescript
const [formData, setFormData] = useState({
  title: '',
  department: '',
  hiring_manager: '',
  jd_text: '',
  salary_min: '',      // NEW
  salary_max: '',      // NEW
})
```

Add to `touched` state:
```typescript
const [touched, setTouched] = useState({
  title: false,
  department: false,
  hiring_manager: false,
  jd_text: false,
  salary_min: false,   // NEW
  salary_max: false,   // NEW
})
```

### 2.2 Update Validation Logic
**File**: `src/app/dashboard/page.tsx`

Update `getFieldError`:
```typescript
const getFieldError = (field: keyof typeof formData): string | null => {
  if (!touched[field]) return null
  if (!formData[field].trim()) {
    const labels: Record<keyof typeof formData, string> = {
      title: 'Job Title',
      department: 'Department',
      hiring_manager: 'Hiring Manager',
      jd_text: 'Job Description',
      salary_min: 'Minimum Salary',    // NEW
      salary_max: 'Maximum Salary',    // NEW
    }
    return `${labels[field]} is required`
  }
  // Salary range validation
  if (field === 'salary_max' && formData.salary_min && formData.salary_max) {
    if (parseInt(formData.salary_min) > parseInt(formData.salary_max)) {
      return 'Maximum must be greater than or equal to minimum'
    }
  }
  return null
}
```

Update `isFormValid`:
```typescript
const isFormValid =
  formData.title.trim() !== '' &&
  formData.department.trim() !== '' &&
  formData.hiring_manager.trim() !== '' &&
  formData.jd_text.trim() !== '' &&
  formData.salary_min.trim() !== '' &&           // NEW
  formData.salary_max.trim() !== '' &&           // NEW
  parseInt(formData.salary_min) <= parseInt(formData.salary_max)  // NEW
```

### 2.3 Add Salary Input UI
**File**: `src/app/dashboard/page.tsx`

Add after `hiring_manager` field, before PDF upload:

```jsx
{/* Expected Budget/Salary Range (Monthly USD) */}
<div className="space-y-2">
  <Label>Expected Budget Range (Monthly USD) <span className="text-red-500">*</span></Label>
  <div className="grid grid-cols-2 gap-3">
    <div>
      <Label htmlFor="salary_min" className="text-xs text-gray-500">Minimum</Label>
      <div className="relative">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span>
        <Input
          id="salary_min"
          type="number"
          value={formData.salary_min}
          onChange={e => setFormData(prev => ({ ...prev, salary_min: e.target.value }))}
          onBlur={() => handleBlur('salary_min')}
          placeholder="e.g., 3000"
          min={0}
          className={`pl-7 ${getFieldError('salary_min') ? 'border-red-500' : ''}`}
        />
      </div>
      {getFieldError('salary_min') && (
        <p className="text-red-500 text-xs mt-1">{getFieldError('salary_min')}</p>
      )}
    </div>
    <div>
      <Label htmlFor="salary_max" className="text-xs text-gray-500">Maximum</Label>
      <div className="relative">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span>
        <Input
          id="salary_max"
          type="number"
          value={formData.salary_max}
          onChange={e => setFormData(prev => ({ ...prev, salary_max: e.target.value }))}
          onBlur={() => handleBlur('salary_max')}
          placeholder="e.g., 5000"
          min={0}
          className={`pl-7 ${getFieldError('salary_max') ? 'border-red-500' : ''}`}
        />
      </div>
      {getFieldError('salary_max') && (
        <p className="text-red-500 text-xs mt-1">{getFieldError('salary_max')}</p>
      )}
    </div>
  </div>
</div>
```

### 2.4 Update Form Reset
**File**: `src/app/dashboard/page.tsx`

Update `handleSaveAndPreview` to reset salary fields:
```typescript
setFormData({ title: '', department: '', hiring_manager: '', jd_text: '', salary_min: '', salary_max: '' })
setTouched({ title: false, department: false, hiring_manager: false, jd_text: false, salary_min: false, salary_max: false })
```

### 2.5 Update API Route
**File**: `src/app/api/requisitions/route.ts`

Update POST handler:
```typescript
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { title, department, hiring_manager, jd_text, salary_min, salary_max } = body

    // Validate required fields
    if (!title || !department || !hiring_manager) {
      return NextResponse.json(
        { error: 'Title, department, and hiring manager are required' },
        { status: 400 }
      )
    }

    // Validate salary fields (mandatory)
    if (salary_min === undefined || salary_min === '' || salary_max === undefined || salary_max === '') {
      return NextResponse.json(
        { error: 'Salary range (minimum and maximum) is required' },
        { status: 400 }
      )
    }

    const salaryMinNum = parseInt(salary_min)
    const salaryMaxNum = parseInt(salary_max)

    if (isNaN(salaryMinNum) || isNaN(salaryMaxNum)) {
      return NextResponse.json(
        { error: 'Salary values must be valid numbers' },
        { status: 400 }
      )
    }

    if (salaryMinNum > salaryMaxNum) {
      return NextResponse.json(
        { error: 'Minimum salary cannot exceed maximum salary' },
        { status: 400 }
      )
    }

    if (salaryMinNum < 0 || salaryMaxNum < 0) {
      return NextResponse.json(
        { error: 'Salary values cannot be negative' },
        { status: 400 }
      )
    }

    const adminClient = createAdminClient()

    const { data, error } = await adminClient
      .from('job_requisitions')
      .insert({
        title,
        department,
        hiring_manager,
        jd_text,
        status: 'pending',
        user_id: user.id,
        salary_min: salaryMinNum,    // NEW
        salary_max: salaryMaxNum,    // NEW
      })
      .select()
      .single()

    if (error) throw error

    return NextResponse.json({ requisition: data })
  } catch (error) {
    console.error('Error creating requisition:', error)
    return NextResponse.json(
      { error: 'Failed to create requisition' },
      { status: 500 }
    )
  }
}
```

**Dependencies**: Phase 1 (Database schema)
**Acceptance Criteria**:
- [ ] "Expected Budget Range" field visible in requisition form
- [ ] Field is mandatory (form won't submit without it)
- [ ] Validation prevents min > max
- [ ] Values stored as integers in database

---

## Phase 3: Applicant Form Salary Field
**Priority**: 🔴 Critical | **Complexity**: Medium

### 3.1 Update Form Field Type in Schemas
**File**: `src/lib/ai/schemas.ts`

Update `FormFieldSchema`:
```typescript
export const FormFieldSchema = z.object({
  id: z.string().describe('Unique field identifier (field_1, field_2, etc.)'),
  type: z.enum(['text', 'email', 'tel', 'textarea', 'checkbox', 'scale', 'salary'])  // ADD 'salary'
    .describe('Input field type - salary is for monthly USD compensation expectations'),
  label: z.string().describe('Human-readable field label'),
  required: z.boolean().describe('Whether the field is required'),
  maxLength: z.number().nullable().describe('Max characters for text/textarea fields, null if not applicable'),
  options: z.array(z.string()).nullable().describe('Options for checkbox fields, null if not applicable'),
  min: z.number().nullable().describe('Min value for scale fields, null if not applicable'),
  max: z.number().nullable().describe('Max value for scale fields, null if not applicable'),
});
```

### 3.2 Update AI Form Generation Prompt
**File**: `src/app/api/generate-form/route.ts`

Add to the system prompt (find the existing prompt and append):
```
IMPORTANT: You MUST include a "Salary Expectation" field with the following exact specification:
{
  "id": "salary_expectation",
  "type": "salary",
  "label": "Salary Expectation (Monthly USD)",
  "required": true
}
This field should be placed after contact information fields but before behavioral/open-ended questions.
```

### 3.3 Add Post-Processing for Salary Field
**File**: `src/app/api/generate-form/route.ts`

Add to existing post-processing logic (similar to LinkedIn field):
```typescript
// Ensure salary expectation field exists and is required
const salaryFieldIndex = schema.fields.findIndex(
  (f: FormField) => f.type === 'salary' || f.label.toLowerCase().includes('salary expectation')
)

if (salaryFieldIndex === -1) {
  // Add salary field after contact fields (around position 4-5)
  const insertIndex = Math.min(4, schema.fields.length)
  schema.fields.splice(insertIndex, 0, {
    id: 'salary_expectation',
    type: 'salary',
    label: 'Salary Expectation (Monthly USD)',
    required: true,
  })
} else {
  // Ensure existing field is required and has correct type
  schema.fields[salaryFieldIndex].required = true
  schema.fields[salaryFieldIndex].type = 'salary'
}
```

### 3.4 Update Field Types Constant in Dashboard
**File**: `src/app/dashboard/page.tsx`

```typescript
const FIELD_TYPES = [
  { value: 'text', label: 'Text' },
  { value: 'email', label: 'Email' },
  { value: 'tel', label: 'Phone' },
  { value: 'textarea', label: 'Long Text' },
  { value: 'checkbox', label: 'Checkbox (Multiple)' },
  { value: 'scale', label: 'Scale (1-5)' },
  { value: 'salary', label: 'Salary (Monthly USD)' },  // NEW
]
```

### 3.5 Update Field Types Constant in Form Editor
**File**: `src/app/dashboard/forms/[id]/edit/page.tsx`

Same update as 3.4.

### 3.6 Render Salary Field in Public Form
**File**: `src/app/apply/[slug]/page.tsx`

Add case to `renderField()` function:
```typescript
case 'salary':
  return (
    <div className="space-y-1">
      <div className="relative">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span>
        <Input
          type="number"
          value={(responses[field.id] as string) || ''}
          onChange={e => updateResponse(field.id, e.target.value)}
          required={field.required}
          placeholder="e.g., 4000"
          min={0}
          className="pl-7"
        />
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-400">/month</span>
      </div>
      <p className="text-xs text-gray-400">
        Enter your expected monthly compensation in USD
      </p>
    </div>
  )
```

### 3.7 Initialize Salary Field in Form State
**File**: `src/app/apply/[slug]/page.tsx`

Update the `useEffect` that initializes responses:
```typescript
data.form.schema.fields.forEach((field: FormField) => {
  if (field.type === 'checkbox') {
    initial[field.id] = []
  } else if (field.type === 'scale') {
    initial[field.id] = 3
  } else if (field.type === 'salary') {
    initial[field.id] = ''  // Initialize as empty string for salary
  } else {
    initial[field.id] = ''
  }
})
```

**Dependencies**: Phase 1 (Database schema)
**Acceptance Criteria**:
- [ ] "Salary Expectation" field visible in all generated application forms
- [ ] Field is mandatory (form won't submit without it)
- [ ] Accepts numeric values only
- [ ] Submitted expectation stored in application responses

---

## Phase 5: Automated Salary Screening in Ranking System
**Priority**: 🟡 Important | **Complexity**: High

### 5.1 Update Ranking Input Type
**File**: `src/lib/ai/ranking-v2.ts`

Add budget context to input:
```typescript
export interface RankCandidateInputV2 {
  jdText: string;
  candidateResponses: Record<string, unknown>;
  formFields: Array<{
    id: string;
    label: string;
    type: string;
    options?: string[] | null;
  }>;
  // NEW: Budget context for salary screening
  budgetContext?: {
    salary_min: number;
    salary_max: number;
  };
}
```

### 5.2 Add Salary Screening Types
**File**: `src/lib/ai/schemas.ts`

Add new types:
```typescript
// ============================================
// SALARY SCREENING TYPES
// ============================================

export interface SalaryScreeningResult {
  performed: boolean;
  withinBudget: boolean | null;
  candidateExpectation: number | null;
  budgetMax: number | null;
  overBudgetAmount: number | null;
  overBudgetPercentage: number | null;
  reason: string;
  autoRejected: boolean;
}
```

Update `CandidateRankingResultV2`:
```typescript
export interface CandidateRankingResultV2 {
  score: number;
  tier: 'Top Match' | 'Good Fit' | 'Average' | 'Low Fit';
  recommendation: 'Move Forward' | 'Maybe' | 'Pass';
  summary: string;

  components: {
    textEvidence: number;
    toolComposite: number;
    polish: number;
  };

  analysis: CandidateAnalysisV2;

  metadata: {
    totalRequirements: number;
    strongEvidence: number;
    moderateEvidence: number;
    weakEvidence: number;
    toolsAssessed: number;
    polishDeductions: number;
  };

  // NEW
  salaryScreening: SalaryScreeningResult;
}
```

### 5.3 Add Salary Screening Function
**File**: `src/lib/ai/ranking-v2.ts`

Add new function:
```typescript
import type { SalaryScreeningResult } from './schemas';

// ============================================
// SALARY SCREENING
// ============================================

function screenSalaryExpectation(
  responses: Record<string, unknown>,
  fields: RankCandidateInputV2['formFields'],
  budget?: RankCandidateInputV2['budgetContext']
): SalaryScreeningResult {
  // Default result for when screening cannot be performed
  const defaultResult: SalaryScreeningResult = {
    performed: false,
    withinBudget: null,
    candidateExpectation: null,
    budgetMax: null,
    overBudgetAmount: null,
    overBudgetPercentage: null,
    reason: '',
    autoRejected: false,
  };

  // Find salary field in form
  const salaryField = fields.find(
    f => f.type === 'salary' || f.label.toLowerCase().includes('salary expectation')
  );

  if (!salaryField) {
    return { ...defaultResult, reason: 'No salary field in form' };
  }

  // Get candidate's salary expectation
  const rawValue = responses[salaryField.id];
  if (rawValue === undefined || rawValue === null || rawValue === '') {
    return { ...defaultResult, reason: 'Candidate did not provide salary expectation' };
  }

  const candidateExpectation = typeof rawValue === 'number'
    ? rawValue
    : parseFloat(String(rawValue));

  if (isNaN(candidateExpectation)) {
    return { ...defaultResult, reason: 'Invalid salary expectation value' };
  }

  // Check if budget is defined
  if (!budget || !budget.salary_max) {
    return {
      ...defaultResult,
      performed: true,
      candidateExpectation,
      reason: 'No budget defined for position',
    };
  }

  // Perform comparison
  const withinBudget = candidateExpectation <= budget.salary_max;
  const overBudgetAmount = withinBudget ? null : candidateExpectation - budget.salary_max;
  const overBudgetPercentage = withinBudget ? null :
    Math.round(((candidateExpectation - budget.salary_max) / budget.salary_max) * 100);

  // Auto-reject if more than 10% over budget
  const autoRejected = !withinBudget && (overBudgetPercentage ?? 0) > 10;

  return {
    performed: true,
    withinBudget,
    candidateExpectation,
    budgetMax: budget.salary_max,
    overBudgetAmount,
    overBudgetPercentage,
    reason: withinBudget
      ? `Salary expectation ($${candidateExpectation.toLocaleString()}) within budget ($${budget.salary_max.toLocaleString()})`
      : `Salary expectation ($${candidateExpectation.toLocaleString()}) exceeds budget ($${budget.salary_max.toLocaleString()}) by ${overBudgetPercentage}%`,
    autoRejected,
  };
}
```

### 5.4 Integrate Screening into Ranking Function
**File**: `src/lib/ai/ranking-v2.ts`

Update `rankCandidateV2()`:
```typescript
export async function rankCandidateV2(
  input: RankCandidateInputV2
): Promise<CandidateRankingResultV2> {
  const { jdText, candidateResponses, formFields, budgetContext } = input;

  // Step 1: Prepare responses by type
  const prepared = prepareResponses(candidateResponses, formFields);

  // Step 2: Get LLM analysis
  const analysis = await analyzeCandidate(jdText, prepared);

  // Step 3: Calculate component scores
  const textResult = calculateTextEvidenceScore(analysis.textEvidence);
  const toolScore = calculateToolCompositeScore(analysis.toolAssessments);
  const polishScore = calculatePolishScore(analysis.polish.deductions);

  // Step 4: Calculate weighted final score
  const { weights } = SCORING_CONFIG_V2;
  const finalScore = Math.round(
    textResult.score * weights.textEvidence +
    toolScore * weights.toolComposite +
    polishScore * weights.polish
  );

  // Step 5: Derive tier and recommendation
  let tier = deriveTier(finalScore);
  let recommendation = deriveRecommendation(tier);

  // Step 6: Salary screening (NEW)
  const salaryScreening = screenSalaryExpectation(
    candidateResponses,
    formFields,
    budgetContext
  );

  // Step 7: Override tier/recommendation if auto-rejected for salary
  if (salaryScreening.autoRejected) {
    tier = 'Low Fit';
    recommendation = 'Pass';
  }

  return {
    score: finalScore,
    tier,
    recommendation,
    summary: salaryScreening.autoRejected
      ? `${analysis.oneSentenceSummary} [AUTO-REJECTED: Over budget by ${salaryScreening.overBudgetPercentage}%]`
      : analysis.oneSentenceSummary,
    components: {
      textEvidence: textResult.score,
      toolComposite: toolScore,
      polish: polishScore,
    },
    analysis,
    metadata: {
      totalRequirements: analysis.textEvidence.length,
      strongEvidence: textResult.strongCount,
      moderateEvidence: textResult.moderateCount,
      weakEvidence: textResult.weakCount,
      toolsAssessed: analysis.toolAssessments.length,
      polishDeductions: analysis.polish.deductions.length,
    },
    salaryScreening,  // NEW
  };
}
```

### 5.5 Update Ranking API Caller
**File**: Where ranking is triggered (likely `src/app/api/applications/route.ts` or a separate ranking endpoint)

Ensure budget context is passed:
```typescript
// Fetch requisition data to get budget
const { data: formSchema } = await supabase
  .from('form_schemas')
  .select(`
    *,
    job_requisitions (
      jd_text,
      salary_min,
      salary_max
    )
  `)
  .eq('id', application.form_schema_id)
  .single();

const requisition = formSchema?.job_requisitions;

// Call ranking with budget context
const rankingResult = await rankCandidateV2({
  jdText: requisition?.jd_text || '',
  candidateResponses: application.responses,
  formFields: formSchema?.schema?.fields || [],
  budgetContext: requisition ? {
    salary_min: requisition.salary_min,
    salary_max: requisition.salary_max,
  } : undefined,
});
```

**Dependencies**: Phases 1-3
**Acceptance Criteria**:
- [ ] Ranking compares applicant salary expectation against job budget
- [ ] Applicants >10% over budget automatically get "Pass" recommendation
- [ ] Rejection reason included in summary
- [ ] Edge cases handled (missing salary data, no budget defined)

---

## Phase 7: Testing & Edge Cases
**Priority**: 🔴 Critical | **Complexity**: Medium

### 7.1 Test Cases

| Scenario | Expected Behavior |
|----------|-------------------|
| No salary expectation provided by candidate | Skip salary screening, rank normally |
| No budget defined for job | Skip salary screening, rank normally |
| Expectation within budget | `withinBudget: true`, normal ranking |
| Expectation 1-10% over budget | `withinBudget: false`, `autoRejected: false`, warning in reason |
| Expectation >10% over budget | `withinBudget: false`, `autoRejected: true`, tier becomes "Low Fit" |
| Expectation equals budget max exactly | `withinBudget: true` |
| Zero salary expectation | Valid (treat as $0) |
| Negative salary expectation | Should be prevented by form validation |

### 7.2 Add Test Script
**File**: `scripts/test-salary-screening.ts`

```typescript
import { screenSalaryExpectation } from '../src/lib/ai/ranking-v2';

// Test cases
const testCases = [
  {
    name: 'Within budget',
    responses: { salary_expectation: 4000 },
    fields: [{ id: 'salary_expectation', type: 'salary', label: 'Salary Expectation' }],
    budget: { salary_min: 3000, salary_max: 5000 },
    expected: { withinBudget: true, autoRejected: false },
  },
  {
    name: 'Over budget by 5%',
    responses: { salary_expectation: 5250 },
    fields: [{ id: 'salary_expectation', type: 'salary', label: 'Salary Expectation' }],
    budget: { salary_min: 3000, salary_max: 5000 },
    expected: { withinBudget: false, autoRejected: false },
  },
  {
    name: 'Over budget by 20% - auto reject',
    responses: { salary_expectation: 6000 },
    fields: [{ id: 'salary_expectation', type: 'salary', label: 'Salary Expectation' }],
    budget: { salary_min: 3000, salary_max: 5000 },
    expected: { withinBudget: false, autoRejected: true },
  },
  {
    name: 'No budget defined',
    responses: { salary_expectation: 4000 },
    fields: [{ id: 'salary_expectation', type: 'salary', label: 'Salary Expectation' }],
    budget: undefined,
    expected: { withinBudget: null, autoRejected: false },
  },
  {
    name: 'No salary provided',
    responses: {},
    fields: [{ id: 'salary_expectation', type: 'salary', label: 'Salary Expectation' }],
    budget: { salary_min: 3000, salary_max: 5000 },
    expected: { performed: false, autoRejected: false },
  },
];

// Run tests
testCases.forEach(tc => {
  const result = screenSalaryExpectation(tc.responses, tc.fields, tc.budget);
  console.log(`${tc.name}: ${JSON.stringify(result)}`);
  // Add assertions as needed
});
```

### 7.3 Manual Testing Checklist

**Requisition Form:**
- [ ] Cannot submit without salary range
- [ ] Cannot submit with min > max
- [ ] Values persist after form submission

**Applicant Form:**
- [ ] Salary field appears in generated forms
- [ ] Field is marked as required
- [ ] Cannot submit without salary
- [ ] Non-numeric input prevented

**Ranking:**
- [ ] Candidates within budget ranked normally
- [ ] Candidates >10% over budget show "Pass" recommendation
- [ ] Summary includes auto-rejection note

**Dependencies**: Phases 1, 2, 3, 5
**Acceptance Criteria**:
- [ ] All test cases pass
- [ ] No crashes on edge cases
- [ ] End-to-end flow works

---

## Implementation Order

```
Phase 1 (Schema) ──────────────────────────────┐
       │                                        │
       ├──► Phase 2 (Requisition Form Input)    │
       │                                        │
       └──► Phase 3 (Applicant Form Input) ─────┤
                                                │
                        ┌───────────────────────┘
                        │
                        ▼
             Phase 5 (Ranking Integration)
                        │
                        ▼
             Phase 7 (Testing)
```

---

## Files to Modify/Create

| Phase | File | Change Type |
|-------|------|-------------|
| 1 | `supabase-salary-migration.sql` | NEW FILE |
| 1 | `src/types/database.ts` | MODIFY |
| 2 | `src/app/dashboard/page.tsx` | MODIFY |
| 2 | `src/app/api/requisitions/route.ts` | MODIFY |
| 3 | `src/lib/ai/schemas.ts` | MODIFY |
| 3 | `src/app/api/generate-form/route.ts` | MODIFY |
| 3 | `src/app/apply/[slug]/page.tsx` | MODIFY |
| 3 | `src/app/dashboard/page.tsx` | MODIFY (FIELD_TYPES) |
| 3 | `src/app/dashboard/forms/[id]/edit/page.tsx` | MODIFY (FIELD_TYPES) |
| 5 | `src/lib/ai/ranking-v2.ts` | MODIFY |
| 5 | `src/lib/ai/schemas.ts` | MODIFY |
| 7 | `scripts/test-salary-screening.ts` | NEW FILE |

**Total**: 3 new files, 8 files modified

---

## Summary of Constraints

- All salary values are **monthly USD** (no currency/period selection)
- Budget range is **mandatory** for hiring managers
- Salary expectation is **mandatory** for applicants
- Auto-rejection threshold: **>10% over budget max**
- No display UI changes (input only)
- No ranking results display in applications dashboard
