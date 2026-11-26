#!/usr/bin/env tsx
/**
 * Re-rank Applications Script
 *
 * Re-runs the AI evaluation logic for all applications of a specific job requisition.
 * This is useful after changes to the ranking algorithm to apply new logic retroactively.
 *
 * The script updates applications in the database in place (scores and tiers).
 * Optional Google Sheets sync is handled in-app when configured; see `src/lib/sheets/sync.ts`.
 *
 * Usage:
 *   npx tsx scripts/re-rank-applications.ts <requisition-id>
 *
 * Example:
 *   npx tsx scripts/re-rank-applications.ts a1b2c3d4-e5f6-7890-abcd-ef1234567890
 */

import { createClient } from '@supabase/supabase-js'
import { rankCandidateV2Safe } from '../src/lib/ai/ranking-v2'
import { readFileSync } from 'fs'

// Load environment variables from .env.local
try {
  const envFile = readFileSync('.env.local', 'utf-8')
  envFile.split('\n').forEach(line => {
    const [key, ...valueParts] = line.split('=')
    if (key && valueParts.length > 0) {
      process.env[key.trim()] = valueParts.join('=').trim()
    }
  })
} catch (error) {
  console.error('⚠️  Warning: Could not load .env.local file')
}

// Environment validation
if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
  console.error('❌ Error: NEXT_PUBLIC_SUPABASE_URL is not set')
  process.exit(1)
}

if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error('❌ Error: SUPABASE_SERVICE_ROLE_KEY is not set')
  process.exit(1)
}

if (!process.env.ANTHROPIC_API_KEY) {
  console.error('❌ Error: ANTHROPIC_API_KEY is not set')
  process.exit(1)
}

// Create admin client (bypasses RLS)
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
)

interface Application {
  id: string
  applicant_name: string
  applicant_email: string
  form_schema_id: string
  responses: Record<string, unknown>
  ai_score: number | null
  ai_match_tier: string | null
  ranking_status: string
}

interface FormSchemaWithRequisition {
  id: string
  schema: {
    fields: Array<{
      id: string
      label: string
      type: string
      options?: string[] | null
    }>
  }
  job_requisitions: {
    id: string
    title: string
    jd_text: string | null
    salary_min: number | null
    salary_max: number | null
  }
}

async function reRankApplications(requisitionId: string) {
  console.log('🔄 Starting re-ranking process...')
  console.log(`📋 Requisition ID: ${requisitionId}\n`)

  // Step 1: Fetch requisition details
  const { data: requisition, error: reqError } = await supabase
    .from('job_requisitions')
    .select('id, title, department, jd_text, salary_min, salary_max')
    .eq('id', requisitionId)
    .single()

  if (reqError || !requisition) {
    console.error('❌ Error: Requisition not found')
    console.error(reqError)
    process.exit(1)
  }

  console.log(`✅ Found requisition: "${requisition.title}" (${requisition.department})`)
  console.log(`💰 Salary range: $${requisition.salary_min?.toLocaleString()} - $${requisition.salary_max?.toLocaleString()}\n`)

  if (!requisition.jd_text) {
    console.error('❌ Error: No JD text available for this requisition')
    process.exit(1)
  }

  // Step 2: Fetch form schema for this requisition
  const { data: formSchema, error: schemaError } = await supabase
    .from('form_schemas')
    .select('id, schema')
    .eq('requisition_id', requisitionId)
    .single()

  if (schemaError || !formSchema) {
    console.error('❌ Error: Form schema not found for this requisition')
    console.error(schemaError)
    process.exit(1)
  }

  const schema = formSchema.schema as {
    fields: Array<{
      id: string
      label: string
      type: string
      options?: string[] | null
    }>
  }

  console.log(`✅ Found form schema with ${schema.fields.length} fields\n`)

  // Step 3: Fetch all applications for this form schema
  const { data: applications, error: appsError } = await supabase
    .from('applications')
    .select('id, applicant_name, applicant_email, form_schema_id, responses, ai_score, ai_match_tier, ranking_status')
    .eq('form_schema_id', formSchema.id)
    .order('created_at', { ascending: true })

  if (appsError) {
    console.error('❌ Error fetching applications:', appsError)
    process.exit(1)
  }

  if (!applications || applications.length === 0) {
    console.log('⚠️  No applications found for this requisition')
    process.exit(0)
  }

  console.log(`📊 Found ${applications.length} applications to re-rank\n`)
  console.log('═'.repeat(80))

  // Step 4: Re-rank each application
  let successCount = 0
  let failCount = 0
  const results: Array<{ name: string; oldScore: number | null; newScore: number; oldTier: string | null; newTier: string }> = []

  for (let i = 0; i < applications.length; i++) {
    const app = applications[i] as Application
    const num = i + 1

    console.log(`\n[${num}/${applications.length}] Processing: ${app.applicant_name} (${app.applicant_email})`)
    console.log(`   Old: Score=${app.ai_score ?? 'N/A'}, Tier=${app.ai_match_tier ?? 'N/A'}, Status=${app.ranking_status}`)

    // Mark as processing
    await supabase
      .from('applications')
      .update({ ranking_status: 'processing' })
      .eq('id', app.id)

    // Run new ranking logic
    const result = await rankCandidateV2Safe({
      jdText: requisition.jd_text,
      candidateResponses: app.responses,
      formFields: schema.fields,
      budgetContext: requisition.salary_min && requisition.salary_max ? {
        salary_min: requisition.salary_min,
        salary_max: requisition.salary_max,
      } : undefined,
    })

    if (!result.success) {
      console.log(`   ❌ Ranking failed: ${result.error.message}`)
      await supabase
        .from('applications')
        .update({ ranking_status: 'failed' })
        .eq('id', app.id)
      failCount++
      continue
    }

    // Update application with new ranking
    const { error: updateError } = await supabase
      .from('applications')
      .update({
        ai_score: result.data.score,
        ai_match_tier: result.data.tier,
        ai_reasoning: result.data,
        ranking_status: 'completed',
      })
      .eq('id', app.id)

    if (updateError) {
      console.log(`   ❌ Update failed: ${updateError.message}`)
      failCount++
      continue
    }

    console.log(`   ✅ New: Score=${result.data.score}, Tier=${result.data.tier}`)

    // Show salary screening details if performed
    if (result.data.salaryScreening.performed) {
      const ss = result.data.salaryScreening
      console.log(`   💰 Salary: ${ss.withinBudget ? '✅ Within budget' : '❌ Over budget'}`)
      if (!ss.withinBudget && ss.overBudgetPercentage) {
        console.log(`      Expectation: $${ss.candidateExpectation?.toLocaleString()} (${ss.overBudgetPercentage}% over)`)
      }
    }

    results.push({
      name: app.applicant_name,
      oldScore: app.ai_score,
      newScore: result.data.score,
      oldTier: app.ai_match_tier,
      newTier: result.data.tier,
    })

    successCount++

    // Rate limiting: wait 500ms between requests to avoid API throttling
    if (i < applications.length - 1) {
      await new Promise(resolve => setTimeout(resolve, 500))
    }
  }

  // Step 5: Summary
  console.log('\n' + '═'.repeat(80))
  console.log('\n📊 RE-RANKING SUMMARY\n')
  console.log(`Total applications: ${applications.length}`)
  console.log(`✅ Successfully re-ranked: ${successCount}`)
  console.log(`❌ Failed: ${failCount}`)

  if (results.length > 0) {
    console.log('\n📈 Score Changes:\n')
    console.log('Name'.padEnd(30) + 'Old Score'.padEnd(15) + 'New Score'.padEnd(15) + 'Change')
    console.log('-'.repeat(80))

    results.forEach(r => {
      const oldScoreStr = r.oldScore !== null ? String(r.oldScore) : 'N/A'
      const change = r.oldScore !== null ? (r.newScore - r.oldScore) : 0
      const changeStr = r.oldScore !== null ? `${change > 0 ? '+' : ''}${change}` : 'N/A'
      const emoji = change > 0 ? '📈' : change < 0 ? '📉' : '➡️'

      console.log(
        r.name.substring(0, 28).padEnd(30) +
        oldScoreStr.padEnd(15) +
        String(r.newScore).padEnd(15) +
        `${emoji} ${changeStr}`
      )
    })

    // Show tier distribution
    const tierCounts = results.reduce((acc, r) => {
      acc[r.newTier] = (acc[r.newTier] || 0) + 1
      return acc
    }, {} as Record<string, number>)

    console.log('\n📊 New Tier Distribution:\n')
    Object.entries(tierCounts)
      .sort((a, b) => b[1] - a[1])
      .forEach(([tier, count]) => {
        console.log(`   ${tier}: ${count}`)
      })
  }

  console.log('\n✅ Re-ranking complete!')
  console.log('Tip: run a sheets sync cron or publish flow if you use Google Sheets integration.\n')
}

// Main execution
const requisitionId = process.argv[2]

if (!requisitionId) {
  console.error('Usage: npx tsx scripts/re-rank-applications.ts <requisition-id>')
  console.error('\nExample:')
  console.error('  npx tsx scripts/re-rank-applications.ts a1b2c3d4-e5f6-7890-abcd-ef1234567890')
  process.exit(1)
}

// Validate UUID format
const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
if (!uuidRegex.test(requisitionId)) {
  console.error('❌ Error: Invalid UUID format for requisition ID')
  process.exit(1)
}

reRankApplications(requisitionId)
  .catch(error => {
    console.error('\n❌ Fatal error:', error)
    process.exit(1)
  })
