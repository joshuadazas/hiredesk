import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { sendVideoRequestEmail, sendRejectionEmail } from '@/lib/email/service'
import { syncToGoogleSheets } from '@/lib/sheets/sync'
import { v4 as uuidv4 } from 'uuid'

export const maxDuration = 60

export async function GET(request: NextRequest) {
  // Verify cron secret
  const authHeader = request.headers.get('authorization')
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const adminClient = createAdminClient()

  // Optional filter by job type (e.g. ?job_type=video_request or ?job_type=sheets_sync)
  const jobType = request.nextUrl.searchParams.get('job_type')

  // Fetch pending jobs where scheduled_at has passed
  let query = adminClient
    .from('scheduled_jobs')
    .select('*')
    .eq('status', 'pending')
    .lte('scheduled_at', new Date().toISOString())
    .order('scheduled_at', { ascending: true })
    .limit(50)

  if (jobType) {
    query = query.eq('job_type', jobType)
  }

  const { data: jobs, error } = await query

  if (error) {
    console.error('Failed to fetch scheduled jobs:', error)
    return NextResponse.json({ error: 'Failed to fetch jobs' }, { status: 500 })
  }

  if (!jobs || jobs.length === 0) {
    return NextResponse.json({ processed: 0 })
  }

  let processed = 0
  let failed = 0

  for (const job of jobs) {
    // Mark as running
    await adminClient
      .from('scheduled_jobs')
      .update({ status: 'running' })
      .eq('id', job.id)

    try {
      switch (job.job_type) {
        case 'video_request':
          await processVideoRequest(adminClient, job.application_id)
          break
        case 'sheets_sync':
          await processSheetsSync(adminClient, job.application_id)
          break
        default:
          throw new Error(`Unknown job type: ${job.job_type}`)
      }

      await adminClient
        .from('scheduled_jobs')
        .update({ status: 'completed', executed_at: new Date().toISOString() })
        .eq('id', job.id)

      processed++
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown error'
      console.error(`Job ${job.id} (${job.job_type}) failed:`, errorMessage)

      await adminClient
        .from('scheduled_jobs')
        .update({
          status: 'failed',
          executed_at: new Date().toISOString(),
          error_message: errorMessage,
        })
        .eq('id', job.id)

      failed++
    }
  }

  return NextResponse.json({ processed, failed, total: jobs.length })
}

async function processVideoRequest(
  adminClient: ReturnType<typeof createAdminClient>,
  applicationId: string
) {
  // Fetch application with form schema for job title
  const { data: application, error } = await adminClient
    .from('applications')
    .select(`
      id, applicant_name, applicant_email, ai_match_tier, application_status,
      form_schemas!inner ( job_title )
    `)
    .eq('id', applicationId)
    .single()

  if (error || !application) {
    throw new Error(`Application not found: ${applicationId}`)
  }

  // Skip if already processed (idempotency)
  if (application.application_status !== 'application_received') {
    return
  }

  const formSchema = application.form_schemas as unknown as { job_title: string }
  const tier = application.ai_match_tier

  if (tier === 'Top Match' || tier === 'Good Fit' || tier === 'Average') {
    // Generate video token and send request
    const videoToken = uuidv4()

    await adminClient
      .from('applications')
      .update({
        video_token: videoToken,
        video_request_sent_at: new Date().toISOString(),
        application_status: 'video_requested',
      })
      .eq('id', applicationId)

    await sendVideoRequestEmail(
      { applicant_name: application.applicant_name, applicant_email: application.applicant_email, video_token: videoToken },
      formSchema.job_title
    )
  } else {
    // Send rejection for Low Fit
    await adminClient
      .from('applications')
      .update({ application_status: 'rejected' })
      .eq('id', applicationId)

    await sendRejectionEmail(
      { applicant_name: application.applicant_name, applicant_email: application.applicant_email },
      formSchema.job_title
    )
  }
}

async function processSheetsSync(
  adminClient: ReturnType<typeof createAdminClient>,
  applicationId: string
) {
  const { data: application, error } = await adminClient
    .from('applications')
    .select(`
      id, applicant_name, applicant_email, responses, ai_score, ai_match_tier,
      video_score, application_status, sheets_row_id,
      form_schemas!inner ( sheets_spreadsheet_id )
    `)
    .eq('id', applicationId)
    .single()

  if (error || !application) {
    throw new Error(`Application not found: ${applicationId}`)
  }

  const formSchema = application.form_schemas as unknown as { sheets_spreadsheet_id: string | null }
  if (!formSchema.sheets_spreadsheet_id) {
    throw new Error(`No spreadsheet ID for application ${applicationId}`)
  }

  const rowId = await syncToGoogleSheets(
    {
      applicant_name: application.applicant_name,
      applicant_email: application.applicant_email,
      responses: application.responses as Record<string, unknown>,
      ai_score: application.ai_score,
      ai_match_tier: application.ai_match_tier,
      video_score: application.video_score,
      application_status: application.application_status,
      sheets_row_id: application.sheets_row_id,
    },
    formSchema.sheets_spreadsheet_id
  )

  await adminClient
    .from('applications')
    .update({ sheets_sync_status: 'synced', sheets_row_id: rowId })
    .eq('id', applicationId)
}
