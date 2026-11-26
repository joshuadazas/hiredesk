import { NextRequest, NextResponse, after } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { rankCandidateV2Safe } from '@/lib/ai/ranking-v2'
import { syncToGoogleSheets } from '@/lib/sheets/sync'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getVideoRequestDelayMinutes } from '@/lib/email/config'
import { processVideoRequest } from '@/lib/pipeline/video-request'
import { LIMITS } from '@/config/limits'
import { aiDailyKey, hashClientIp, rateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { sendRejectionEmail } from '@/lib/email/service'
import { buildBudgetContext } from '@/lib/forms/budget-context'
import { getOpenFormById } from '@/lib/forms/open-form'

export const maxDuration = 60

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Triggers AI ranking for an application in the background.
 * Updates the application record with the ranking results.
 */
async function triggerRanking(
  supabase: SupabaseClient,
  applicationId: string,
  formSchemaId: string,
  responses: Record<string, unknown>
): Promise<void> {
  // Mark as processing
  await supabase
    .from('applications')
    .update({ ranking_status: 'processing' })
    .eq('id', applicationId)

  // Fetch form schema, JD text, and salary budget
  const { data: formSchema, error: fetchError } = await supabase
    .from('form_schemas')
    .select(`
      schema,
      job_requisitions!inner (
        jd_text,
        salary_min,
        salary_max
      )
    `)
    .eq('id', formSchemaId)
    .single()

  if (fetchError || !formSchema) {
    console.error('Failed to fetch form schema for ranking:', fetchError)
    await supabase
      .from('applications')
      .update({ ranking_status: 'failed' })
      .eq('id', applicationId)
    return
  }

  // Supabase returns nested relations as objects when using !inner
  const jobRequisition = formSchema.job_requisitions as unknown as { 
    jd_text: string | null
    salary_min: number | null
    salary_max: number | null
  }
  const jdText = jobRequisition.jd_text
  const schema = formSchema.schema as {
    fields: Array<{
      id: string
      label: string
      type: string
      options?: string[] | null
    }>
  }

  if (!jdText) {
    console.error('No JD text available for ranking')
    await supabase
      .from('applications')
      .update({ ranking_status: 'failed' })
      .eq('id', applicationId)
    return
  }

  const result = await rankCandidateV2Safe({
    jdText,
    candidateResponses: responses,
    formFields: schema.fields,
    budgetContext: buildBudgetContext(
      jobRequisition.salary_min,
      jobRequisition.salary_max
    ),
  })

  if (!result.success) {
    console.error('Ranking failed:', result.error.message)
    await supabase
      .from('applications')
      .update({ ranking_status: 'failed' })
      .eq('id', applicationId)
    return
  }

  // Save ranking results
  const { error: updateError } = await supabase
    .from('applications')
    .update({
      ai_score: result.data.score,
      ai_match_tier: result.data.tier,
      ai_reasoning: result.data,
      ranking_status: 'completed',
    })
    .eq('id', applicationId)

  if (updateError) {
    console.error('Failed to save ranking results:', updateError)
    return
  }

  if (result.data.salaryScreening.autoRejected) {
    const { data: application } = await supabase
      .from('applications')
      .select(`
        applicant_name,
        applicant_email,
        form_schemas!inner ( job_title )
      `)
      .eq('id', applicationId)
      .single()

    await supabase
      .from('applications')
      .update({ application_status: 'rejected' })
      .eq('id', applicationId)
      .eq('application_status', 'application_received')

    if (application) {
      const formSchema = application.form_schemas as unknown as { job_title: string }
      await sendRejectionEmail(
        applicationId,
        {
          applicant_name: application.applicant_name,
          applicant_email: application.applicant_email,
        },
        formSchema.job_title
      )
    }
    return
  }

  await postRankingActions(supabase, applicationId, formSchemaId, result.data.tier)
}

/**
 * After ranking completes, sync qualified candidates to Google Sheets
 * and schedule a video request job for 24h later.
 */
async function postRankingActions(
  supabase: SupabaseClient,
  applicationId: string,
  formSchemaId: string,
  tier: string
): Promise<void> {
  // Sync to Google Sheets for Top Match / Good Fit
  if (tier === 'Top Match' || tier === 'Good Fit') {
    try {
      await syncQualifiedToSheets(supabase, applicationId, formSchemaId)
    } catch (err) {
      console.error(`Sheets sync failed for application ${applicationId}:`, err)
    }
  }

  const delayMinutes = getVideoRequestDelayMinutes()
  try {
    if (delayMinutes === 0) {
      await processVideoRequest(supabase, applicationId)
    } else {
      const scheduledAt = new Date(Date.now() + delayMinutes * 60 * 1000).toISOString()
      await supabase.from('scheduled_jobs').insert({
        job_type: 'video_request',
        application_id: applicationId,
        scheduled_at: scheduledAt,
      })
    }
  } catch (err) {
    console.error(`Failed to process/schedule video request for ${applicationId}:`, err)
  }
}

async function syncQualifiedToSheets(
  supabase: SupabaseClient,
  applicationId: string,
  formSchemaId: string
): Promise<void> {
  // Fetch the form schema to get the spreadsheet ID
  const { data: formSchema } = await supabase
    .from('form_schemas')
    .select('sheets_spreadsheet_id')
    .eq('id', formSchemaId)
    .single()

  if (!formSchema?.sheets_spreadsheet_id) {
    console.warn(`No spreadsheet ID for form ${formSchemaId}, skipping sheets sync`)
    return
  }

  // Fetch the full application data for sync
  const { data: application } = await supabase
    .from('applications')
    .select('applicant_name, applicant_email, responses, ai_score, ai_match_tier, video_score, application_status, sheets_row_id')
    .eq('id', applicationId)
    .single()

  if (!application) return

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

  await supabase
    .from('applications')
    .update({ sheets_sync_status: 'synced', sheets_row_id: rowId })
    .eq('id', applicationId)
}

// GET - Requires authentication, role-based filtering
export async function GET() {
  try {
    const supabase = await createClient()

    // Check authentication
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    // Get user's role
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    const isAdmin = profile?.role === 'people_ops_admin'
    const adminClient = createAdminClient()

    // Build query with proper filtering at DB level
    let query = adminClient
      .from('applications')
      .select(`
        *,
        form_schemas!inner (
          job_title,
          department,
          slug,
          requisition_id,
          job_requisitions!inner (user_id)
        )
      `)
      .order('created_at', { ascending: false })

    // For non-admin users, filter at DB level by requisition owner
    if (!isAdmin) {
      query = query.eq('form_schemas.job_requisitions.user_id', user.id)
    }

    const { data, error } = await query

    if (error) throw error

    return NextResponse.json({ applications: data || [] })
  } catch (error) {
    console.error('Error fetching applications:', error)
    return NextResponse.json(
      { error: 'Failed to fetch applications' },
      { status: 500 }
    )
  }
}

// POST - Public endpoint for applicants
export async function POST(request: NextRequest) {
  try {
    const ipKey = hashClientIp(request)
    const ipRl = await rateLimit({
      key: `applications:ip:${ipKey}`,
      limit: LIMITS.APPLICATIONS_PER_IP_HOUR,
      windowSeconds: LIMITS.RATE_LIMIT_WINDOW_SECONDS,
    })
    if (!ipRl.ok) {
      return rateLimitResponse(ipRl.retryAfter)
    }

    const adminClient = createAdminClient()
    const body = await request.json()

    const { form_schema_id, applicant_email, applicant_name, responses } = body

    if (!form_schema_id || !applicant_email || !applicant_name || !responses) {
      return NextResponse.json(
        { error: 'All fields are required' },
        { status: 400 }
      )
    }

    if (
      typeof applicant_name !== 'string' ||
      applicant_name.length > LIMITS.APPLICANT_NAME_MAX
    ) {
      return NextResponse.json({ error: 'Invalid applicant name' }, { status: 400 })
    }

    if (
      typeof applicant_email !== 'string' ||
      applicant_email.length > LIMITS.APPLICANT_EMAIL_MAX ||
      !EMAIL_RE.test(applicant_email)
    ) {
      return NextResponse.json({ error: 'Invalid email address' }, { status: 400 })
    }

    const responsesJson = JSON.stringify(responses)
    if (responsesJson.length > LIMITS.RESPONSES_JSON_MAX) {
      return NextResponse.json({ error: 'Application responses are too large' }, { status: 400 })
    }

    for (const value of Object.values(responses as Record<string, unknown>)) {
      if (typeof value === 'string' && value.length > LIMITS.TEXT_ANSWER_MAX) {
        return NextResponse.json({ error: 'A response field is too long' }, { status: 400 })
      }
    }

    const openForm = await getOpenFormById(adminClient, form_schema_id)
    if (!openForm.ok) {
      if (openForm.reason === 'closed') {
        return NextResponse.json({ error: 'This position is closed' }, { status: 410 })
      }
      return NextResponse.json({ error: 'Form not found' }, { status: 404 })
    }

    const { count: applicationCount } = await adminClient
      .from('applications')
      .select('id', { count: 'exact', head: true })
      .eq('form_schema_id', form_schema_id)

    if ((applicationCount ?? 0) >= LIMITS.MAX_APPLICATIONS_PER_FORM) {
      return NextResponse.json(
        { error: 'This form is no longer accepting applications' },
        { status: 409 }
      )
    }

    // Validate privacy acceptance
    const privacyAcceptance = responses.privacy_acceptance as {
      accepted?: boolean
      disclosure_text?: string
      acceptance_date?: string
    } | undefined

    if (!privacyAcceptance || !privacyAcceptance.accepted) {
      return NextResponse.json(
        { error: 'Privacy policy acceptance is required' },
        { status: 400 }
      )
    }

    if (!privacyAcceptance.disclosure_text || !privacyAcceptance.acceptance_date) {
      return NextResponse.json(
        { error: 'Invalid privacy acceptance data' },
        { status: 400 }
      )
    }

    // Check for duplicate submission
    const { data: existing } = await adminClient
      .from('applications')
      .select('id')
      .eq('form_schema_id', form_schema_id)
      .eq('applicant_email', applicant_email)
      .single()

    if (existing) {
      return NextResponse.json(
        { error: 'You have already submitted an application for this position' },
        { status: 409 }
      )
    }

    const aiBudget = await rateLimit({
      key: aiDailyKey(),
      limit: LIMITS.AI_DAILY_CALL_CAP,
      windowSeconds: LIMITS.AI_DAILY_WINDOW_SECONDS,
    })
    const initialRankingStatus = aiBudget.ok ? 'pending' : 'failed'

    const { data, error } = await adminClient
      .from('applications')
      .insert({
        form_schema_id,
        applicant_email,
        applicant_name,
        responses,
        ranking_status: initialRankingStatus,
      })
      .select()
      .single()

    if (error) throw error

    if (aiBudget.ok) {
      after(async () => {
        try {
          await triggerRanking(adminClient, data.id, form_schema_id, responses)
        } catch (err) {
          console.error(`Ranking failed for application ${data.id}:`, err)
        }
      })
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error creating application:', error)
    return NextResponse.json(
      { error: 'Failed to submit application' },
      { status: 500 }
    )
  }
}
