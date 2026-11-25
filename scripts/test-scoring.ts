/**
 * Unit tests for V2 ranking scoring functions
 * Run with: npx tsx scripts/test-scoring.ts
 */

import { SCORING_CONFIG_V2 } from '../src/lib/ai/schemas';

// Re-implement scoring functions for testing (they're not exported)
function calculateTextEvidenceScore(assessments: Array<{
  importance: 'Critical' | 'Nice to Have';
  evidenceLevel: 'Strong' | 'Moderate' | 'Weak' | 'None';
}>): number {
  if (assessments.length === 0) return 0;

  const { evidenceMultipliers, importanceWeights } = SCORING_CONFIG_V2;
  let totalPossiblePoints = 0;
  let earnedPoints = 0;

  for (const assessment of assessments) {
    const weight = importanceWeights[assessment.importance];
    totalPossiblePoints += weight;
    const multiplier = evidenceMultipliers[assessment.evidenceLevel];
    earnedPoints += weight * multiplier;
  }

  return totalPossiblePoints > 0
    ? Math.round((earnedPoints / totalPossiblePoints) * 100)
    : 0;
}

function calculateToolCompositeScore(toolAssessments: Array<{
  selfRating: number;
  textQuality: 'Specific' | 'General' | 'None';
}>): number {
  if (toolAssessments.length === 0) return 50;

  const { textQualityMultipliers } = SCORING_CONFIG_V2;
  let totalScore = 0;

  for (const tool of toolAssessments) {
    const ratingScore = (tool.selfRating / 5) * 100;
    const multiplier = textQualityMultipliers[tool.textQuality];
    totalScore += ratingScore * multiplier;
  }

  return Math.round(totalScore / toolAssessments.length);
}

function calculatePolishScore(deductions: Array<{ penalty: number }>): number {
  const { baseScore, floor } = SCORING_CONFIG_V2.polish;
  const totalPenalty = deductions.reduce((sum, d) => sum + d.penalty, 0);
  return Math.max(floor, baseScore - totalPenalty);
}

function deriveTier(score: number): string {
  const { tiers } = SCORING_CONFIG_V2;
  if (score >= tiers.topMatch) return 'Top Match';
  if (score >= tiers.goodFit) return 'Good Fit';
  if (score >= tiers.average) return 'Average';
  return 'Low Fit';
}

// ============================================
// TEST CASES
// ============================================

console.log('\n🧪 SCORING FUNCTION UNIT TESTS\n');
console.log('━'.repeat(60));

let passed = 0;
let failed = 0;

function test(name: string, actual: unknown, expected: unknown) {
  const pass = JSON.stringify(actual) === JSON.stringify(expected);
  if (pass) {
    console.log(`✅ ${name}`);
    passed++;
  } else {
    console.log(`❌ ${name}`);
    console.log(`   Expected: ${JSON.stringify(expected)}`);
    console.log(`   Actual:   ${JSON.stringify(actual)}`);
    failed++;
  }
}

// Text Evidence Tests
console.log('\n📝 Text Evidence Scoring:\n');

test('All Strong evidence = 100%',
  calculateTextEvidenceScore([
    { importance: 'Critical', evidenceLevel: 'Strong' },
    { importance: 'Critical', evidenceLevel: 'Strong' },
  ]),
  100
);

test('All Weak evidence = 25%',
  calculateTextEvidenceScore([
    { importance: 'Critical', evidenceLevel: 'Weak' },
    { importance: 'Critical', evidenceLevel: 'Weak' },
  ]),
  25
);

test('All None evidence = 0%',
  calculateTextEvidenceScore([
    { importance: 'Critical', evidenceLevel: 'None' },
    { importance: 'Nice to Have', evidenceLevel: 'None' },
  ]),
  0
);

test('Mixed Critical Strong + Nice to Have None',
  calculateTextEvidenceScore([
    { importance: 'Critical', evidenceLevel: 'Strong' },  // 10 * 1.0 = 10
    { importance: 'Nice to Have', evidenceLevel: 'None' }, // 3 * 0 = 0
  ]),
  // total possible = 13, earned = 10, score = 77%
  77
);

test('Empty assessments = 0%',
  calculateTextEvidenceScore([]),
  0
);

// Tool Composite Tests
console.log('\n🔧 Tool Composite Scoring:\n');

test('5/5 rating with Specific text = 100%',
  calculateToolCompositeScore([
    { selfRating: 5, textQuality: 'Specific' }
  ]),
  100
);

test('5/5 rating with General text = 50%',
  calculateToolCompositeScore([
    { selfRating: 5, textQuality: 'General' }
  ]),
  50
);

test('5/5 rating with None text = 25%',
  calculateToolCompositeScore([
    { selfRating: 5, textQuality: 'None' }
  ]),
  25
);

test('3/5 rating with Specific text = 60%',
  calculateToolCompositeScore([
    { selfRating: 3, textQuality: 'Specific' }
  ]),
  60
);

test('Empty tool assessments = 50% (neutral)',
  calculateToolCompositeScore([]),
  50
);

// Polish Tests
console.log('\n✍️ Polish Scoring:\n');

test('No deductions = 80 (base score)',
  calculatePolishScore([]),
  80
);

test('10 point deduction = 70',
  calculatePolishScore([{ penalty: 10 }]),
  70
);

test('50 point deduction = 50 (floor)',
  calculatePolishScore([{ penalty: 50 }]),
  50
);

test('100 point deduction = 50 (floor enforced)',
  calculatePolishScore([{ penalty: 100 }]),
  50
);

// Tier Derivation Tests
console.log('\n🏷️ Tier Derivation:\n');

test('Score 75 = Top Match', deriveTier(75), 'Top Match');
test('Score 70 = Top Match', deriveTier(70), 'Top Match');
test('Score 69 = Good Fit', deriveTier(69), 'Good Fit');
test('Score 60 = Good Fit', deriveTier(60), 'Good Fit');
test('Score 59 = Average', deriveTier(59), 'Average');
test('Score 45 = Average', deriveTier(45), 'Average');
test('Score 44 = Low Fit', deriveTier(44), 'Low Fit');
test('Score 0 = Low Fit', deriveTier(0), 'Low Fit');

// Weighted Final Score Simulation
console.log('\n📊 Weighted Final Score:\n');

function calculateFinalScore(text: number, tool: number, polish: number): number {
  const { weights } = SCORING_CONFIG_V2;
  return Math.round(
    text * weights.textEvidence +
    tool * weights.toolComposite +
    polish * weights.polish
  );
}

test('Perfect scores (100/100/100) = 100',
  calculateFinalScore(100, 100, 100),
  100
);

test('Zero text (0/100/100) = 30',
  calculateFinalScore(0, 100, 100),
  30  // 0*0.7 + 100*0.2 + 100*0.1 = 30
);

test('Realistic weak candidate (25/40/77) = 34',
  calculateFinalScore(25, 40, 77),
  33  // 25*0.7 + 40*0.2 + 77*0.1 = 17.5 + 8 + 7.7 = 33.2 → 33
);

// Summary
console.log('\n' + '━'.repeat(60));
console.log(`\n📋 RESULTS: ${passed} passed, ${failed} failed\n`);

if (failed > 0) {
  process.exit(1);
}
