/**
 * Test script for salary screening functionality
 * Run with: npx tsx scripts/test-salary-screening.ts
 */

import { screenSalaryExpectation } from '../src/lib/ai/ranking-v2'
import type { SalaryScreeningResult } from '../src/lib/ai/schemas'

interface FormField {
  id: string
  label: string
  type: string
  options?: string[] | null
}

interface BudgetContext {
  salary_min: number
  salary_max: number
}

interface TestCase {
  name: string
  responses: Record<string, unknown>
  fields: FormField[]
  budget: BudgetContext | undefined
  expected: Partial<SalaryScreeningResult>
}

const testCases: TestCase[] = [
  {
    name: 'Within budget',
    responses: { salary_expectation: 4000 },
    fields: [{ id: 'salary_expectation', type: 'salary', label: 'Salary Expectation' }],
    budget: { salary_min: 3000, salary_max: 5000 },
    expected: { withinBudget: true, autoRejected: false, performed: true },
  },
  {
    name: 'Exactly at budget max',
    responses: { salary_expectation: 5000 },
    fields: [{ id: 'salary_expectation', type: 'salary', label: 'Salary Expectation' }],
    budget: { salary_min: 3000, salary_max: 5000 },
    expected: { withinBudget: true, autoRejected: false, performed: true },
  },
  {
    name: 'Over budget by 5% (not auto-rejected)',
    responses: { salary_expectation: 5250 },
    fields: [{ id: 'salary_expectation', type: 'salary', label: 'Salary Expectation' }],
    budget: { salary_min: 3000, salary_max: 5000 },
    expected: { withinBudget: false, autoRejected: false, performed: true, overBudgetPercentage: 5 },
  },
  {
    name: 'Over budget by 10% exactly (not auto-rejected)',
    responses: { salary_expectation: 5500 },
    fields: [{ id: 'salary_expectation', type: 'salary', label: 'Salary Expectation' }],
    budget: { salary_min: 3000, salary_max: 5000 },
    expected: { withinBudget: false, autoRejected: false, performed: true, overBudgetPercentage: 10 },
  },
  {
    name: 'Over budget by 11% (auto-reject)',
    responses: { salary_expectation: 3330 },
    fields: [{ id: 'salary_expectation', type: 'salary', label: 'Salary Expectation' }],
    budget: { salary_min: 0, salary_max: 3000 },
    expected: { withinBudget: false, autoRejected: true, performed: true, overBudgetPercentage: 11 },
  },
  {
    name: 'Over budget by 20% - auto reject',
    responses: { salary_expectation: 6000 },
    fields: [{ id: 'salary_expectation', type: 'salary', label: 'Salary Expectation' }],
    budget: { salary_min: 3000, salary_max: 5000 },
    expected: { withinBudget: false, autoRejected: true, performed: true, overBudgetPercentage: 20 },
  },
  {
    name: 'salary_min zero: expectation over max by >10%',
    responses: { salary_expectation: 4000 },
    fields: [{ id: 'salary_expectation', type: 'salary', label: 'Salary Expectation' }],
    budget: { salary_min: 0, salary_max: 3000 },
    expected: { withinBudget: false, autoRejected: true, performed: true, overBudgetPercentage: 33 },
  },
  {
    name: 'No budget defined',
    responses: { salary_expectation: 4000 },
    fields: [{ id: 'salary_expectation', type: 'salary', label: 'Salary Expectation' }],
    budget: undefined,
    expected: { withinBudget: null, autoRejected: false, performed: true, candidateExpectation: 4000 },
  },
  {
    name: 'No salary provided by candidate',
    responses: {},
    fields: [{ id: 'salary_expectation', type: 'salary', label: 'Salary Expectation' }],
    budget: { salary_min: 3000, salary_max: 5000 },
    expected: { performed: false, autoRejected: false },
  },
  {
    name: 'Empty salary value',
    responses: { salary_expectation: '' },
    fields: [{ id: 'salary_expectation', type: 'salary', label: 'Salary Expectation' }],
    budget: { salary_min: 3000, salary_max: 5000 },
    expected: { performed: false, autoRejected: false },
  },
  {
    name: 'No salary field in form',
    responses: { other_field: 'value' },
    fields: [{ id: 'other_field', type: 'text', label: 'Other Field' }],
    budget: { salary_min: 3000, salary_max: 5000 },
    expected: { performed: false, autoRejected: false },
  },
  {
    name: 'Salary as string (should parse)',
    responses: { salary_expectation: '4500' },
    fields: [{ id: 'salary_expectation', type: 'salary', label: 'Salary Expectation' }],
    budget: { salary_min: 3000, salary_max: 5000 },
    expected: { withinBudget: true, autoRejected: false, performed: true, candidateExpectation: 4500 },
  },
  {
    name: 'Zero salary expectation (valid)',
    responses: { salary_expectation: 0 },
    fields: [{ id: 'salary_expectation', type: 'salary', label: 'Salary Expectation' }],
    budget: { salary_min: 3000, salary_max: 5000 },
    expected: { withinBudget: true, autoRejected: false, performed: true, candidateExpectation: 0 },
  },
  {
    name: 'Field found by label (fallback)',
    responses: { custom_salary: 4000 },
    fields: [{ id: 'custom_salary', type: 'text', label: 'Your Salary Expectation' }],
    budget: { salary_min: 3000, salary_max: 5000 },
    expected: { withinBudget: true, autoRejected: false, performed: true },
  },
]

console.log('\n🧪 SALARY SCREENING TEST SUITE\n')
console.log('━'.repeat(70))

let passed = 0
let failed = 0

for (const tc of testCases) {
  const result = screenSalaryExpectation(tc.responses, tc.fields, tc.budget)

  let testPassed = true
  const mismatches: string[] = []

  for (const [key, expectedValue] of Object.entries(tc.expected)) {
    const actualValue = result[key as keyof SalaryScreeningResult]
    if (actualValue !== expectedValue) {
      testPassed = false
      mismatches.push(`${key}: expected ${expectedValue}, got ${actualValue}`)
    }
  }

  if (testPassed) {
    console.log(`\n✅ ${tc.name}`)
    passed++
  } else {
    console.log(`\n❌ ${tc.name}`)
    mismatches.forEach((m) => console.log(`   - ${m}`))
    failed++
  }

  console.log(
    `   Result: performed=${result.performed}, withinBudget=${result.withinBudget}, autoRejected=${result.autoRejected}`
  )
  if (result.overBudgetPercentage !== null) {
    console.log(`   Over budget by: ${result.overBudgetPercentage}%`)
  }
  console.log(`   Reason: ${result.reason || '(none)'}`)
}

console.log('\n' + '━'.repeat(70))
console.log(`\n📊 RESULTS: ${passed} passed, ${failed} failed\n`)

if (failed > 0) {
  process.exit(1)
}