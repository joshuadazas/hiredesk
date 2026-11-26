/**
 * Tests exported scoreAnalysis(): tier boundaries + salary auto-reject.
 * Run: npx tsx scripts/test-score-analysis.ts
 */

import { scoreAnalysis } from '../src/lib/ai/ranking-v2';
import type { CandidateAnalysisV2 } from '../src/lib/ai/schemas';
import { DEMO_FORM_FIELDS } from './seed/fixtures';

let passed = 0;
let failed = 0;

function assert(name: string, condition: boolean, detail?: string) {
  if (condition) {
    console.log(`✅ ${name}`);
    passed += 1;
  } else {
    console.log(`❌ ${name}`);
    if (detail) console.log(`   ${detail}`);
    failed += 1;
  }
}

function baseAnalysis(
  textEvidence: CandidateAnalysisV2['textEvidence'],
  toolAssessments: CandidateAnalysisV2['toolAssessments'] = [],
  polishDeductions: CandidateAnalysisV2['polish']['deductions'] = []
): CandidateAnalysisV2 {
  return {
    textEvidence,
    toolAssessments,
    polish: { deductions: polishDeductions, overallImpression: 'Acceptable' },
    oneSentenceSummary: 'Boundary test fixture.',
  };
}

const critical = (
  level: 'Strong' | 'Moderate' | 'Weak' | 'None'
): CandidateAnalysisV2['textEvidence'] => [
  {
    requirement: 'Core competency',
    importance: 'Critical',
    evidenceLevel: level,
    quote: 'Evidence quote',
    analysis: 'Test',
  },
];

const toolFiveSpecific = (): CandidateAnalysisV2['toolAssessments'] => [
  {
    tool: 'n8n',
    selfRating: 5,
    textQuality: 'Specific',
    quote: 'Built automations.',
    analysis: 'Specific usage.',
  },
];

console.log('\nscoreAnalysis tier + salary tests\n');

// Target final scores using component mix (tool 100, polish 80, text varies)
const case70 = scoreAnalysis({
  analysis: baseAnalysis(critical('Moderate'), toolFiveSpecific()),
  responses: { salary_expectation: 7000 },
  formFields: DEMO_FORM_FIELDS,
});
assert('Score 70 boundary → Top Match', case70.score === 70 && case70.tier === 'Top Match');

const case60 = scoreAnalysis({
  analysis: baseAnalysis(critical('Moderate')),
  responses: { salary_expectation: 7000 },
  formFields: DEMO_FORM_FIELDS,
});
assert('Score 60 boundary → Good Fit', case60.score === 60 && case60.tier === 'Good Fit');

const case45 = scoreAnalysis({
  analysis: baseAnalysis(critical('Weak'), toolFiveSpecific(), [
    { issue: 'typos', example: 'x', penalty: 1 },
  ]),
  responses: { salary_expectation: 7000 },
  formFields: DEMO_FORM_FIELDS,
});
assert('Score 45 boundary → Average', case45.score === 45 && case45.tier === 'Average');

const case44 = scoreAnalysis({
  analysis: baseAnalysis(critical('Weak'), toolFiveSpecific(), [
    { issue: 'typos', example: 'x', penalty: 11 },
  ]),
  responses: { salary_expectation: 7000 },
  formFields: DEMO_FORM_FIELDS,
});
assert('Score 44 boundary → Low Fit', case44.score === 44 && case44.tier === 'Low Fit');

const salaryCase = scoreAnalysis({
  analysis: baseAnalysis(critical('Moderate')),
  responses: { salary_expectation: 11100 },
  formFields: DEMO_FORM_FIELDS,
  budgetContext: { salary_min: 6000, salary_max: 10000 },
});
assert(
  'Salary >10% over max sets autoRejected',
  salaryCase.salaryScreening.autoRejected === true &&
    salaryCase.salaryScreening.overBudgetPercentage === 11
);

console.log(`\n${passed} passed, ${failed} failed\n`);
if (failed > 0) process.exit(1);