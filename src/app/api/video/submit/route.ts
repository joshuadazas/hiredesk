import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { resolveVideoToken } from '@/lib/video/token-auth'

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { token } = body

    if (!token || typeof token !== 'string') {
      return NextResponse.json({ error: 'token is required' }, { status: 400 })
    }

    const resolved = await resolveVideoToken(token)
    if (!resolved.application) {
      return NextResponse.json(
        { error: resolved.error },
        { status: resolved.status }
      )
    }

    const adminClient = createAdminClient()
    const applicationId = resolved.application.id
    const storagePath = `${applicationId}/video.mp4`

    const { data: urlData } = await adminClient.storage
      .from('application-videos')
      .createSignedUrl(storagePath, 60 * 60 * 24 * 365)

    const videoUrl = urlData?.signedUrl ?? storagePath

    const { error: updateError } = await adminClient
      .from('applications')
      .update({
        video_url: videoUrl,
        application_status: 'video_submitted',
      })
      .eq('id', applicationId)

    if (updateError) {
      throw updateError
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Error submitting video:', error)
    return NextResponse.json({ error: 'Failed to submit video' }, { status: 500 })
  }
}