import { NextRequest, NextResponse } from 'next/server'
import { v4 as uuidv4 } from 'uuid'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { sendVideoRequestEmail } from '@/lib/email/service'
import { assertOwnsApplication, getRole } from '@/lib/auth/guards'

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const supabase = await createClient()

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const role = await getRole(user.id)
    if (role !== 'people_ops_admin' && role !== 'hiring_manager') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const { id } = await params
    const adminClient = createAdminClient()

    const ownership = await assertOwnsApplication(adminClient, user.id, role, id)
    if (!ownership.ok) {
      return ownership.response
    }

    const { data: application, error: fetchError } = await adminClient
      .from('applications')
      .select(`
        applicant_name, applicant_email,
        form_schemas!inner ( job_title )
      `)
      .eq('id', id)
      .single()

    if (fetchError || !application) {
      return NextResponse.json({ error: 'Application not found' }, { status: 404 })
    }

    const formSchema = application.form_schemas as unknown as { job_title: string }
    const newToken = uuidv4()
    const now = new Date().toISOString()

    const { error: updateError } = await adminClient
      .from('applications')
      .update({
        video_token: newToken,
        video_request_sent_at: now,
        application_status: 'video_requested',
      })
      .eq('id', id)

    if (updateError) {
      throw updateError
    }

    await sendVideoRequestEmail(
      id,
      {
        applicant_name: application.applicant_name,
        applicant_email: application.applicant_email,
        video_token: newToken,
      },
      formSchema.job_title
    )

    return NextResponse.json({
      success: true,
      video_token: newToken,
      video_request_sent_at: now,
    })
  } catch (error) {
    console.error('Error resetting video link:', error)
    return NextResponse.json({ error: 'Failed to reset video link' }, { status: 500 })
  }
}