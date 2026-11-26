/**
 * Smoke test: one generateObject per AI task against live Anthropic.
 * Run: npm run test-ai
 */

import { readFileSync, existsSync } from 'fs'
import { generateObject } from 'ai'
import {
  FormSchemaDataSchema,
  FormSchemaDataStrictSchema,
  CandidateAnalysisV2Schema,
  CandidateAnalysisV2StrictSchema,
} from '../src/lib/ai/schemas'
import { modelFor, assertAnthropicApiKey } from '../src/lib/ai/models'
import { clampCandidateAnalysis } from '../src/lib/ai/clamp'

if (existsSync('.env.local')) {
  const envFile = readFileSync('.env.local', 'utf-8')
  envFile.split('\n').forEach((line) => {
    const [key, ...valueParts] = line.split('=')
    if (key && valueParts.length > 0) {
      process.env[key.trim()] = valueParts.join('=').trim()
    }
  })
}

const SAMPLE_JD = `Automation Engineer — build n8n workflows, document in Notion, respond to stakeholders.`

const SAMPLE_RANKING_INPUT = {
  textResponses: [
    {
      question: 'Describe your experience',
      answer: 'Built 12 n8n workflows reducing ticket time by 40%.',
      fieldId: 'field_experience',
    },
  ],
  toolRatings: [{ tool: 'n8n', rating: 4, fieldId: 'field_n8n' }],
  checkboxSelections: [] as Array<{ question: string; selected: string[]; fieldId: string }>,
}

async function testForm(): Promise<boolean> {
  const { id, model, providerOptions } = modelFor('form')
  const started = Date.now()
  const { object, usage, warnings } = await generateObject({
    model,
    schema: FormSchemaDataSchema,
    system: `Generate a hiring application form. Include required LinkedIn and salary fields.`,
    prompt: `Job: Automation Engineer\n\nJD:\n${SAMPLE_JD}`,
    maxOutputTokens: 3000,
    ...(providerOptions ? { providerOptions } : {}),
  })
  const strict = FormSchemaDataStrictSchema.safeParse(object)
  console.log('\n[form]', {
    model: id,
    latencyMs: Date.now() - started,
    inputTokens: usage?.inputTokens,
    outputTokens: usage?.outputTokens,
    strictValid: strict.success,
    fieldCount: 'fields' in object ? (object as { fields: unknown[] }).fields.length : 0,
    warnings: warnings?.map((w) => w.type),
  })
  return strict.success
}

async function testRanking(): Promise<boolean> {
  const { id, model, providerOptions } = modelFor('ranking')
  const started = Date.now()
  const { object, usage, warnings } = await generateObject({
    model,
    schema: CandidateAnalysisV2Schema,
    system: `Classify candidate evidence. Do not score.`,
    prompt: `JD:\n${SAMPLE_JD}\n\nResponses:\n${JSON.stringify(SAMPLE_RANKING_INPUT.textResponses)}`,
    maxOutputTokens: 3000,
    ...(providerOptions ? { providerOptions } : {}),
  })
  const clamped = clampCandidateAnalysis(object, SAMPLE_RANKING_INPUT.toolRatings)
  const strict = CandidateAnalysisV2StrictSchema.safeParse(clamped)
  console.log('\n[ranking]', {
    model: id,
    latencyMs: Date.now() - started,
    inputTokens: usage?.inputTokens,
    outputTokens: usage?.outputTokens,
    strictValid: strict.success,
    warnings: warnings?.map((w) => w.type),
  })
  return strict.success
}

async function main() {
  try {
    assertAnthropicApiKey()
  } catch {
    console.error('❌ ANTHROPIC_API_KEY is not set')
    process.exit(1)
  }

  console.log('Anthropic AI smoke tests')
  const formOk = await testForm()
  const rankOk = await testRanking()

  if (formOk && rankOk) {
    console.log('\n✅ test-ai passed\n')
    process.exit(0)
  }
  console.log('\n❌ test-ai failed validation\n')
  process.exit(1)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})