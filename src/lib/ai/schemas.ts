import { z } from 'zod';

// ============================================
// FORM GENERATION SCHEMAS
// ============================================

export const FormFieldSchema = z.object({
  id: z.string().describe('Unique field identifier (field_1, field_2, etc.)'),
  type: z.enum(['text', 'email', 'tel', 'textarea', 'checkbox', 'scale', 'salary'])
    .describe('Input field type - salary is for monthly USD compensation expectations'),
  label: z.string().describe('Human-readable field label'),
  required: z.boolean().describe('Whether the field is required'),
  maxLength: z.number().nullable().describe('Max characters for text/textarea fields, null if not applicable'),
  options: z.array(z.string()).nullable().describe('Options for checkbox fields, null if not applicable'),
  min: z.number().nullable().describe('Min value for scale fields, null if not applicable'),
  max: z.number().nullable().describe('Max value for scale fields, null if not applicable'),
});

/** Loose schema for Anthropic structured output (no numeric array min). */
export const FormSchemaDataSchema = z.object({
  job_title: z.string().describe('Title of the job position'),
  department: z.string().describe('Department or team for this role'),
  fields: z.array(FormFieldSchema).describe('Application form fields array (at least 4)'),
});

export const FormSchemaDataStrictSchema = FormSchemaDataSchema.extend({
  fields: z.array(FormFieldSchema).min(4),
});

// ============================================
// TYPE EXPORTS (Form Generation)
// ============================================

export type FormFieldData = z.infer<typeof FormFieldSchema>;
export type FormSchemaData = z.infer<typeof FormSchemaDataStrictSchema>;

// ============================================
// RANKING AGENT SCHEMAS (Evidence-Based Scoring)
// ============================================
// The LLM acts as an Auditor (extracts facts, verifies matches),
// while code acts as the Judge (calculates scores deterministically).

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
// TYPE EXPORTS (Ranking)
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

// ============================================
// RANKING AGENT V2 SCHEMAS
// ============================================
// V2 separates: Text Evidence (70%) + Tool Composite (20%) + Polish (10%)
// Checkboxes/ratings are NOT evidence without supporting text.

/**
 * Evidence level classification for text answers.
 */
export const EvidenceLevelSchema = z.enum([
  'Strong',   // Specific example with metrics/outcomes
  'Moderate', // Specific example without metrics
  'Weak',     // Vague mention or claim without detail
  'None',     // Not mentioned
]);

/**
 * Text quality classification for tool mentions.
 */
export const TextQualitySchema = z.enum([
  'Specific', // Describes how they used the tool with examples
  'General',  // Mentions the tool but no specifics
  'None',     // No text about this tool
]);

/**
 * Text evidence assessment for a single requirement.
 */
export const TextEvidenceAssessmentSchema = z.object({
  requirement: z.string()
    .describe('The specific skill, qualification, or requirement from the JD'),
  importance: z.enum(['Critical', 'Nice to Have'])
    .describe('Is this a mandatory requirement or a bonus?'),
  evidenceLevel: EvidenceLevelSchema
    .describe('How strong is the evidence in text answers?'),
  quote: z.string()
    .describe('Direct quote from application that supports this classification'),
  analysis: z.string()
    .describe('Brief explanation of why this evidence level was assigned'),
});

/**
 * Tool proficiency assessment combining rating + text quality.
 */
const ToolAssessmentStrictSchema = z.object({
  tool: z.string()
    .describe('Name of the tool (e.g., "n8n", "Notion")'),
  selfRating: z.number().min(1).max(5)
    .describe('Candidate self-rating from form (1-5)'),
  textQuality: TextQualitySchema
    .describe('Quality of text evidence about this tool'),
  quote: z.string().nullable()
    .describe('Quote about tool usage, or null if none'),
  analysis: z.string()
    .describe('Brief explanation of text quality classification'),
});

/** LLM structured-output schema (no min/max on numbers). */
export const ToolAssessmentSchema = ToolAssessmentStrictSchema.extend({
  selfRating: z.number().describe('Candidate self-rating from form (1-5)'),
});

/**
 * Polish/writing quality assessment.
 */
export const PolishDeductionSchema = z.object({
  issue: z.string()
    .describe('Type of issue (e.g., "typos", "grammar", "incomplete sentence")'),
  example: z.string()
    .describe('Specific example from the application'),
  penalty: z.number()
    .describe('Points to deduct (positive number)'),
});

export const PolishAssessmentSchema = z.object({
  deductions: z.array(PolishDeductionSchema)
    .describe('List of polish issues found'),
  overallImpression: z.enum(['Polished', 'Acceptable', 'Needs Work', 'Poor'])
    .describe('Overall writing quality impression'),
});

/**
 * Complete V2 candidate analysis.
 */
export const CandidateAnalysisV2Schema = z.object({
  textEvidence: z.array(TextEvidenceAssessmentSchema)
    .min(1)
    .describe('Assessment of text answers against JD requirements'),
  toolAssessments: z.array(ToolAssessmentSchema)
    .describe('Assessment of tool proficiency claims'),
  polish: PolishAssessmentSchema
    .describe('Writing quality assessment'),
  oneSentenceSummary: z.string()
    .describe('One sentence summary for recruiter (max 250 characters)'),
});

export const CandidateAnalysisV2StrictSchema = CandidateAnalysisV2Schema.extend({
  toolAssessments: z.array(ToolAssessmentStrictSchema),
  oneSentenceSummary: z.string().max(250),
});

// ============================================
// V2 SCORING CONFIGURATION
// ============================================

export const SCORING_CONFIG_V2 = {
  // Component weights (must sum to 1.0)
  weights: {
    textEvidence: 0.70,
    toolComposite: 0.20,
    polish: 0.10,
  },

  // Evidence level multipliers for text answers
  evidenceMultipliers: {
    Strong: 1.0,    // Specific + metrics
    Moderate: 0.6,  // Specific, no metrics
    Weak: 0.25,     // Vague/generic
    None: 0,        // Not mentioned
  },

  // Text quality multipliers for tool composite score
  textQualityMultipliers: {
    Specific: 1.0,  // Describes actual usage
    General: 0.5,   // Just mentions tool
    None: 0.25,     // No text (rating only = mostly discounted)
  },

  // Importance weights for requirements
  importanceWeights: {
    Critical: 10,
    'Nice to Have': 3,
  },

  // Polish scoring
  polish: {
    baseScore: 80,
    floor: 50,      // Minimum polish score
    deductions: {
      typos: 10,
      grammarIssues: 10,
      incompleteSentences: 5,
      veryShortAnswers: 10,
    },
  },

  // Tier thresholds (calibrated for normal distribution mean=50, SD=10)
  tiers: {
    topMatch: 70,   // ~top 2-5%
    goodFit: 60,    // ~top 15%
    average: 45,    // middle
    lowFit: 0,      // bottom
  },

  salary: {
    autoRejectOverBudgetPct: 10,
  },
} as const;

// ============================================
// V2 TYPE EXPORTS
// ============================================

export type EvidenceLevel = z.infer<typeof EvidenceLevelSchema>;
export type TextQuality = z.infer<typeof TextQualitySchema>;
export type TextEvidenceAssessment = z.infer<typeof TextEvidenceAssessmentSchema>;
export type ToolAssessment = z.infer<typeof ToolAssessmentSchema>;
export type PolishDeduction = z.infer<typeof PolishDeductionSchema>;
export type PolishAssessment = z.infer<typeof PolishAssessmentSchema>;
export type CandidateAnalysisV2 = z.infer<typeof CandidateAnalysisV2Schema>;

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

/**
 * V2 ranking result with three-component scoring.
 */
export interface CandidateRankingResultV2 {
  score: number;
  tier: 'Top Match' | 'Good Fit' | 'Average' | 'Low Fit';
  recommendation: 'Move Forward' | 'Maybe' | 'Pass';
  summary: string;

  // Component scores (0-100 each)
  components: {
    textEvidence: number;
    toolComposite: number;
    polish: number;
  };

  // Full analysis for auditing
  analysis: CandidateAnalysisV2;

  // Metadata
  metadata: {
    totalRequirements: number;
    strongEvidence: number;
    moderateEvidence: number;
    weakEvidence: number;
    toolsAssessed: number;
    polishDeductions: number;
  };

  // Salary screening result
  salaryScreening: SalaryScreeningResult;
}
