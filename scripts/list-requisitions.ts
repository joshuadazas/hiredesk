#!/usr/bin/env tsx
/**
 * List Requisitions Script
 *
 * Lists all job requisitions with their details and application counts.
 * Useful for finding the requisition ID needed for re-ranking.
 *
 * Usage:
 *   npm run list-requisitions
 *   or
 *   npx tsx scripts/list-requisitions.ts
 */

import { createClient } from '@supabase/supabase-js'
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

// Create admin client (bypasses RLS)
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
)

interface RequisitionRow {
  id: string
  title: string
  department: string
  status: string
  salary_min: number
  salary_max: number
  created_at: string
  form_schemas: Array<{
    id: string
    is_published: boolean
  }>
}

async function listRequisitions() {
  console.log('📋 Fetching job requisitions...\n')

  // Fetch all requisitions with their form schemas
  const { data: requisitions, error } = await supabase
    .from('job_requisitions')
    .select(`
      id,
      title,
      department,
      status,
      salary_min,
      salary_max,
      created_at,
      form_schemas (id, is_published)
    `)
    .order('created_at', { ascending: false })

  if (error) {
    console.error('❌ Error fetching requisitions:', error)
    process.exit(1)
  }

  if (!requisitions || requisitions.length === 0) {
    console.log('⚠️  No requisitions found')
    process.exit(0)
  }

  // Get application counts for each form schema
  const formSchemaIds = requisitions
    .flatMap((r: RequisitionRow) => r.form_schemas)
    .map((fs: { id: string }) => fs.id)

  const { data: appCounts } = await supabase
    .from('applications')
    .select('form_schema_id, id')

  const countsByFormSchema = (appCounts || []).reduce((acc, app) => {
    acc[app.form_schema_id] = (acc[app.form_schema_id] || 0) + 1
    return acc
  }, {} as Record<string, number>)

  console.log('═'.repeat(100))
  console.log('JOB REQUISITIONS\n')

  requisitions.forEach((req: RequisitionRow, index: number) => {
    const formSchema = req.form_schemas[0]
    const appCount = formSchema ? countsByFormSchema[formSchema.id] || 0 : 0
    const hasForm = req.form_schemas.length > 0
    const isPublished = hasForm && formSchema.is_published

    console.log(`[${index + 1}] ${req.title} (${req.department})`)
    console.log(`    ID: ${req.id}`)
    console.log(`    Status: ${req.status}`)
    console.log(`    Salary: $${req.salary_min.toLocaleString()} - $${req.salary_max.toLocaleString()}`)
    console.log(`    Form: ${hasForm ? (isPublished ? '✅ Published' : '⚠️  Draft') : '❌ Not created'}`)
    console.log(`    Applications: ${appCount}`)
    console.log(`    Created: ${new Date(req.created_at).toLocaleDateString()}`)
    console.log('')
  })

  console.log('═'.repeat(100))
  console.log(`\nTotal requisitions: ${requisitions.length}`)

  // Summary stats
  const withApps = requisitions.filter((r: RequisitionRow) => {
    const formSchema = r.form_schemas[0]
    return formSchema && (countsByFormSchema[formSchema.id] || 0) > 0
  })

  if (withApps.length > 0) {
    console.log(`\n📊 Requisitions with applications: ${withApps.length}`)
    console.log('\nTo re-rank applications for a specific requisition, run:')
    console.log('  npm run re-rank <requisition-id>')
    console.log('\nExample:')
    console.log(`  npm run re-rank ${requisitions[0].id}`)
  }

  console.log('')
}

listRequisitions()
  .catch(error => {
    console.error('\n❌ Fatal error:', error)
    process.exit(1)
  })
