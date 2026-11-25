import { generateObject } from 'ai';
import { openai } from '@ai-sdk/openai';
import {
  CandidateAnalysisSchema,
  SCORING_CONFIG,
  type CriterionAssessment,
  type CandidateRankingResult,
} from './schemas';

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

  // Step 1: Strip PII to reduce bias
  const sanitizedResponses = formFields
    .filter(field => !isPIIField(field.label))
    .map(field => ({
      question: field.label,
      answer: candidateResponses[field.id] ?? 'Not provided',
    }));

  // Step 2: Get assessments from LLM (Auditor role)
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

  // Step 3: Calculate score DETERMINISTICALLY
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
    // Handle AI SDK specific errors by checking error name
    if (error instanceof Error) {
      if (error.name === 'AI_NoObjectGeneratedError') {
        return {
          success: false,
          error: new RankingError(
            'AI could not analyze the application. It may lack sufficient data.',
            error,
            true
          ),
        };
      }
      if (error.name === 'AI_APICallError') {
        return {
          success: false,
          error: new RankingError(
            'Failed to connect to AI service. Please try again.',
            error,
            true
          ),
        };
      }
    }
    return {
      success: false,
      error: new RankingError('Unexpected error during ranking', error, false),
    };
  }
}
