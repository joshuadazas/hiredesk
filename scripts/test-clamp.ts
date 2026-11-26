/**
 * Fixture checks for clampCandidateAnalysis (spec 03).
 * Run: npm run test:clamp
 */

import { readFileSync, existsSync } from 'fs'
import { clampCandidateAnalysis } from '../src/lib/ai/clamp'
import type { CandidateAnalysisV2 } from '../src/lib/ai/schemas'

if (existsSync('.env.local')) {
  const envFile = readFileSync('.env.local', 'utf-8')
  envFile.split('\n').forEach((line) => {
    const [key, ...valueParts] = line.split('=')
    if (key && valueParts.length > 0) {
      process.env[key.trim()] = valueParts.join('=').trim()
    }
  })
}

let passed = 0
let failed = 0

function assert(name: string, condition: boolean, detail?: string) {
  if (condition) {
    console.log(`✅ ${name}`)
    passed += 1
  } else {
    console.log(`❌ ${name}`)
    if (detail) console.log(`   ${detail}`)
    failed += 1
  }
}

const fixture: CandidateAnalysisV2 = {
  textEvidence: [
    {
      requirement: 'Automation',
      importance: 'Critical',
      evidenceLevel: 'Moderate',
      quote: 'Built workflows.',
      analysis: 'Moderate evidence.',
    },
  ],
  toolAssessments: [
    {
      tool: 'n8n',
      selfRating: 9,
      textQuality: 'Specific',
      quote: 'Daily use.',
      analysis: 'Specific.',
    },
  ],
  polish: {
    deductions: [{ issue: 'typos', example: 'teh', penalty: 50 }],
    overallImpression: 'Needs Work',
  },
  oneSentenceSummary: 'x'.repeat(300),
}

const toolRatings = [{ tool: 'n8n', rating: 4, fieldId: 'field_n8n' }]
const clamped = clampCandidateAnalysis(fixture, toolRatings)

console.log('\nclampCandidateAnalysis fixture tests\n')

assert('selfRating from model 9 → form rating 4', clamped.toolAssessments[0].selfRating === 4)
assert('penalty 50 → 10', clamped.polish.deductions[0].penalty === 10)
assert('summary truncated to 250', clamped.oneSentenceSummary.length === 250)

assert(
  'missing form rating clamps to 1-5',
  clampCandidateAnalysis(
    {
      ...fixture,
      toolAssessments: [
        { ...fixture.toolAssessments[0], tool: 'Notion', selfRating: 0 },
      ],
    },
    []
  ).toolAssessments[0].selfRating === 1
)

console.log(`\n${passed} passed, ${failed} failed\n`)
process.exit(failed > 0 ? 1 : 0)