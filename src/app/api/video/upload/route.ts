import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { application_id } = body

    if (!application_id) {
      return NextResponse.json(
        { error: 'application_id is required' },
        { status: 400 }
      )
    }

    const adminClient = createAdminClient()

    // Verify application exists and is in video_requested status
    const { data: application, error: fetchError } = await adminClient
      .from('applications')
      .select('id, application_status')
      .eq('id', application_id)
      .single()

    if (fetchError || !application) {
      return NextResponse.json(
        { error: 'Application not found' },
        { status: 404 }
      )
    }

    if (application.application_status !== 'video_requested') {
      return NextResponse.json(
        { error: 'Video upload is not expected for this application' },
        { status: 400 }
      )
    }

    // Generate signed upload URL (expires in 10 minutes)
    const storagePath = `${application_id}/video.mp4`
    const { data, error: signError } = await adminClient.storage
      .from('application-videos')
      .createSignedUploadUrl(storagePath)

    if (signError || !data) {
      console.error('Failed to create signed upload URL:', signError)
      return NextResponse.json(
        { error: 'Failed to generate upload URL' },
        { status: 500 }
      )
    }

    return NextResponse.json({
      signed_url: data.signedUrl,
      token: data.token,
      storage_path: storagePath,
    })
  } catch (error) {
    console.error('Error generating upload URL:', error)
    return NextResponse.json(
      { error: 'Failed to generate upload URL' },
      { status: 500 }
    )
  }
}
