import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { syncToGoogleSheets } from '@/lib/sheets/sync'
import { sendInterviewSchedulingEmail, sendChroInterviewEmail, sendRejectionEmail } from '@/lib/email/service'
import type { ApplicationStatus } from '@/types/database'

const VALID_STATUSES: ApplicationStatus[] = [
  'application_received',
  'video_requested',
  'video_submitted',
  'hm_interview',
  'business_case',
  'chro_interview',
  'rejected',
  'hired',
]

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const supabase = await createClient()

    // Check authentication
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Get user role
    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    const role = profile?.role
    if (role !== 'people_ops_admin' && role !== 'hiring_manager') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const { id } = await params
    const body = await request.json()
    const { status } = body as { status: string }

    // For hiring managers, verify the application belongs to one of their requisitions
    if (role === 'hiring_manager') {
      const adminClient_ = createAdminClient()
      const { data: app } = await adminClient_
        .from('applications')
        .select(`
          form_schemas!inner (
            job_requisitions!inner (user_id)
          )
        `)
        .eq('id', id)
        .single()

      const requisition = (app?.form_schemas as unknown as { job_requisitions: { user_id: string } })
        ?.job_requisitions
      if (!requisition || requisition.user_id !== user.id) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      }
    }

    if (!status || !VALID_STATUSES.includes(status as ApplicationStatus)) {
      return NextResponse.json(
        { error: `Invalid status. Must be one of: ${VALID_STATUSES.join(', ')}` },
        { status: 400 }
      )
    }

    const adminClient = createAdminClient()

    // Update application status
    const { error: updateError } = await adminClient
      .from('applications')
      .update({ application_status: status })
      .eq('id', id)

    if (updateError) {
      throw updateError
    }

    // Re-sync to Google Sheets with the new status
    const { data: application } = await adminClient
      .from('applications')
      .select(`
        applicant_name, applicant_email, responses, ai_score, ai_match_tier,
        video_score, application_status, sheets_row_id,
        form_schemas!inner (
          sheets_spreadsheet_id,
          job_title,
          job_requisitions!inner ( hiring_manager, booking_link )
        )
      `)
      .eq('id', id)
      .single()

    if (application) {
      const formSchema = application.form_schemas as unknown as {
        sheets_spreadsheet_id: string | null
        job_title: string
        job_requisitions: { hiring_manager: string; booking_link: string | null }
      }

      // Sheets sync
      if (formSchema.sheets_spreadsheet_id && application.sheets_row_id) {
        try {
          await syncToGoogleSheets(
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
        } catch (err) {
          console.error(`Sheets sync failed after status update for ${id}:`, err)
        }
      }

      // Email triggers for interview statuses
      if (status === 'hm_interview' && formSchema.job_requisitions?.booking_link) {
        try {
          await sendInterviewSchedulingEmail(
            id,
            { applicant_name: application.applicant_name, applicant_email: application.applicant_email },
            formSchema.job_title,
            formSchema.job_requisitions.hiring_manager,
            formSchema.job_requisitions.booking_link
          )
        } catch (err) {
          console.error(`Interview scheduling email failed for ${id}:`, err)
        }
      }

      if (status === 'chro_interview' && process.env.CHRO_BOOKING_LINK) {
        try {
          await sendChroInterviewEmail(
            id,
            { applicant_name: application.applicant_name, applicant_email: application.applicant_email },
            formSchema.job_title,
            process.env.CHRO_BOOKING_LINK
          )
        } catch (err) {
          console.error(`CHRO interview email failed for ${id}:`, err)
        }
      }

      if (status === 'rejected') {
        try {
          await sendRejectionEmail(
            id,
            { applicant_name: application.applicant_name, applicant_email: application.applicant_email },
            formSchema.job_title
          )
        } catch (err) {
          console.error(`Rejection email failed for ${id}:`, err)
        }
      }
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error updating application status:', error)
    return NextResponse.json(
      { error: 'Failed to update status' },
      { status: 500 }
    )
  }
}
