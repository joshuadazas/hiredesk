# Ranking Agent Implementation Plan

> **Status:** Planning (Blocked by: Structured Outputs Implementation)
> **Created:** 2025-12-29
> **Owner:** AI BizOps
> **Prerequisites:** Complete `STRUCTURED_OUTPUTS_IMPLEMENTATION.md` first

---

## Executive Summary

Implement an AI-powered candidate ranking system using the **Evidence-Based Scoring** pattern. The LLM acts as an **Auditor** (extracts facts, verifies matches), while **code acts as the Judge** (calculates scores deterministically).

### Key Design Decision: "The Checklist, Not the Score"

Instead of asking the LLM for a holistic score (unreliable "vibe check"), we:
1. Extract requirements from the Job Description
2. Have the LLM classify each requirement as Met/Partial/Missing
3. Calculate the final score in TypeScript

```
┌─────────────────────────────────────────────────────────────┐
│ ANTI-PATTERN (Avoided)          │ OUR APPROACH              │
├─────────────────────────────────┼───────────────────────────┤
│ LLM → "score: 78"               │ LLM → requirements: [     │
│ (Why 78? Unknown, unstable)     │   { skill: "React",       │
│                                 │     status: "Fully Met",  │
│                                 │     evidence: "5 years…"} │
│                                 │   { skill: "TypeScript",  │
│                                 │     status: "Not Met" }   │
│                                 │ ]                         │
│                                 │ CODE → score = 65%        │
│                                 │ (Transparent checklist)   │
└─────────────────────────────────┴───────────────────────────┘
```

### Why This Pattern?

| Feature | LLM Score (Bad) | Checklist (Good) |
|---------|-----------------|------------------|
| **Explanation** | "I felt they were a 7/10" | "They scored 70% because they met React (Critical) but missed TypeScript (Critical)" |
| **Consistency** | High variance (65 then 75 on same input) | Stable (facts don't change) |
| **Control** | Hard to fix (beg the prompt) | Easy to fix (change `weight` in code) |
| **UI** | Just a number | **A checklist!** Show recruiter exactly which skills are missing |

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                    RANKING FLOW                             │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  ┌─────────────┐    ┌─────────────┐    ┌─────────────┐     │
│  │ Application │ →  │ PII Strip   │ →  │ AI Auditor  │     │
│  │ + JD Text   │    │ (bias       │    │ (extracts   │     │
│  └─────────────┘    │  reduction) │    │  facts)     │     │
│                     └─────────────┘    └──────┬──────┘     │
│                                               │             │
│                                               ▼             │
│                     ┌─────────────────────────────────┐     │
│                     │ Assessments Array               │     │
│                     │ ┌───────────────────────────┐   │     │
│                     │ │ requirement: "React"      │   │     │
│                     │ │ importance: "Critical"    │   │     │
│                     │ │ status: "Fully Met"       │   │     │
│                     │ │ evidence: "5 years exp…"  │   │     │
│                     │ └───────────────────────────┘   │     │
│                     │ ┌───────────────────────────┐   │     │
│                     │ │ requirement: "TypeScript" │   │     │
│                     │ │ importance: "Critical"    │   │     │
│                     │ │ status: "Not Met"         │   │     │
│                     │ │ evidence: "Not mentioned" │   │     │
│                     │ └───────────────────────────┘   │     │
│                     └──────────────┬──────────────────┘     │
│                                    │                        │
│                                    ▼                        │
│                     ┌─────────────────────────────┐         │
│                     │ DETERMINISTIC CALCULATOR    │         │
│                     │ (TypeScript, not AI)        │         │
│                     │                             │         │
│                     │ Critical × Fully Met = 10   │         │
│                     │ Critical × Not Met = 0      │         │
│                     │ Nice to Have × Partial = 1.5│         │
│                     │ ─────────────────────────── │         │
│                     │ Total: 11.5 / 23 = 50%      │         │
│                     └──────────────┬──────────────┘         │
│                                    │                        │
│                                    ▼                        │
│                     ┌─────────────────────────────┐         │
│                     │ Result: { score: 50,        │         │
│                     │   tier: "Average",          │         │
│                     │   assessments: [...],       │         │
│                     │   summary: "..." }          │         │
│                     └─────────────────────────────┘         │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

---

## Implementation

### Step 1: Database Schema Update

**File:** `supabase-ranking-migration.sql`

```sql
-- Add ranking columns to applications table
ALTER TABLE applications
ADD COLUMN IF NOT EXISTS ai_score integer
  CHECK (ai_score >= 0 AND ai_score <= 100),
ADD COLUMN IF NOT EXISTS ai_reasoning jsonb,
ADD COLUMN IF NOT EXISTS ai_match_tier text
  CHECK (ai_match_tier IN ('Top Match', 'Good Fit', 'Average', 'Low Fit')),
ADD COLUMN IF NOT EXISTS ranking_status text
  DEFAULT 'pending'
  CHECK (ranking_status IN ('pending', 'processing', 'completed', 'failed'));

-- Index for sorting by score
CREATE INDEX IF NOT EXISTS idx_applications_ai_score
  ON applications(ai_score DESC NULLS LAST);

-- Index for filtering by status
CREATE INDEX IF NOT EXISTS idx_applications_ranking_status
  ON applications(ranking_status);
```

### Step 2: Add Ranking Schemas

**File:** `src/lib/ai/schemas.ts` (additions to existing file)

```typescript
// ============================================
// RANKING AGENT SCHEMAS (Evidence-Based Scoring)
// ============================================

/**
 * Match status for a single requirement.
 * The LLM classifies, code calculates.
 */
export const MatchStatusSchema = z.enum([
  'Fully Met',     // Clear evidence candidate meets requirement
  'Partially Met', // Some evidence, but gaps or unclear
  'Not Met',       // Clear evidence candidate lacks requirement
  'Not Mentioned', // Neither JD nor application mentions this
]);

/**
 * Single requirement assessment.
 * This is the core unit of the checklist.
 */
export const CriterionAssessmentSchema = z.object({
  requirement: z.string()
    .describe('The specific skill, qualification, or requirement from the JD'),
  importance: z.enum(['Critical', 'Nice to Have'])
    .describe('Is this a mandatory requirement or a bonus?'),
  status: MatchStatusSchema
    .describe('Does the candidate meet this requirement?'),
  evidence: z.string()
    .describe('Direct quote or fact from candidate response proving this status'),
  reasoning: z.string()
    .describe('Brief explanation of why this classification was chosen'),
});

/**
 * Complete candidate analysis.
 * An array of assessments + qualitative summary.
 */
export const CandidateAnalysisSchema = z.object({
  assessments: z.array(CriterionAssessmentSchema)
    .min(3)
    .describe('Array of requirement assessments, one per JD requirement'),
  qualitative_summary: z.string()
    .describe('2-3 sentence overall impression for the recruiter'),
});

// ============================================
// SCORING CONFIGURATION (Tweakable in Code)
// ============================================

export const SCORING_CONFIG = {
  weights: {
    Critical: 10,      // Critical requirements are worth 10 points
    'Nice to Have': 3, // Nice-to-have worth 3 points
  },
  multipliers: {
    'Fully Met': 1.0,
    'Partially Met': 0.5,
    'Not Met': 0,
    'Not Mentioned': 0,
  },
  tiers: {
    topMatch: 85,   // >= 85%
    goodFit: 70,    // >= 70%
    average: 50,    // >= 50%
    lowFit: 0,      // < 50%
  },
} as const;

// ============================================
// TYPE EXPORTS
// ============================================

export type MatchStatus = z.infer<typeof MatchStatusSchema>;
export type CriterionAssessment = z.infer<typeof CriterionAssessmentSchema>;
export type CandidateAnalysis = z.infer<typeof CandidateAnalysisSchema>;

/**
 * Final ranking result with calculated score.
 */
export interface CandidateRankingResult {
  score: number;                                                  // 0-100, calculated
  tier: 'Top Match' | 'Good Fit' | 'Average' | 'Low Fit';        // Derived from score
  assessments: CriterionAssessment[];                            // The checklist
  summary: string;                                                // Qualitative summary
  metadata: {
    totalRequirements: number;
    criticalMet: number;
    criticalTotal: number;
    niceToHaveMet: number;
    niceToHaveTotal: number;
  };
}
```

### Step 3: Create Ranking Module

**File:** `src/lib/ai/ranking.ts`

```typescript
import { generateObject } from 'ai';
import { openai } from '@ai-sdk/openai';
import {
  CandidateAnalysisSchema,
  SCORING_CONFIG,
  type CriterionAssessment,
  type CandidateRankingResult,
} from './schemas';
import { AI_NoObjectGeneratedError, AI_APICallError } from 'ai';

// ============================================
// PII FIELD IDENTIFIERS (for bias reduction)
// ============================================

const PII_FIELD_PATTERNS = [
  /name/i,
  /email/i,
  /phone/i,
  /linkedin/i,
  /address/i,
  /photo/i,
  /gender/i,
  /age/i,
  /birth/i,
] as const;

function isPIIField(label: string): boolean {
  return PII_FIELD_PATTERNS.some(pattern => pattern.test(label));
}

// ============================================
// INPUT TYPES
// ============================================

export interface RankCandidateInput {
  jdText: string;
  candidateResponses: Record<string, unknown>;
  formFields: Array<{ id: string; label: string; type: string }>;
}

// ============================================
// DETERMINISTIC SCORING FUNCTIONS
// ============================================

/**
 * Calculate final score from assessments.
 * This is pure TypeScript - no LLM involvement.
 */
function calculateScore(assessments: CriterionAssessment[]): {
  score: number;
  metadata: CandidateRankingResult['metadata'];
} {
  let totalPossiblePoints = 0;
  let earnedPoints = 0;

  let criticalMet = 0;
  let criticalTotal = 0;
  let niceToHaveMet = 0;
  let niceToHaveTotal = 0;

  assessments.forEach(item => {
    // Get weight based on importance
    const weight = SCORING_CONFIG.weights[item.importance];
    totalPossiblePoints += weight;

    // Get multiplier based on match status
    const multiplier = SCORING_CONFIG.multipliers[item.status];
    earnedPoints += weight * multiplier;

    // Track stats
    if (item.importance === 'Critical') {
      criticalTotal++;
      if (item.status === 'Fully Met') criticalMet++;
    } else {
      niceToHaveTotal++;
      if (item.status === 'Fully Met') niceToHaveMet++;
    }
  });

  // Calculate percentage (avoid division by zero)
  const score = totalPossiblePoints > 0
    ? Math.round((earnedPoints / totalPossiblePoints) * 100)
    : 0;

  return {
    score,
    metadata: {
      totalRequirements: assessments.length,
      criticalMet,
      criticalTotal,
      niceToHaveMet,
      niceToHaveTotal,
    },
  };
}

/**
 * Derive tier from calculated score.
 */
function deriveTier(score: number): CandidateRankingResult['tier'] {
  const { tiers } = SCORING_CONFIG;
  if (score >= tiers.topMatch) return 'Top Match';
  if (score >= tiers.goodFit) return 'Good Fit';
  if (score >= tiers.average) return 'Average';
  return 'Low Fit';
}

// ============================================
// MAIN RANKING FUNCTION
// ============================================

export async function rankCandidate(
  input: RankCandidateInput
): Promise<CandidateRankingResult> {
  const { jdText, candidateResponses, formFields } = input;

  // 🛡️ STEP 1: Strip PII to reduce bias
  const sanitizedResponses = formFields
    .filter(field => !isPIIField(field.label))
    .map(field => ({
      question: field.label,
      answer: candidateResponses[field.id] ?? 'Not provided',
    }));

  // 🤖 STEP 2: Get assessments from LLM (Auditor role)
  const { object: analysis } = await generateObject({
    model: openai('gpt-4o'), // Consider gpt-4o-mini for cost optimization
    schema: CandidateAnalysisSchema,
    system: `You are HireDesk AI, a forensic auditor for candidate applications.

Your role is to EXTRACT FACTS and VERIFY MATCHES, not to judge or score.

Instructions:
1. Read the Job Description and identify distinct requirements (skills, experience, traits)
2. For each requirement, determine if the candidate meets it based ONLY on the text provided
3. Classify each as: Fully Met, Partially Met, Not Met, or Not Mentioned
4. Cite specific evidence from the candidate's responses
5. Mark requirements as "Critical" or "Nice to Have" based on the JD language

Be objective. Do not infer information that isn't explicitly stated.
If something is ambiguous, classify as "Partially Met" with explanation.`,
    prompt: `Analyze this candidate against the Job Description.

## Job Description
${jdText}

## Candidate Application Responses
${JSON.stringify(sanitizedResponses, null, 2)}

Extract 5-15 distinct requirements from the JD and assess each one.`,
    temperature: 0.3, // Lower temperature for consistency
  });

  // 🧮 STEP 3: Calculate score DETERMINISTICALLY
  const { score, metadata } = calculateScore(analysis.assessments);
  const tier = deriveTier(score);

  return {
    score,
    tier,
    assessments: analysis.assessments,
    summary: analysis.qualitative_summary,
    metadata,
  };
}

// ============================================
// ERROR HANDLING
// ============================================

export class RankingError extends Error {
  constructor(
    message: string,
    public readonly cause?: unknown,
    public readonly retryable: boolean = false
  ) {
    super(message);
    this.name = 'RankingError';
  }
}

export async function rankCandidateSafe(
  input: RankCandidateInput
): Promise<
  | { success: true; data: CandidateRankingResult }
  | { success: false; error: RankingError }
> {
  try {
    const result = await rankCandidate(input);
    return { success: true, data: result };
  } catch (error) {
    if (error instanceof AI_NoObjectGeneratedError) {
      return {
        success: false,
        error: new RankingError(
          'AI could not analyze the application. It may lack sufficient data.',
          error,
          true
        ),
      };
    }
    if (error instanceof AI_APICallError) {
      return {
        success: false,
        error: new RankingError(
          'Failed to connect to AI service. Please try again.',
          error,
          true
        ),
      };
    }
    return {
      success: false,
      error: new RankingError('Unexpected error during ranking', error, false),
    };
  }
}
```

### Step 4: Create API Route

**File:** `src/app/api/ai/rank-candidate/route.ts`

```typescript
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { rankCandidateSafe } from '@/lib/ai/ranking';

export async function POST(request: NextRequest) {
  try {
    const { applicationId } = await request.json();

    if (!applicationId) {
      return NextResponse.json(
        { error: 'applicationId is required' },
        { status: 400 }
      );
    }

    const supabase = await createClient();

    // 1. Mark as processing
    await supabase
      .from('applications')
      .update({ ranking_status: 'processing' })
      .eq('id', applicationId);

    // 2. Fetch application with related data
    const { data: application, error: fetchError } = await supabase
      .from('applications')
      .select(`
        *,
        form_schemas!inner (
          schema,
          job_requisitions!inner (
            jd_text,
            title
          )
        )
      `)
      .eq('id', applicationId)
      .single();

    if (fetchError || !application) {
      return NextResponse.json(
        { error: 'Application not found' },
        { status: 404 }
      );
    }

    const jdText = application.form_schemas.job_requisitions.jd_text;
    const formSchema = application.form_schemas.schema as {
      fields: Array<{ id: string; label: string; type: string }>;
    };

    if (!jdText) {
      return NextResponse.json(
        { error: 'Job description not found for this application' },
        { status: 400 }
      );
    }

    // 3. Run ranking
    const result = await rankCandidateSafe({
      jdText,
      candidateResponses: application.responses as Record<string, unknown>,
      formFields: formSchema.fields,
    });

    if (!result.success) {
      await supabase
        .from('applications')
        .update({ ranking_status: 'failed' })
        .eq('id', applicationId);

      return NextResponse.json(
        { error: result.error.message, retryable: result.error.retryable },
        { status: 422 }
      );
    }

    // 4. Save results
    const { error: updateError } = await supabase
      .from('applications')
      .update({
        ai_score: result.data.score,
        ai_match_tier: result.data.tier,
        ai_reasoning: result.data, // Full checklist stored as JSONB
        ranking_status: 'completed',
      })
      .eq('id', applicationId);

    if (updateError) {
      console.error('Failed to save ranking:', updateError);
      return NextResponse.json(
        { error: 'Failed to save ranking results' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      ranking: result.data,
    });
  } catch (error) {
    console.error('Ranking endpoint error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
```

### Step 5: Update Type Definitions

**File:** `src/types/database.ts` (additions)

```typescript
// ============================================
// RANKING TYPES (Evidence-Based Scoring)
// ============================================

export type MatchStatus = 'Fully Met' | 'Partially Met' | 'Not Met' | 'Not Mentioned';

export interface CriterionAssessment {
  requirement: string;
  importance: 'Critical' | 'Nice to Have';
  status: MatchStatus;
  evidence: string;
  reasoning: string;
}

export interface AIReasoningData {
  score: number;
  tier: 'Top Match' | 'Good Fit' | 'Average' | 'Low Fit';
  assessments: CriterionAssessment[];
  summary: string;
  metadata: {
    totalRequirements: number;
    criticalMet: number;
    criticalTotal: number;
    niceToHaveMet: number;
    niceToHaveTotal: number;
  };
}

export interface ApplicationWithRanking extends Application {
  ai_score: number | null;
  ai_match_tier: 'Top Match' | 'Good Fit' | 'Average' | 'Low Fit' | null;
  ai_reasoning: AIReasoningData | null;
  ranking_status: 'pending' | 'processing' | 'completed' | 'failed';
}
```

---

## File Structure (After Implementation)

```
src/
├── lib/
│   ├── ai/
│   │   ├── schemas.ts          ← UPDATED: Add ranking schemas
│   │   └── ranking.ts          ← NEW: Ranking logic
│   └── supabase/
│       └── ...
├── app/
│   └── api/
│       ├── generate-form/      ← (from Structured Outputs plan)
│       └── ai/
│           └── rank-candidate/
│               └── route.ts    ← NEW
└── types/
    └── database.ts             ← UPDATED: Add ranking types
```

---

## UI Design Implications

The checklist pattern enables a **much better UI** than a simple score:

### Candidate Card (List View)
```
┌─────────────────────────────────────────────────────────────┐
│ John D.                                           Score: 72 │
│ Applied 2 hours ago                              ┌─────────┐│
│                                                  │ Good Fit││
│ ✅ React (Critical)                              └─────────┘│
│ ✅ Node.js (Critical)                                       │
│ ⚠️ TypeScript (Critical) - "Used briefly"                   │
│ ❌ AWS (Nice to Have)                                       │
│                                                             │
│ [View Full Profile]                    [Rank Next Candidate]│
└─────────────────────────────────────────────────────────────┘
```

### Candidate Detail (Expanded View)
```
┌─────────────────────────────────────────────────────────────┐
│ Requirements Checklist                                      │
├─────────────────────────────────────────────────────────────┤
│ CRITICAL REQUIREMENTS (3/4 met)                             │
│                                                             │
│ ✅ React.js - 3+ years                                      │
│    Evidence: "I have 5 years of React experience..."        │
│                                                             │
│ ✅ Node.js backend development                              │
│    Evidence: "Built REST APIs with Express for 3 years..."  │
│                                                             │
│ ⚠️ TypeScript proficiency                                   │
│    Evidence: "Used TypeScript briefly on one project"       │
│    → Partially Met: Limited experience mentioned            │
│                                                             │
│ ❌ CI/CD pipeline experience                                │
│    Evidence: Not mentioned in application                   │
│                                                             │
├─────────────────────────────────────────────────────────────┤
│ NICE TO HAVE (1/2 met)                                      │
│                                                             │
│ ✅ GraphQL experience                                       │
│ ❌ AWS certification                                        │
└─────────────────────────────────────────────────────────────┘
```

---

## Testing Plan

### Unit Tests

| Test Case | Input | Expected Output |
|-----------|-------|-----------------|
| Calculate score with all met | 5 Critical, all Fully Met | 100% |
| Calculate score with none met | 5 Critical, all Not Met | 0% |
| Calculate score mixed | 3 Critical (2 met), 2 Nice (1 met) | ~67% |
| PII stripping | Fields with name, email | Excluded from analysis |

### Integration Tests

1. **End-to-End Ranking**
   - Create application → Trigger ranking → Verify DB has score + assessments

2. **High-Fit Candidate**
   - Application with all requirements → Score > 85, tier = "Top Match"

3. **Low-Fit Candidate**
   - Application missing critical requirements → Score < 50, tier = "Low Fit"

### Cost Benchmarking (Future)

| Model | Avg Tokens | Cost per Ranking | Quality |
|-------|------------|------------------|---------|
| gpt-4o | TBD | TBD | Baseline |
| gpt-4o-mini | TBD | TBD | Compare |

---

## Risks & Mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| LLM misclassifies requirements | Medium | Use low temperature (0.3), require evidence |
| Too few/many requirements extracted | Medium | Prompt instructs 5-15; validate in code |
| High token cost at scale | Medium | Benchmark gpt-4o-mini vs gpt-4o |
| Inconsistent importance marking | Low | Clear prompt instructions, review samples |

---

## Future Enhancements

1. **Batch Ranking** - Rank multiple candidates in parallel
2. **Custom Weights** - Let recruiters adjust Critical vs Nice-to-Have weights
3. **Comparison View** - Side-by-side checklist of two candidates
4. **Re-ranking** - Allow manual override of individual assessments

---

## References

- [Vercel AI SDK - generateObject](https://ai-sdk.dev/docs/ai-sdk-core/generating-structured-data)
- [HireDesk PRD](notion://2b146489273681d0a1fff3cca69e17d1)
- [AI PRD: Recruiting Agent](notion://2cd46489273681afadade4dd9aba6ad0)
- [Implement AI Ranking Task](notion://2cd46489273681ab8419d4aa3115939e)
