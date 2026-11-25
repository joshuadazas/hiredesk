# Ranking Agent V2 Implementation Plan

> **Status**: Planning
> **Created**: 2026-01-02
> **Based on**: Requirements interview with stakeholder

---

## 1. Problem Statement

The current ranking agent (v1) is "gullible" - it treats checkbox selections and self-ratings as evidence of competence. A candidate who clicks "Sales Automation" and rates themselves "4/5 in n8n" gets high scores without demonstrating actual ability.

**Example Failure:**
- Candidate: Joshua Daza
- Actual quality: Vague answers, typos ("onze for notion"), no specific examples
- V1 Score: 81% "Good Fit"
- Should be: ~30-40% "Low Fit"

---

## 2. Requirements (from Stakeholder Interview)

### 2.1 Core Objective
Surface top candidates for video interviews. The ranking should identify who is worth the company's time.

### 2.2 What Makes a Top Candidate
| Signal | Description |
|--------|-------------|
| **Receipts** | Specific examples with numbers/outcomes ("processed 500 leads/week") |
| **Role Awareness** | Shows they understand the company and how they'd contribute |
| **Clean Communication** | No fluff, confident, human answers |

### 2.3 Field Evaluation Rules
| Field Type | Evaluation Rule |
|------------|-----------------|
| **Text (behavioral)** | Primary signal - this is where receipts live |
| **Checkboxes** | Worthless without supporting text. No text = no credit |
| **Tool Ratings (1-5)** | Composite score: rating × text quality multiplier |

### 2.4 Grammar/Polish
- Important but not a dealbreaker
- "Polished enough" is the bar
- Sloppy writing hints at sloppy thinking
- Flag issues but don't heavily penalize

### 2.5 Score Distribution
- Normal distribution: mean=50, SD=10
- Focus on upper tail (identifying top performers)
- Top Match should be rare (~5-10% of applicants)

### 2.6 Output Requirements
- Recruiters need: **Score + Tier + Go/No-Go**
- Full checklist NOT needed in UI (can be stored for auditing)

---

## 3. Scoring Model Design

### 3.1 Three-Component Score

```
Final Score = (Text Evidence Score × 0.70)
            + (Tool Composite Score × 0.20)
            + (Polish Score × 0.10)
```

### 3.2 Component Definitions

#### A. Text Evidence Score (70% weight)
Evaluates behavioral/text answers against JD requirements.

**Evaluation Criteria:**
- Does the answer demonstrate the requirement with specifics?
- Are there "receipts" (numbers, outcomes, concrete examples)?
- Does it show role awareness?

**Scoring:**
| Evidence Level | Multiplier | Example |
|----------------|------------|---------|
| Strong (specific + metrics) | 1.0 | "Built n8n workflow processing 500 leads/week, reduced manual entry 80%" |
| Moderate (specific, no metrics) | 0.6 | "Built several n8n workflows for lead processing" |
| Weak (vague/generic) | 0.25 | "I use n8n a lot, very efficient" |
| None | 0 | No relevant text |

#### B. Tool Composite Score (20% weight)
Combines self-rating with text quality about tool use.

```
Tool Score = (Self Rating / 5) × Text Quality Multiplier
```

**Text Quality Multipliers:**
| Text Quality | Multiplier |
|--------------|------------|
| Specific examples of tool use | 1.0 |
| General mention of tool | 0.5 |
| No text about tool | 0.25 |

**Example:**
- Rating: 4/5 in n8n
- Text: "i use it a lot" (vague)
- Score: (4/5) × 0.5 = 0.4 (40% of possible points)

#### C. Polish Score (10% weight)
Baseline of 80, with deductions for issues.

**Deductions:**
| Issue | Penalty |
|-------|---------|
| Multiple typos/spelling errors | -10 |
| Grammar issues affecting clarity | -10 |
| Incomplete sentences | -5 |
| Very short answers to open questions | -10 |

**Floor:** 50 (even poor writing doesn't zero out)

### 3.3 Tier Thresholds (Calibrated to Normal Distribution)

| Tier | Score Range | Expected % | Action |
|------|-------------|------------|--------|
| **Top Match** | ≥70 | ~2-5% | Fast-track to video |
| **Good Fit** | 60-69 | ~10-15% | Worth a video |
| **Average** | 45-59 | ~50% | Maybe, if pipeline thin |
| **Low Fit** | <45 | ~30% | Pass |

---

## 4. Architecture Changes

### 4.1 Schema Updates (`src/lib/ai/schemas.ts`)

```typescript
// NEW: Text Evidence Assessment
export const TextEvidenceAssessmentSchema = z.object({
  requirement: z.string(),
  importance: z.enum(['Critical', 'Nice to Have']),
  evidenceLevel: z.enum(['Strong', 'Moderate', 'Weak', 'None']),
  quote: z.string().describe('Direct quote from application'),
  analysis: z.string().describe('Why this evidence level was assigned'),
});

// NEW: Tool Assessment
export const ToolAssessmentSchema = z.object({
  tool: z.string(),
  selfRating: z.number().min(1).max(5),
  textQuality: z.enum(['Specific', 'General', 'None']),
  quote: z.string().nullable(),
  compositeScore: z.number(), // Calculated: (rating/5) × multiplier
});

// NEW: Polish Assessment
export const PolishAssessmentSchema = z.object({
  baseScore: z.literal(80),
  deductions: z.array(z.object({
    issue: z.string(),
    penalty: z.number(),
  })),
  finalScore: z.number(),
  examples: z.array(z.string()).describe('Specific examples of issues'),
});

// UPDATED: Complete Analysis
export const CandidateAnalysisV2Schema = z.object({
  textEvidence: z.array(TextEvidenceAssessmentSchema),
  toolAssessments: z.array(ToolAssessmentSchema),
  polish: PolishAssessmentSchema,
  recommendation: z.enum(['Move Forward', 'Maybe', 'Pass']),
  oneSentenceSummary: z.string().max(200),
});
```

### 4.2 Scoring Configuration Updates

```typescript
export const SCORING_CONFIG_V2 = {
  weights: {
    textEvidence: 0.70,
    toolComposite: 0.20,
    polish: 0.10,
  },

  evidenceMultipliers: {
    Strong: 1.0,
    Moderate: 0.6,
    Weak: 0.25,
    None: 0,
  },

  textQualityMultipliers: {
    Specific: 1.0,
    General: 0.5,
    None: 0.25,
  },

  importanceWeights: {
    Critical: 10,
    'Nice to Have': 3,
  },

  tiers: {
    topMatch: 70,
    goodFit: 60,
    average: 45,
    lowFit: 0,
  },

  polishDeductions: {
    multipleTypos: -10,
    grammarIssues: -10,
    incompleteSentences: -5,
    veryShortAnswers: -10,
  },

  polishFloor: 50,
} as const;
```

### 4.3 New Ranking Module (`src/lib/ai/ranking-v2.ts`)

**Functions:**
1. `analyzeCandidate()` - LLM call to extract evidence, tool use, polish issues
2. `calculateTextEvidenceScore()` - Deterministic scoring of requirements
3. `calculateToolCompositeScore()` - Deterministic tool scoring
4. `calculatePolishScore()` - Deterministic polish scoring
5. `calculateFinalScore()` - Weighted combination
6. `deriveTier()` - Map score to tier
7. `deriveRecommendation()` - Map tier to go/no-go

### 4.4 Prompt Strategy

**Role:** The LLM is an **Evidence Extractor**, not a judge.

**System Prompt:**
```
You are HireDesk AI, a recruiting assistant tasked with evaluating candidate applications against a job description. Your job is to find and classify evidence of the requirements in the job description. The scoring system will handle the math.

FOR EACH JD REQUIREMENT:
1. Search the text answers for evidence of this skill/experience
2. Classify evidence level:
   - Strong: Specific example with metrics/outcomes
   - Moderate: Specific example without metrics
   - Weak: Vague mention or claim without detail
   - None: Not mentioned
3. Quote the exact text that supports your classification

FOR TOOL PROFICIENCY:
1. Note the self-rating (1-5)
2. Search text for mentions of this tool
3. Classify text quality: Specific (how they used it), General (just mentioned), None

FOR POLISH:
1. Note any typos, grammar issues, incomplete sentences
2. Note any very short answers to open-ended questions
3. List specific examples

DO NOT:
- Assign scores (the system calculates those)
- Give candidates benefit of the doubt
- Treat checkbox selections as evidence
- Treat self-ratings as evidence 
```

---

## 5. Implementation Steps

### Phase 1: Schema & Types (Est: 1 hour)
- [ ] Create `SCORING_CONFIG_V2` in `schemas.ts`
- [ ] Add new Zod schemas for V2 analysis
- [ ] Update TypeScript types in `database.ts`
- [ ] Keep V1 schemas for backwards compatibility

### Phase 2: Ranking Logic (Est: 2 hours)
- [ ] Create `src/lib/ai/ranking-v2.ts`
- [ ] Implement `analyzeCandidate()` with new prompt
- [ ] Implement deterministic scoring functions
- [ ] Implement tier and recommendation derivation
- [ ] Add error handling and safe wrapper

### Phase 3: API Route (Est: 30 min)
- [ ] Update `/api/ai/rank-candidate/route.ts` to use V2
- [ ] Or create `/api/ai/rank-candidate-v2/route.ts` for A/B testing

### Phase 4: Testing (Est: 1 hour)
- [ ] Update `scripts/test-ranking.ts` for V2
- [ ] Test with Joshua Daza application (should be Low Fit)
- [ ] Create test cases for each tier
- [ ] Verify score distribution

### Phase 5: Database (Est: 15 min)
- [ ] No schema changes needed (ai_reasoning JSONB handles new structure)
- [ ] Consider adding `ranking_version` column for A/B tracking

---

## 6. Test Cases

### 6.1 Expected Results for Joshua Daza

**Current (V1):** 81% Good Fit

**Expected (V2):**

| Component | Calculation | Score |
|-----------|-------------|-------|
| Text Evidence | 2 weak answers × 0.25 = low | ~25/100 |
| Tool Composite | (4/5) × 0.5 (vague text) = 0.4 | ~40/100 |
| Polish | 80 - 10 (typos) - 10 (short answers) = 60 | 60/100 |
| **Weighted Final** | (25×0.7) + (40×0.2) + (60×0.1) | **31.5%** |

**Tier:** Low Fit
**Recommendation:** Pass

### 6.2 Test Case: Strong Candidate

```json
{
  "n8n_experience": "Built a lead processing workflow in n8n that handles 500+ leads/week from HubSpot. Reduced manual data entry by 80% and cut response time from 24h to 2h.",
  "notion_experience": "Created our team's sales playbook in Notion with linked databases tracking deal stages, win/loss analysis, and automated weekly reports.",
  "tool_rating_n8n": 5,
  "tool_rating_notion": 4
}
```

**Expected:**
- Text Evidence: Strong (specific + metrics) → ~85/100
- Tool Composite: High rating + specific text → ~90/100
- Polish: Clean writing → 80/100
- **Final:** ~85% Top Match

### 6.3 Test Case: Medium Candidate

```json
{
  "n8n_experience": "I've built several automation workflows in n8n for lead management and data syncing between tools.",
  "notion_experience": "Use Notion daily for project tracking and documentation. Built dashboards for team visibility.",
  "tool_rating_n8n": 4,
  "tool_rating_notion": 4
}
```

**Expected:**
- Text Evidence: Moderate (specific but no metrics) → ~55/100
- Tool Composite: Good rating + general text → ~60/100
- Polish: Clean → 80/100
- **Final:** ~58% Average/borderline Good Fit

---

## 7. Success Criteria

1. **Joshua Daza scores <45%** (Low Fit, Pass)
2. **Score distribution** approximates normal with mean ~50
3. **Top Match is rare** (<10% of candidates)
4. **Recruiters trust the rankings** (spot-check validation)
5. **No false negatives** on clearly strong candidates

---

## 8. Future Enhancements (Out of Scope for V2)

1. **Rubric Generation** - Generate scoring rubric at form creation time
2. **Role-Aware Grammar** - Detect customer-facing roles and weight grammar higher
3. **Calibration Mode** - Let recruiters rate candidates and tune thresholds
4. **Batch Ranking** - Rank all applicants for a role and show relative position

---

## 9. Rollout Plan

1. **Implement V2** alongside V1 (no breaking changes)
2. **Test with existing applications** - compare V1 vs V2 scores
3. **Stakeholder review** - validate V2 rankings make sense
4. **Switch default** to V2 once validated
5. **Deprecate V1** after 30 days

---

## Appendix: Interview Notes

**Stakeholder Quotes:**
- "If they've done it, show it. Clear examples, numbers, or outcomes make our eyes light up."
- "Checkboxes? Only as strong as the story behind them. No text = no score."
- "Text fields? Goldmine. That's where real signals live."
- "Sloppy writing usually hints at sloppy thinking."
- "We need sharp minds, not spellcheckers."
