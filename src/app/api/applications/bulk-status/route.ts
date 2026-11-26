import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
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

export async function PATCH(request: NextRequest) {
  try {
    const supabase = await createClient()

    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    const role = profile?.role
    if (role !== 'people_ops_admin' && role !== 'hiring_manager') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const body = await request.json()
    const { ids, status } = body as { ids: string[]; status: string }

    if (!Array.isArray(ids) || ids.length === 0) {
      return NextResponse.json({ error: 'ids must be a non-empty array' }, { status: 400 })
    }

    if (!status || !VALID_STATUSES.includes(status as ApplicationStatus)) {
      return NextResponse.json(
        { error: `Invalid status. Must be one of: ${VALID_STATUSES.join(', ')}` },
        { status: 400 }
      )
    }

    const adminClient = createAdminClient()

    // For hiring managers, verify all app IDs belong to their requisitions
    if (role === 'hiring_manager') {
      const { data: apps } = await adminClient
        .from('applications')
        .select(`
          id,
          form_schemas!inner (
            job_requisitions!inner (user_id)
          )
        `)
        .in('id', ids)

      const authorized = apps?.length === ids.length && apps.every(app => {
        const req = (app.form_schemas as unknown as { job_requisitions: { user_id: string } })?.job_requisitions
        return req?.user_id === user.id
      })

      if (!authorized) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      }
    }

    const { error: updateError } = await adminClient
      .from('applications')
      .update({ application_status: status })
      .in('id', ids)

    if (updateError) throw updateError

    // Fire emails for status transitions (best-effort, never fail the batch)
    if (status === 'hm_interview' || status === 'chro_interview' || status === 'rejected') {
      const { data: apps } = await adminClient
        .from('applications')
        .select(`
          id, applicant_name, applicant_email,
          form_schemas!inner (
            job_title,
            job_requisitions!inner (hiring_manager, booking_link)
          )
        `)
        .in('id', ids)

      if (apps) {
        await Promise.allSettled(
          apps.map(async (app) => {
            const formSchema = app.form_schemas as unknown as {
              job_title: string
              job_requisitions: { hiring_manager: string; booking_link: string | null }
            }

            if (status === 'hm_interview' && formSchema.job_requisitions?.booking_link) {
              await sendInterviewSchedulingEmail(
                app.id,
                { applicant_name: app.applicant_name, applicant_email: app.applicant_email },
                formSchema.job_title,
                formSchema.job_requisitions.hiring_manager,
                formSchema.job_requisitions.booking_link
              )
            } else if (status === 'chro_interview' && process.env.CHRO_BOOKING_LINK) {
              await sendChroInterviewEmail(
                app.id,
                { applicant_name: app.applicant_name, applicant_email: app.applicant_email },
                formSchema.job_title,
                process.env.CHRO_BOOKING_LINK
              )
            } else if (status === 'rejected') {
              await sendRejectionEmail(
                app.id,
                { applicant_name: app.applicant_name, applicant_email: app.applicant_email },
                formSchema.job_title
              )
            }
          })
        )
      }
    }

    return NextResponse.json({ updated: ids.length })
  } catch (error) {
    console.error('Error bulk updating application status:', error)
    return NextResponse.json({ error: 'Failed to update status' }, { status: 500 })
  }
}
