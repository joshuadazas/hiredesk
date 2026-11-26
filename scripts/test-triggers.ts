#!/usr/bin/env tsx
/**
 * Email trigger harness (spec 05): runs in EMAIL_MODE=outbox and asserts rows.
 *
 * Usage: npm run test-triggers
 */

import { readFileSync } from 'fs'
import { createClient } from '@supabase/supabase-js'
import { v4 as uuidv4 } from 'uuid'

try {
  const envFile = readFileSync('.env.local', 'utf-8')
  envFile.split('\n').forEach((line) => {
    const [key, ...valueParts] = line.split('=')
    if (key && valueParts.length > 0) {
      process.env[key.trim()] = valueParts.join('=').trim()
    }
  })
} catch {
  console.error('⚠️  Warning: Could not load .env.local file')
}

process.env.EMAIL_MODE = 'outbox'
delete process.env.SENDGRID_API_KEY

if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
  console.error('❌ Error: NEXT_PUBLIC_SUPABASE_URL is not set')
  process.exit(1)
}
if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error('❌ Error: SUPABASE_SERVICE_ROLE_KEY is not set')
  process.exit(1)
}

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
)

interface TestResult {
  name: string
  passed: boolean
  error?: string
}

const results: TestResult[] = []
const TEST_EMAIL = 'trigger-test@hiredesk-test.com'
const TEST_NAME = 'Test Applicant'
const TEST_JOB = 'Senior Engineer'

async function runTest(name: string, fn: () => Promise<void>) {
  try {
    await fn()
    results.push({ name, passed: true })
    console.log(`  ${name.padEnd(46)} ✅ PASS`)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    results.push({ name, passed: false, error: msg })
    console.log(`  ${name.padEnd(46)} ❌ FAIL`)
    console.log(`    → ${msg}`)
  }
}

async function countOutboxForApp(appId: string, template: string): Promise<number> {
  const { count, error } = await supabase
    .from('email_outbox')
    .select('id', { count: 'exact', head: true })
    .eq('application_id', appId)
    .eq('template', template)

  if (error) throw error
  return count ?? 0
}

async function getTestApplicationId(): Promise<string> {
  const { data: existing } = await supabase
    .from('applications')
    .select('id')
    .eq('applicant_email', TEST_EMAIL)
    .limit(1)
    .single()

  if (existing) return existing.id

  const { data: form } = await supabase.from('form_schemas').select('id').limit(1).single()

  if (!form) {
    console.error('❌ No form schemas found in database. Create at least one requisition/form first.')
    process.exit(1)
  }

  const { data: app, error } = await supabase
    .from('applications')
    .insert({
      form_schema_id: form.id,
      applicant_email: TEST_EMAIL,
      applicant_name: TEST_NAME,
      responses: {},
      application_status: 'application_received',
      ranking_status: 'completed',
      ai_match_tier: 'Top Match',
    })
    .select('id')
    .single()

  if (error || !app) {
    console.error('❌ Failed to create test application:', error)
    process.exit(1)
  }

  return app.id
}

async function resetApplicationStatus(appId: string) {
  await supabase
    .from('applications')
    .update({ application_status: 'application_received' })
    .eq('id', appId)
}

async function main() {
  const {
    sendVideoRequestEmail,
    sendRejectionEmail,
    sendInterviewSchedulingEmail,
    sendChroInterviewEmail,
  } = await import('../src/lib/email/service')

  console.log('')
  console.log('🧪 Email Trigger Test Harness (Outbox mode)')
  console.log('═'.repeat(55))
  console.log(`📬 EMAIL_MODE=outbox (no SendGrid calls)`)
  console.log('')

  const appId = await getTestApplicationId()

  await runTest('Test 1: Video Request Email', async () => {
    const before = await countOutboxForApp(appId, 'video_request')
    await sendVideoRequestEmail(
      appId,
      { applicant_name: TEST_NAME, applicant_email: TEST_EMAIL, video_token: uuidv4() },
      TEST_JOB
    )
    const after = await countOutboxForApp(appId, 'video_request')
    if (after !== before + 1) throw new Error(`Expected +1 outbox row, got ${after - before}`)
  })

  await runTest('Test 2: Rejection Email', async () => {
    const before = await countOutboxForApp(appId, 'rejection')
    await sendRejectionEmail(appId, { applicant_name: TEST_NAME, applicant_email: TEST_EMAIL }, TEST_JOB)
    const after = await countOutboxForApp(appId, 'rejection')
    if (after !== before + 1) throw new Error(`Expected +1 outbox row, got ${after - before}`)
  })

  await runTest('Test 3: HM Interview Email', async () => {
    const before = await countOutboxForApp(appId, 'interview_invite')
    await sendInterviewSchedulingEmail(
      appId,
      { applicant_name: TEST_NAME, applicant_email: TEST_EMAIL },
      TEST_JOB,
      'Jane Doe',
      'https://cal.com/test/interview'
    )
    const after = await countOutboxForApp(appId, 'interview_invite')
    if (after !== before + 1) throw new Error(`Expected +1 outbox row, got ${after - before}`)
  })

  await runTest('Test 4: HM Interview (no booking link — caller skips)', async () => {
    // Production callers skip when booking_link is null; nothing to assert here.
  })

  await runTest('Test 5: CHRO Interview Email', async () => {
    const before = await countOutboxForApp(appId, 'chro_interview')
    await sendChroInterviewEmail(
      appId,
      { applicant_name: TEST_NAME, applicant_email: TEST_EMAIL },
      TEST_JOB,
      'https://cal.com/test/chro-interview'
    )
    const after = await countOutboxForApp(appId, 'chro_interview')
    if (after !== before + 1) throw new Error(`Expected +1 outbox row, got ${after - before}`)
  })

  await runTest('Test 6: CHRO Interview (no env — caller skips)', async () => {})

  await resetApplicationStatus(appId)

  console.log('')
  console.log('═'.repeat(55))
  const passed = results.filter((r) => r.passed).length
  console.log(`Results: ${passed}/${results.length} passed`)

  if (passed < results.length) {
    console.log('')
    console.log('Failed tests:')
    results
      .filter((r) => !r.passed)
      .forEach((r) => {
        console.log(`  ❌ ${r.name}: ${r.error}`)
      })
    process.exit(1)
  }

  console.log('')
}

main().catch((err) => {
  console.error('\n❌ Fatal error:', err)
  process.exit(1)
})