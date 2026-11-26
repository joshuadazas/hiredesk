/**
 * Build salary budget context when screening should run (salary_max > 0).
 * salary_min may be 0; only max is required for screening.
 */
export function buildBudgetContext(
  salary_min: number | null | undefined,
  salary_max: number | null | undefined
): { salary_min: number; salary_max: number } | undefined {
  if (salary_max == null || salary_max <= 0) {
    return undefined
  }
  return {
    salary_min: salary_min ?? 0,
    salary_max,
  }
}