import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'

const TOKEN_EXPIRY_HOURS = 48

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params
    const adminClient = createAdminClient()

    const { data: application, error } = await adminClient
      .from('applications')
      .select(`
        id, applicant_name, video_request_sent_at, application_status,
        form_schemas!inner ( job_title )
      `)
      .eq('video_token', token)
      .single()

    if (error || !application) {
      return NextResponse.json(
        { error: 'Invalid or expired token' },
        { status: 404 }
      )
    }

    // Check if video already submitted
    if (application.application_status === 'video_submitted') {
      return NextResponse.json(
        { error: 'Video has already been submitted' },
        { status: 410 }
      )
    }

    // Check 48h expiry
    if (application.video_request_sent_at) {
      const sentAt = new Date(application.video_request_sent_at)
      const expiresAt = new Date(sentAt.getTime() + TOKEN_EXPIRY_HOURS * 60 * 60 * 1000)
      if (new Date() > expiresAt) {
        return NextResponse.json(
          { error: 'This video request has expired' },
          { status: 410 }
        )
      }
    }

    const formSchema = application.form_schemas as unknown as { job_title: string }

    return NextResponse.json({
      valid: true,
      applicant_name: application.applicant_name,
      job_title: formSchema.job_title,
      application_id: application.id,
    })
  } catch (error) {
    console.error('Error verifying video token:', error)
    return NextResponse.json(
      { error: 'Failed to verify token' },
      { status: 500 }
    )
  }
}
