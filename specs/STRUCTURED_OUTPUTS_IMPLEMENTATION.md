# Structured Outputs Implementation Plan

> **Status:** Ready for Implementation
> **Created:** 2025-12-29
> **Owner:** AI BizOps
> **Scope:** Form Generation Only (Ranking Agent is separate plan)

---

## Executive Summary

Migrate HireDesk's form generation from raw OpenAI SDK calls with manual JSON parsing to Vercel AI SDK v5 structured outputs. This provides type-safe, validated responses and eliminates fragile string parsing.

### Problem Statement

Current form generation (`/api/generate-form`) relies on fragile patterns:
- Raw `JSON.parse()` on LLM text responses
- Manual markdown code block stripping (lines 115-124)
- No runtime schema validation
- Silent failures when JSON is malformed

### Solution

Adopt **Vercel AI SDK v5** with `generateObject()` and Zod schemas for guaranteed valid JSON output.

```
┌─────────────────────────────────────────────────────────────┐
│ BEFORE (Fragile)              │ AFTER (Robust)              │
├───────────────────────────────┼─────────────────────────────┤
│ openai.chat.completions()     │ generateObject()            │
│ response.choices[0].message   │ { object: schema }          │
│ stripMarkdownBlocks()         │ (not needed)                │
│ JSON.parse(content) ← FAILS   │ Zod validation ← GUARANTEED │
└───────────────────────────────┴─────────────────────────────┘
```

---

## Dependencies

### Packages to Install

```bash
npm install ai@^5.0.0 @ai-sdk/openai zod@^3.25.0
```

| Package | Version | Purpose |
|---------|---------|---------|
| `ai` | ^5.0.0 | Vercel AI SDK core |
| `@ai-sdk/openai` | latest | OpenAI provider for AI SDK |
| `zod` | ^3.25.0 | Runtime schema validation |

### Package to Remove

```bash
npm uninstall openai
```

The `openai` package (currently v6.14.0) is replaced by `@ai-sdk/openai`.

---

## Implementation

### Step 1: Install Dependencies

```bash
npm install ai@^5.0.0 @ai-sdk/openai zod@^3.25.0
npm uninstall openai
```

### Step 2: Create Zod Schemas

**File:** `src/lib/ai/schemas.ts`

```typescript
import { z } from 'zod';

// ============================================
// FORM GENERATION SCHEMAS
// ============================================

export const FormFieldSchema = z.object({
  id: z.string().describe('Unique field identifier (field_1, field_2, etc.)'),
  type: z.enum(['text', 'email', 'tel', 'textarea', 'checkbox', 'scale'])
    .describe('Input field type'),
  label: z.string().describe('Human-readable field label'),
  required: z.boolean().optional().default(false),
  maxLength: z.number().optional().describe('Max characters for text fields'),
  options: z.array(z.string()).optional().describe('Options for checkbox fields'),
  min: z.number().optional().default(1).describe('Min value for scale fields'),
  max: z.number().optional().default(5).describe('Max value for scale fields'),
});

export const FormSchemaDataSchema = z.object({
  job_title: z.string(),
  department: z.string(),
  fields: z.array(FormFieldSchema).min(4).describe('Form fields array'),
});

// ============================================
// TYPE EXPORTS
// ============================================

export type FormFieldData = z.infer<typeof FormFieldSchema>;
export type FormSchemaData = z.infer<typeof FormSchemaDataSchema>;
```

### Step 3: Refactor Form Generation Route

**File:** `src/app/api/generate-form/route.ts`

#### Before (Current - ~177 lines, fragile)

```typescript
import OpenAI from 'openai'

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })

const response = await openai.chat.completions.create({
  model: 'gpt-4o',
  messages: [{ role: 'user', content: prompt }],
  temperature: 0.7,
  max_tokens: 2000
})

let content = response.choices[0].message.content?.trim() || ''

// Remove markdown code blocks if present (FRAGILE)
if (content.startsWith('```')) {
  const lines = content.split('\n')
  if (lines[0].startsWith('```')) lines.shift()
  if (lines[lines.length - 1].startsWith('```')) lines.pop()
  content = lines.join('\n')
}

const schema: FormSchemaData = JSON.parse(content)  // CAN FAIL
```

#### After (Refactored - ~80 lines, robust)

```typescript
import { NextRequest, NextResponse } from 'next/server'
import { generateObject } from 'ai'
import { openai } from '@ai-sdk/openai'
import { FormSchemaDataSchema, type FormSchemaData } from '@/lib/ai/schemas'
import { AI_NoObjectGeneratedError } from 'ai'

export async function POST(request: NextRequest) {
  try {
    const { jdText, jobTitle } = await request.json()

    if (!jdText || !jobTitle) {
      return NextResponse.json(
        { error: 'Job description text and title are required' },
        { status: 400 }
      )
    }

    const { object: schema } = await generateObject({
      model: openai('gpt-4o'),
      schema: FormSchemaDataSchema,
      system: `You are a recruitment form generation expert.
Generate application forms that capture candidate qualifications effectively.
Always include: Full Name, Email, Phone, LinkedIn URL (all required).
Add 3-5 behavioral questions, skills checkboxes, and tool proficiency scales.`,
      prompt: `Generate an application form for: ${jobTitle}

Job Description:
${jdText}

Requirements:
- LinkedIn Profile URL field MUST be required
- Extract behavioral questions from actual job requirements
- Include only skills/tools mentioned in the JD
- Each field needs a unique id (field_1, field_2, etc.)`,
      temperature: 0.7,
    })

    // Post-processing: Ensure LinkedIn is required
    const processedSchema = ensureLinkedInRequired(schema)

    return NextResponse.json({ schema: processedSchema })
  } catch (error) {
    console.error('Form generation error:', error)

    if (error instanceof AI_NoObjectGeneratedError) {
      return NextResponse.json(
        { error: 'AI could not generate a valid form schema. Please try again.' },
        { status: 422 }
      )
    }

    return NextResponse.json(
      { error: 'Failed to generate form schema' },
      { status: 500 }
    )
  }
}

function ensureLinkedInRequired(schema: FormSchemaData): FormSchemaData {
  const fields = schema.fields.map(field => {
    if (field.label.toLowerCase().includes('linkedin')) {
      return { ...field, required: true }
    }
    return field
  })

  // Add LinkedIn field if missing
  const hasLinkedIn = fields.some(f =>
    f.label.toLowerCase().includes('linkedin')
  )

  if (!hasLinkedIn) {
    const maxId = Math.max(
      ...fields.map(f => parseInt(f.id.replace('field_', '')) || 0)
    )
    fields.splice(3, 0, {
      id: `field_${maxId + 1}`,
      type: 'text',
      label: 'LinkedIn Profile URL',
      required: true,
    })
  }

  return { ...schema, fields }
}
```

---

## File Structure (After Implementation)

```
src/
├── lib/
│   ├── ai/
│   │   └── schemas.ts          ← NEW: Zod schemas
│   └── supabase/
│       ├── client.ts
│       └── server.ts
├── app/
│   └── api/
│       └── generate-form/
│           └── route.ts        ← REFACTORED
└── types/
    └── database.ts             ← (unchanged)
```

---

## Testing Plan

### Manual Testing

1. **Happy Path**: Create new requisition → Generate form → Verify all fields present
2. **LinkedIn Enforcement**: Check LinkedIn field is always required
3. **Error Recovery**: Test with malformed input → Should return 400/422, not 500

### Test Cases

| Test Case | Input | Expected Output |
|-----------|-------|-----------------|
| Valid JD text | Finance Manager JD | Valid FormSchemaData with 10+ fields |
| Missing jobTitle | Only jdText | 400 error |
| Missing jdText | Only jobTitle | 400 error |
| LinkedIn always required | Any schema | LinkedIn field has `required: true` |

---

## Rollout Strategy

### Day 1: Deploy & Monitor
- Deploy refactored route
- Monitor error rates in Vercel logs
- Compare form generation success rate

### Day 2-3: Validate
- Test with 5+ different job descriptions
- Verify all existing functionality works
- Check for any edge cases

---

## Success Metrics

| Metric | Current | Target |
|--------|---------|--------|
| Form generation success rate | ~95% (estimated) | 99%+ |
| JSON parse errors | Unknown (likely >0) | 0 |
| Type validation errors | N/A | < 1% |

---

## Risks & Mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| AI SDK breaking changes | High | Pin to `ai@^5.0.0`, test before upgrade |
| Schema too strict | Medium | Use `.optional()` liberally, iterate |
| Higher token usage | Low | Monitor costs, structured output is efficient |

---

## Next Steps (After This Plan)

Once structured outputs are working for form generation:
1. **Ranking Agent Implementation** - See `RANKING_AGENT_IMPLEMENTATION.md` (separate plan)
2. **Streaming UI** - Consider `streamObject()` for real-time form preview

---

## References

- [Vercel AI SDK Docs](https://ai-sdk.dev/docs/ai-sdk-core)
- [AI SDK Structured Outputs](https://ai-sdk.dev/docs/ai-sdk-core/generating-structured-data)
- [Zod Documentation](https://zod.dev)
- [AI SDK Error Types](https://ai-sdk.dev/docs/reference/ai-sdk-errors)
