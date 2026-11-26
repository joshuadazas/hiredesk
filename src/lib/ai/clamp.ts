import type { CandidateAnalysisV2 } from './schemas'

function clampInt(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(n)))
}

function normalizeToolName(name: string): string {
  return name.trim().toLowerCase()
}

function ratingForTool(
  toolName: string,
  toolRatings: Array<{ tool: string; rating: number }>
): number | undefined {
  const target = normalizeToolName(toolName)
  const exact = toolRatings.find((t) => normalizeToolName(t.tool) === target)
  if (exact) return exact.rating
  const partial = toolRatings.find(
    (t) =>
      normalizeToolName(t.tool).includes(target) ||
      target.includes(normalizeToolName(t.tool))
  )
  return partial?.rating
}

/**
 * Apply post-LLM clamps so scorer inputs stay in trusted ranges.
 */
export function clampCandidateAnalysis(
  analysis: CandidateAnalysisV2,
  toolRatings: Array<{ tool: string; rating: number }>
): CandidateAnalysisV2 {
  const toolAssessments = analysis.toolAssessments.map((ta) => {
    const fromForm = ratingForTool(ta.tool, toolRatings)
    const selfRating = clampInt(fromForm ?? ta.selfRating, 1, 5)
    return { ...ta, selfRating }
  })

  const deductions = analysis.polish.deductions.map((d) => ({
    ...d,
    penalty: clampInt(d.penalty, 0, 10),
  }))

  const oneSentenceSummary =
    analysis.oneSentenceSummary.length > 250
      ? analysis.oneSentenceSummary.slice(0, 250)
      : analysis.oneSentenceSummary

  return {
    ...analysis,
    toolAssessments,
    polish: { ...analysis.polish, deductions },
    oneSentenceSummary,
  }
}