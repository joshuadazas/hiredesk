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

    const { data, error: signError } = await adminClient.storage
      .from('application-videos')
      .createSignedUploadUrl(storagePath)

    if (signError || !data) {
      console.error('Failed to create signed upload URL:', signError)
      return NextResponse.json({ error: 'Failed to generate upload URL' }, { status: 500 })
    }

    return NextResponse.json({
      signed_url: data.signedUrl,
      token: data.token,
      storage_path: storagePath,
    })
  } catch (error) {
    console.error('Error generating upload URL:', error)
    return NextResponse.json({ error: 'Failed to generate upload URL' }, { status: 500 })
  }
}